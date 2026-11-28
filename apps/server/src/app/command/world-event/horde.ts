import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'
import { pickAttackerStrategyForDefender } from '#app/command/player/system/combat-policy'
import { notifyIncomingAttack } from '#app/command/troop/movement/create'
import {
  announce,
  createWorldEventReport,
  findHordePlayerId,
  gameHourlyProduction,
  worldEventScale,
} from '#app/command/world-event/shared'
import type { BattleEntity } from '#core/combat/entity/battle'
import { AppEvent } from '#core/events'
import { lostValue } from '#core/ranking/military'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { TroopService } from '#core/troop/service'
import { isPassableTerrain } from '#core/world/constant/terrain'
import { isWaterTerrain } from '#core/world/value/terrain'
import { encodePath } from '#core/world/path/encoding'
import {
  finishedMessage,
  hordeWaveTag,
  tierReachedMessage,
  waveMessage,
} from '#core/world-event/announcement'
import {
  HORDE_SPAWN_BATCH,
  HORDE_WARNING_LEAD_MS,
  WORLD_EVENT_REWARD_LIFETIME_MS,
} from '#core/world-event/constant/rules'
import {
  pickHordeOrigin,
  waveAt,
  waveCount,
  waveSpawnAt,
  waveStagger,
} from '#core/world-event/horde'
import {
  destroyedRatio,
  hordeRewards,
  hordeTier,
  hordeValueShares,
  personalScore,
  rewardResources,
} from '#core/world-event/score'
import type {
  HordeWaveState,
  WorldEventRecord,
} from '#core/world-event/type'
import { sizeHordeFor } from '#app/query/world-event/horde-sizing'
import { id } from '#shared/identification'
import type { Resource } from '#shared/resource'

/** Start: one wave job per wave, at its spawn time (one hour before the wave). */
export async function startHorde({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<WorldEventRecord> {
  const scale = worldEventScale()
  const count = waveCount(event.ends_at - event.starts_at, scale)
  Factory.afterCommit(() => {
    for (let wave = 0; wave < count; wave += 1) {
      void Factory.getJobQueue().scheduleHordeWave({
        world_event_id: event.id,
        wave,
        execute_at: Math.max(at, waveSpawnAt(event.starts_at, wave, scale)),
      }).catch(err => Factory.getLogger('app:command:world-event:horde').error('failed to schedule wave', { err }))
    }
  })
  return {
    ...event,
    params: {
      ...event.params,
      difficulty: event.params.difficulty ?? 1,
    },
    state: {
      ...event.state,
      waves: event.state.waves ?? [],
      horde_value_sent: event.state.horde_value_sent ?? 0,
      horde_value_destroyed: event.state.horde_value_destroyed ?? 0,
      announced_tier: event.state.announced_tier ?? 0,
    },
  }
}

/**
 * One wave (slice 053 « Spawning a wave »): every city of every human player is attacked by a horde sized to it.
 * The wave is marked first (a retried job never spawns it twice), then cities are handled by batches of 50, one
 * transaction each; totals, the chat message and `world-event:horde-wave` close it.
 */
export async function spawnHordeWave({
  world_event_id,
  wave,
  at,
}: {
  world_event_id: string
  wave: number
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:world-event:horde')
  const scale = worldEventScale()

  const event = await runCommand('world-event:horde:mark-wave', async () => {
    const locked = await repository.world_event.getForUpdate(world_event_id)
    if (!locked || locked.status !== 'active' || locked.code !== 'ash_night' || locked.state.waves?.some(entry => entry.wave === wave + 1)) {
      return null
    }
    const marked: WorldEventRecord = {
      ...locked,
      state: {
        ...locked.state,
        waves: [
          ...(locked.state.waves ?? []),
          {
            wave: wave + 1,
            cities: 0,
            horde_value_sent: 0,
            arrive_from: 0,
            arrive_to: 0,
          },
        ],
      },
    }
    await repository.world_event.update(marked)
    return marked
  })
  if (!event) {
    logger.info('wave skipped', {
      world_event_id,
      wave,
    })
    return
  }

  const horde_player_id = await findHordePlayerId()
  if (!horde_player_id) {
    logger.warn('no Liturgie des cendres system player: wave not spawned', { world_event_id })
    return
  }
  const horde_player = await repository.player.get(horde_player_id)
  const settlements = await repository.world_event.listHumanSettlements()
  const cities = settlements.filter(settlement => settlement.kind === 'city')
  const city_counts = new Map<string, number>()
  for (const city of cities) {
    city_counts.set(city.player_id, (city_counts.get(city.player_id) ?? 0) + 1)
  }
  const cells = await repository.world_event.listCellsForPlacement()
  // Hordes gather on passable land only (slice 055).
  const allowed = new Set(cells.filter(cell => !cell.settled && isPassableTerrain(cell.terrain) && !isWaterTerrain(cell.terrain)).map(cell => `${cell.coordinates.x}:${cell.coordinates.y}`))
  const difficulty = event.params.difficulty ?? 1
  const wave_count = waveCount(event.ends_at - event.starts_at, scale)
  const base_arrival = Math.max(waveAt(event.starts_at, wave, scale), at + Math.ceil(HORDE_WARNING_LEAD_MS / scale))

  let sent = 0
  let targeted = 0
  let arrive_from = Infinity
  let arrive_to = 0

  for (let index = 0; index < cities.length; index += HORDE_SPAWN_BATCH) {
    const batch = cities.slice(index, index + HORDE_SPAWN_BATCH)
    const notifications = await runCommand('world-event:horde:spawn-batch', async () => {
      const pending: { defender_player_id: string, target_city_id: string, movement_id: string, arrive_at: number, coordinates: { x: number, y: number } }[] = []
      for (const city of batch) {
        const origin = pickHordeOrigin({
          city: city.coordinates,
          seed: `${event.id}:${wave}:${city.id}:origin`,
          isAllowed: cell => allowed.has(`${cell.x}:${cell.y}`),
        })
        if (!origin) {
          continue
        }
        // Horde waves march along the fastest path too (slice 055 §4); a cut-off origin sends nothing.
        const route = await Factory.getRoutePort().plan({
          origin,
          destination: city.coordinates,
        })
        if (!route) {
          continue
        }
        const sizing = await sizeHordeFor({
          city,
          wave,
          difficulty,
          city_count: city_counts.get(city.player_id) ?? 1,
          horde_player_id,
        })
        const arrive_at = base_arrival + waveStagger({
          event_id: event.id,
          wave,
          city_id: city.id,
          scale,
        })
        const { movement: created } = TroopService.createMovement({
          troops: sizing.troops,
          start_at: at,
          distance: route.distance,
          path: encodePath(route.cells),
          origin,
          destination: city.coordinates,
          player_id: horde_player_id,
          action: MovementAction.ATTACK,
          combat_strategy: pickAttackerStrategyForDefender(sizing.defender_stacks),
          arrive_at,
        })
        const movement = MovementEntity.create({
          ...created,
          world_event_id: event.id,
        })
        await repository.movement.create(movement)
        for (const troop of sizing.troops) {
          await repository.troop.create(TroopEntity.create({
            id: id(),
            player_id: horde_player_id,
            cell_id: null,
            code: troop.code,
            count: troop.count,
            movement_id: movement.id,
          }))
        }
        await Factory.getJobQueue().scheduleTroopMovementFinish({
          player_id: horde_player_id,
          movement_id: movement.id,
          execute_at: arrive_at,
        })
        sent += lostValue(sizing.troops.map(troop => ({
          kind: 'troop' as const,
          ...troop,
        })))
        targeted += 1
        arrive_from = Math.min(arrive_from, arrive_at)
        arrive_to = Math.max(arrive_to, arrive_at)
        pending.push({
          defender_player_id: city.player_id,
          target_city_id: city.id,
          movement_id: movement.id,
          arrive_at,
          coordinates: city.coordinates,
        })
      }
      return pending
    })
    for (const notification of notifications) {
      await notifyIncomingAttack(notification)
    }
  }

  const summary: HordeWaveState = {
    wave: wave + 1,
    cities: targeted,
    horde_value_sent: sent,
    arrive_from: Number.isFinite(arrive_from) ? arrive_from : base_arrival,
    arrive_to: arrive_to || base_arrival,
  }
  await runCommand('world-event:horde:close-wave', async () => {
    const locked = await repository.world_event.getForUpdate(world_event_id)
    if (!locked) {
      return
    }
    await repository.world_event.update({
      ...locked,
      state: {
        ...locked.state,
        waves: (locked.state.waves ?? []).map(entry => entry.wave === summary.wave ? summary : entry),
        horde_value_sent: (locked.state.horde_value_sent ?? 0) + sent,
      },
    })
    await announce(waveMessage({
      wave: summary.wave,
      wave_count,
      arrive_from: summary.arrive_from,
      arrive_to: summary.arrive_to,
    }), at)
    Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldEventHordeWave, {
      world_event_id,
      wave: summary.wave,
      wave_count,
      arrive_from: summary.arrive_from,
      arrive_to: summary.arrive_to,
    }))
  })
  logger.info('wave spawned', {
    world_event_id,
    wave: summary.wave,
    cities: targeted,
    horde_value_sent: sent,
    horde_player: horde_player.name,
  })
}

/**
 * Score of a horde battle (slice 053 « Score »), in the outcome transaction: horde value destroyed split between the
 * host and reinforcement owners, a held or lost wave for the host, `world_events_participated` on a first
 * participation and `horde_waves_repelled` on a held wave. System players are never scored.
 */
export async function recordHordeBattle({
  world_event_id,
  battle,
  attacker_wins,
}: {
  world_event_id: string
  battle: BattleEntity
  attacker_wins: boolean
}): Promise<void> {
  const repository = Factory.getRepository()
  const recorder = Factory.getObjectiveRecorder()
  const event = await repository.world_event.getForUpdate(world_event_id)
  // A battle finishing after the end (or a cancel) scores nothing.
  if (!event || event.code !== 'ash_night' || event.status !== 'active') {
    return
  }
  const shares = hordeValueShares({
    state_json: battle.state_json,
    host_player_id: battle.defender_player_id,
  })
  const players = await repository.player.listByIds([
    battle.defender_player_id,
    ...shares.map(share => share.player_id),
  ])
  const human = new Set(players.filter(player => !player.system_controlled).map(player => player.id))
  const deltas = new Map<string, { value: number, held: number, lost: number }>()
  const touch = (player_id: string) => {
    const delta = deltas.get(player_id) ?? {
      value: 0,
      held: 0,
      lost: 0,
    }
    deltas.set(player_id, delta)
    return delta
  }
  for (const share of shares) {
    touch(share.player_id).value += share.value
  }
  for (const stack of [
    ...battle.state_json.defender_stacks,
    ...battle.state_json.cumulative_defender_losses,
  ]) {
    if (stack.kind === 'troop' && stack.player_id) {
      touch(stack.player_id)
    }
  }
  const host = touch(battle.defender_player_id)
  if (attacker_wins) {
    host.lost += 1
  } else {
    host.held += 1
  }

  let destroyed = 0
  for (const [
    player_id,
    delta,
  ] of deltas) {
    destroyed += delta.value
    if (!human.has(player_id)) {
      continue
    }
    const before = await repository.world_event.getParticipant({
      world_event_id,
      player_id,
    })
    const previous_value = before?.horde_value_destroyed ?? 0
    const previous_held = before?.waves_held ?? 0
    const score_delta = personalScore({
      horde_value_destroyed: previous_value + delta.value,
      waves_held: previous_held + delta.held,
    }) - personalScore({
      horde_value_destroyed: previous_value,
      waves_held: previous_held,
    })
    const { created } = await repository.world_event.addToParticipant({
      world_event_id,
      player_id,
      delta: {
        score: score_delta,
        horde_value_destroyed: delta.value,
        waves_held: delta.held,
        waves_lost: delta.lost,
      },
    })
    if (created) {
      await recorder.count({
        player_id,
        counter: 'world_events_participated',
      })
    }
    if (delta.held > 0) {
      await recorder.count({
        player_id,
        counter: 'horde_waves_repelled',
        delta: delta.held,
      })
    }
  }

  const total_destroyed = (event.state.horde_value_destroyed ?? 0) + destroyed
  const ratio = destroyedRatio(total_destroyed, event.state.horde_value_sent ?? 0)
  const tier = hordeTier(ratio)
  const announced_tier = event.state.announced_tier ?? 0
  await repository.world_event.update({
    ...event,
    state: {
      ...event.state,
      horde_value_destroyed: total_destroyed,
      announced_tier: Math.max(announced_tier, tier),
    },
  })
  if (tier > announced_tier) {
    await announce(tierReachedMessage(tier, ratio), battle.finished_at ?? Date.now())
  }
  Factory.afterCommit(() => Factory.getEventBus().emit(AppEvent.WorldEventScoreUpdated, {
    world_event_id,
    destroyed_ratio: ratio,
    tier,
  }))
}

/** Finish: server tier and top 10 rewards as `reward` objectives (14 days), one report per participant, chat. */
export async function finishHorde({
  event,
  at,
}: {
  event: WorldEventRecord
  at: number
}): Promise<void> {
  const repository = Factory.getRepository()
  // Hordes still on their way (admin « end now ») vanish.
  await deleteHordeMovements({ event })
  const ratio = destroyedRatio(event.state.horde_value_destroyed ?? 0, event.state.horde_value_sent ?? 0)
  const tier = hordeTier(ratio)
  const participants = await repository.world_event.listParticipants(event.id)
  const tags = await repository.alliance.listTagsByPlayerIds(participants.map(participant => participant.player_id))
  const alliance_by_player = new Map(tags.map(tag => [
    tag.player_id,
    tag.alliance_id,
  ]))
  const alliance_scores = new Map<string, number>()
  for (const participant of participants) {
    const alliance_id = alliance_by_player.get(participant.player_id)
    if (alliance_id) {
      alliance_scores.set(alliance_id, (alliance_scores.get(alliance_id) ?? 0) + participant.score)
    }
  }
  const alliance_ranks = [ ...alliance_scores.entries() ].sort((a, b) => b[1] - a[1]).map(([ alliance_id ]) => alliance_id)

  for (const [
    index,
    participant,
  ] of participants.entries()) {
    const rank = index + 1
    const rewards = hordeRewards({
      tier,
      rank,
    })
    const hourly: Resource = rewards.length > 0 ? await gameHourlyProduction(participant.player_id) : {
      plastic: 0,
      mushroom: 0,
      plasma: 0,
      water: 0,
    }
    const granted = rewards.map(reward => ({
      label: reward.label,
      resources: rewardResources(reward, hourly),
    }))
    for (const [
      reward_index,
      reward,
    ] of granted.entries()) {
      await repository.player_objective.create({
        player_id: participant.player_id,
        kind: 'reward',
        code: 'ash_night',
        // One row per reward of each event: the slice 052 unique index is (player, kind, code, period_key).
        period_key: `${event.id}:${reward_index}`,
        baseline: 0,
        target: 1,
        status: 'completed',
        reward: reward.resources,
        world_event_id: event.id,
        rerolled: false,
        backfilled: false,
        assigned_at: at,
        completed_at: at,
        claimed_at: null,
        expires_at: at + WORLD_EVENT_REWARD_LIFETIME_MS,
      })
    }
    const alliance_id = alliance_by_player.get(participant.player_id)
    await createWorldEventReport({
      player_id: participant.player_id,
      world_event_id: event.id,
      at,
      coordinates: event.point ?? {
        x: 1,
        y: 1,
      },
      metadata: {
        kind: 'horde',
        code: 'ash_night',
        waves_held: participant.waves_held,
        waves_lost: participant.waves_lost,
        score: participant.score,
        rank,
        alliance_rank: alliance_id ? alliance_ranks.indexOf(alliance_id) + 1 : null,
        destroyed_ratio: ratio,
        tier,
        rewards: granted,
      },
    })
  }
  await repository.world_event.markRewarded({
    world_event_id: event.id,
    player_ids: participants.map(participant => participant.player_id),
    at,
  })
  await announce(finishedMessage({
    code: 'ash_night',
    destroyed_ratio: ratio,
    tier,
  }), at)
}

/** Pending horde movements and their troops are deleted, their finish jobs cancelled. */
async function deleteHordeMovements({ event }: { event: WorldEventRecord }): Promise<void> {
  const repository = Factory.getRepository()
  const movement_ids = await repository.world_event.listMovementIds(event.id)
  for (const movement_id of movement_ids) {
    const troops = await repository.troop.listByMovement({ movement_id })
    for (const troop of troops) {
      await repository.troop.delete(troop.id)
    }
    await repository.movement.delete(movement_id)
    await Factory.getJobQueue().cancelTroopMovementFinish({ movement_id })
  }
}

/** Cancel: no reward, the hordes on their way vanish. */
export async function cancelHorde({ event }: { event: WorldEventRecord }): Promise<void> {
  await deleteHordeMovements({ event })
}

/** « Nuit des cendres — vague k/n » tag of a horde battle report: the latest wave spawned before the battle ended. */
export async function hordeReportTag(world_event_id: string, at: number): Promise<{ id: string, wave: number, wave_count: number, label: string }> {
  const event = await Factory.getRepository().world_event.getById(world_event_id)
  const wave_count = event ? waveCount(event.ends_at - event.starts_at, worldEventScale()) : 0
  const waves = (event?.state.waves ?? []).filter(entry => entry.arrive_from <= at)
  const wave = waves[waves.length - 1]?.wave ?? event?.state.waves?.length ?? 0
  return {
    id: world_event_id,
    wave,
    wave_count,
    label: hordeWaveTag(wave, wave_count),
  }
}
