import { AsyncLocalStorage } from 'node:async_hooks'
import { vi } from 'vitest'
import type { Kysely } from 'kysely'
import { setRootDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { Factory } from '#adapter/factory'
import { AppEventBus } from '#app/event-bus'
import { BattleRecordPort } from '#app/port/battle-record'
import { ObjectiveRecorder } from '#app/port/objective-recorder'
import { Repository } from '#app/port/repository/generic'
import { ObjectiveBackfillSources } from '#app/port/repository/player-counter'
import { NewPlayerObjective } from '#app/port/repository/player-objective'
import { StoryGrantPort } from '#app/port/story-grant'
import { StoryStatePort } from '#app/port/story-state'
import { ProductionService } from '#app/service/production'
import { testResourceStock } from '#app/test-support/resource-stock'
import { BuildingCode } from '#core/building/constant/code'
import { CityEntity } from '#core/city/entity'
import { AppEvent } from '#core/events'
import { FactionCode } from '#core/faction/constant/code'
import {
  AchievementCode,
  AchievementTier
} from '#core/objective/constant/achievement'
import {
  ObjectiveStatus,
  PlayerObjective
} from '#core/objective/type'
import {
  BattleRecordCounts,
  EMPTY_BATTLE_RECORD
} from '#core/player/battle-record'
import { PlayerEntity } from '#core/player/entity'
import { PlayerError } from '#core/player/error'
import { ResourceStockEntity } from '#core/resources/resource-stock/entity'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { TroopCode } from '#core/troop/constant/code'
import { TroopEntity } from '#core/troop/entity'
import { OutpostEntity } from '#core/outpost/entity'
import { OutpostType } from '#core/outpost/constant/type'
import { Resource } from '#shared/resource'

export const PLAYER_ID = '11111111-1111-4111-8111-111111111111'
export const OTHER_PLAYER_ID = '22222222-2222-4222-8222-222222222222'
export const SYSTEM_PLAYER_ID = '33333333-3333-4333-8333-333333333333'
export const CITY_ID = '44444444-4444-4444-8444-444444444444'
export const OTHER_CITY_ID = '55555555-5555-4555-8555-555555555555'

type AchievementRow = { player_id: string, code: AchievementCode, tier: AchievementTier, earned_at: number, backfilled: boolean }

/** Locks taken in the running fake transaction, released when it ends (commit or rollback), like row locks. */
const transaction_locks = new AsyncLocalStorage<(() => void)[]>()

function installLockReleasingDatabase(): void {
  const db = {
    transaction() {
      return {
        execute: async <T>(fn: (trx: typeof db) => Promise<T>): Promise<T> => {
          const releases: (() => void)[] = []
          try {
            return await transaction_locks.run(releases, () => fn(db))
          } finally {
            releases.forEach(release => release())
          }
        },
      }
    },
  }
  setRootDatabase(db as unknown as Kysely<DB>)
}

let sequence = 0
const nextId = (): string => {
  sequence++
  return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`
}

/**
 * In-memory objective world for slice 052 specs: objective, counter and achievement tables, the state metric reads,
 * the battle record, story ports, earnings and the event bus. The evaluation lock is a real mutex released after the
 * commit, so concurrent passes serialise like on Postgres.
 */
export class ObjectiveWorld {
  objectives: PlayerObjective[] = []
  counters = new Map<string, Record<string, number>>()
  achievements: AchievementRow[] = []
  titles = new Map<string, string | null>()
  players: PlayerEntity[] = [
    PlayerEntity.create({
      id: PLAYER_ID,
      name: 'Rivet',
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: false,
    }),
    PlayerEntity.create({
      id: OTHER_PLAYER_ID,
      name: 'Morn',
      faction_code: FactionCode.THE_ASH_LITURGY,
      system_controlled: false,
    }),
    PlayerEntity.create({
      id: SYSTEM_PLAYER_ID,
      name: 'Harrow',
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      system_controlled: true,
    }),
  ]
  building_levels: Partial<Record<BuildingCode, number>> = {
    [BuildingCode.RECYCLING_PLANT]: 1,
    [BuildingCode.MUSHROOM_FARM]: 1,
    [BuildingCode.SOLAR_PANEL]: 1,
  }
  technology_levels: Partial<Record<TechnologyCode, number>> = {}
  troops: Partial<Record<TroopCode, number>> = {}
  /** The player's outposts and the troops stationed on their cells (`outposts_worked`). */
  outposts: OutpostEntity[] = []
  stationed: TroopEntity[] = []
  in_alliance = false
  battle_record: BattleRecordCounts = { ...EMPTY_BATTLE_RECORD }
  battle_backfill_done = true
  backfill_sources: ObjectiveBackfillSources = {
    building_levels: 3,
    cities_owned: 1,
    technology_levels: 0,
    troops_owned: 0,
    defenses_owned: 0,
    outposts_owned: 0,
    trades_filled: 0,
    water_earned: 0,
    transport_reports: 0,
    spy_reports: 0,
    exploration_reports: 0,
    reinforcement_reports: 0,
  }
  earnings_per_second: Resource = {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  }
  fragment_counts: Record<string, number> = {}
  stock: ResourceStockEntity = testResourceStock({
    cell_id: 'city-cell',
    plastic: 100,
    mushroom: 100,
  })
  cities: CityEntity[] = [
    CityEntity.create({
      id: CITY_ID,
      name: 'Nouvelle-Rouille',
      player_id: PLAYER_ID,
      cell_id: 'city-cell',
    } as unknown as Parameters<typeof CityEntity.create>[0]),
    CityEntity.create({
      id: OTHER_CITY_ID,
      name: 'Cendre',
      player_id: OTHER_PLAYER_ID,
      cell_id: 'other-cell',
    } as unknown as Parameters<typeof CityEntity.create>[0]),
  ]
  events: { event: AppEvent, payload: Record<string, unknown> }[] = []
  grants = vi.fn<StoryGrantPort['grant']>(async () => undefined)
  recorder = {
    count: vi.fn<ObjectiveRecorder['count']>(async () => undefined),
    notify: vi.fn<ObjectiveRecorder['notify']>(async () => undefined),
  }

  private locks = new Map<string, Promise<void>>()

  counter(player_id: string, code: string): number {
    return this.counters.get(player_id)?.[code] ?? 0
  }

  setCounter(player_id: string, code: string, value: number): void {
    this.counters.set(player_id, {
      ...(this.counters.get(player_id) ?? {}),
      [code]: value,
    })
  }

  rows({
    kind, status,
  }: { kind?: PlayerObjective['kind'], status?: ObjectiveStatus } = {}): PlayerObjective[] {
    return this.objectives.filter(row => (!kind || row.kind === kind) && (!status || row.status === status))
  }

  emitted(event: AppEvent): Record<string, unknown>[] {
    return this.events.filter(entry => entry.event === event).map(entry => entry.payload)
  }

  insertObjective(row: Partial<PlayerObjective> & Pick<PlayerObjective, 'kind' | 'code' | 'status'>): PlayerObjective {
    const objective: PlayerObjective = {
      id: nextId(),
      player_id: PLAYER_ID,
      period_key: null,
      baseline: 0,
      target: 1,
      reward: {},
      world_event_id: null,
      rerolled: false,
      backfilled: false,
      assigned_at: 0,
      completed_at: null,
      claimed_at: null,
      expires_at: null,
      ...row,
    }
    this.objectives.push(objective)
    return objective
  }

  repository(): Repository {
    // The fakes below close over the world they mutate.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const world = this
    const findPlayer = (id: string) => {
      const player = world.players.find(candidate => candidate.id === id)
      if (!player) throw new Error(PlayerError.NOT_FOUND)
      return player
    }
    return {
      player: {
        get: vi.fn(async (id: string) => findPlayer(id)),
        getByName: vi.fn(async (name: string) => {
          const player = world.players.find(candidate => candidate.name === name)
          if (!player) throw new Error(PlayerError.NOT_FOUND)
          return player
        }),
        getTitleCode: vi.fn(async (id: string) => world.titles.get(id) ?? null),
        setTitleCode: vi.fn(async ({
          player_id, title_code,
        }: { player_id: string, title_code: string | null }) => {
          world.titles.set(player_id, title_code)
        }),
      },
      player_counter: {
        add: vi.fn(async ({
          player_id, code, delta,
        }: { player_id: string, code: string, delta: number }) => {
          world.setCounter(player_id, code, world.counter(player_id, code) + delta)
        }),
        raiseTo: vi.fn(async ({
          player_id, values,
        }: { player_id: string, values: Record<string, number> }) => {
          for (const [
            code,
            value 
          ] of Object.entries(values)) {
            world.setCounter(player_id, code, Math.max(world.counter(player_id, code), value))
          }
        }),
        listByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => ({ ...(world.counters.get(player_id) ?? {}) })),
        lockEvaluation: vi.fn(async ({ player_id }: { player_id: string }) => {
          const held = world.locks.get(player_id)
          let release: () => void = () => undefined
          const next = new Promise<void>(resolve => {
            release = resolve
          })
          world.locks.set(player_id, (held ?? Promise.resolve()).then(() => next))
          transaction_locks.getStore()?.push(release)
          await held
        }),
        readBackfillSources: vi.fn(async () => world.backfill_sources),
        listPlayersToBackfill: vi.fn(async ({
          version, after_id, limit,
        }: { version: number, after_id: string | null, limit: number }) => world.players
          .filter(player => !player.system_controlled && world.counter(player.id, 'meta:backfill_version') < version)
          .map(player => player.id)
          .sort()
          .filter(id => !after_id || id > after_id)
          .slice(0, limit)),
        listHumanPlayerIds: vi.fn(async () => world.players.filter(player => !player.system_controlled).map(player => player.id)),
      },
      player_objective: {
        create: vi.fn(async (objective: NewPlayerObjective) => {
          if (world.objectives.some(row => row.player_id === objective.player_id && row.kind === objective.kind
            && row.code === objective.code && (row.period_key ?? '') === (objective.period_key ?? ''))) {
            return null
          }
          const id = nextId()
          world.objectives.push({
            ...objective,
            id,
          })
          return id
        }),
        getById: vi.fn(async (id: string) => {
          const row = world.objectives.find(candidate => candidate.id === id)
          return row ? { ...row } : null
        }),
        listByPlayer: vi.fn(async ({
          player_id, kinds, statuses, period_keys,
        }: { player_id: string, kinds?: string[], statuses?: string[], period_keys?: string[] }) => world.objectives
          .filter(row => row.player_id === player_id
            && (!kinds || kinds.includes(row.kind))
            && (!statuses || statuses.includes(row.status))
            && (!period_keys || (row.period_key !== null && period_keys.includes(row.period_key))))
          .map(row => ({ ...row }))),
        transition: vi.fn(async ({
          id, from, to, at, reward, backfilled,
        }: { id: string, from: ObjectiveStatus[], to: ObjectiveStatus, at: number, reward?: PlayerObjective['reward'], backfilled?: boolean }) => {
          const row = world.objectives.find(candidate => candidate.id === id)
          if (!row || !from.includes(row.status)) return false
          row.status = to
          if (to === 'completed') row.completed_at = at
          if (to === 'claimed') {
            row.claimed_at = at
            row.completed_at = row.completed_at ?? at
          }
          if (reward !== undefined) row.reward = reward
          if (backfilled !== undefined) row.backfilled = backfilled
          return true
        }),
        expireTasks: vi.fn(async ({
          player_id, kind, period_key,
        }: { player_id: string, kind: string, period_key: string }) => {
          for (const row of world.objectives) {
            if (row.player_id === player_id && row.kind === kind && row.period_key !== period_key
              && (row.status === 'active' || row.status === 'completed')) {
              row.status = 'expired'
            }
          }
        }),
        expireOverdue: vi.fn(async ({
          player_id, at,
        }: { player_id: string, at: number }) => {
          for (const row of world.objectives) {
            if (row.player_id === player_id && row.expires_at !== null && row.expires_at <= at
              && (row.status === 'active' || row.status === 'completed')) {
              row.status = 'expired'
            }
          }
        }),
        delete: vi.fn(async (id: string) => {
          world.objectives = world.objectives.filter(row => row.id !== id)
        }),
        deleteTasks: vi.fn(async ({
          player_id, period_keys,
        }: { player_id: string, period_keys: string[] }) => {
          world.objectives = world.objectives.filter(row => !(row.player_id === player_id
            && (row.kind === 'daily' || row.kind === 'weekly') && row.period_key !== null && period_keys.includes(row.period_key)))
        }),
      },
      player_achievement: {
        insertMany: vi.fn(async ({
          player_id, tiers, earned_at, backfilled,
        }: { player_id: string, tiers: { code: AchievementCode, tier: AchievementTier }[], earned_at: number, backfilled: boolean }) => {
          const inserted: { code: AchievementCode, tier: AchievementTier }[] = []
          for (const {
            code, tier 
          } of tiers) {
            if (!world.achievements.some(row => row.player_id === player_id && row.code === code && row.tier === tier)) {
              world.achievements.push({
                player_id,
                code,
                tier,
                earned_at,
                backfilled,
              })
              inserted.push({
                code,
                tier,
              })
            }
          }
          return inserted
        }),
        listByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => world.achievements
          .filter(row => row.player_id === player_id)
          .sort((a, b) => b.earned_at - a.earned_at)
          .map(({
            code, tier, earned_at, backfilled,
          }) => ({
            code,
            tier,
            earned_at,
            backfilled,
          }))),
      },
      building: { getMaxLevelsForPlayer: vi.fn(async () => ({ ...world.building_levels })) },
      technology: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => Object.entries(world.technology_levels).map(([
          code,
          level 
        ]) => TechnologyEntity.create({
          id: `tech-${code}`,
          code: code as TechnologyCode,
          player_id,
          level: level ?? 0,
        }))),
      },
      troop: {
        sumCountsByCodeForPlayer: vi.fn(async () => ({ ...world.troops })),
        listInCell: vi.fn(async ({
          cell_id, player_id,
        }: { cell_id: string, player_id: string }) => world.stationed.filter(troop => troop.cell_id === cell_id && troop.player_id === player_id)),
      },
      city: {
        count: vi.fn(async ({ player_id }: { player_id: string }) => world.cities.filter(city => city.player_id === player_id).length),
        list: vi.fn(async ({ player_id }: { player_id: string }) => world.cities.filter(city => city.player_id === player_id)),
        get: vi.fn(async (id: string) => {
          const city = world.cities.find(candidate => candidate.id === id)
          if (!city) throw new Error('city:not-found')
          return city
        }),
      },
      outpost: {
        countForPlayer: vi.fn(async ({ player_id }: { player_id: string }) => world.outposts.filter(outpost => outpost.player_id === player_id).length),
        list: vi.fn(async ({ player_id }: { player_id: string }) => world.outposts.filter(outpost => outpost.player_id === player_id)),
      },
      alliance: { findMembership: vi.fn(async () => world.in_alliance ? { alliance_id: 'alliance-1' } : null) },
      resource_stock: {
        getByCellId: vi.fn(async () => world.stock),
        updateOne: vi.fn(async (stock: ResourceStockEntity) => {
          world.stock = stock
        }),
      },
    } as unknown as Repository
  }

  /** An outpost of the player with these troops stationed on it. */
  addOutpost({
    type,
    troops = {},
    player_id = PLAYER_ID,
  }: { type: OutpostType, troops?: Partial<Record<TroopCode, number>>, player_id?: string }): OutpostEntity {
    const outpost = OutpostEntity.create({
      id: nextId(),
      player_id,
      cell_id: nextId(),
      type,
    })
    this.outposts.push(outpost)
    for (const [
      code,
      count,
    ] of Object.entries(troops)) {
      this.stationed.push(TroopEntity.create({
        id: nextId(),
        player_id,
        cell_id: outpost.cell_id,
        movement_id: null,
        code: code as TroopCode,
        count: count ?? 0,
      }))
    }
    return outpost
  }

  install(): this {
    installLockReleasingDatabase()
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository())
    const battle_record: BattleRecordPort = {
      get: async () => this.battle_record,
      backfillDone: async () => this.battle_backfill_done,
    }
    vi.spyOn(Factory, 'getBattleRecordPort').mockReturnValue(battle_record)
    const story_state: StoryStatePort = {
      hasFragment: async () => false,
      hasVisitedSite: async () => false,
      fragmentCount: async ({ arc }) => this.fragment_counts[arc] ?? 0,
      holdsRelic: async () => false,
    }
    vi.spyOn(Factory, 'getStoryStatePort').mockReturnValue(story_state)
    vi.spyOn(Factory, 'getStoryGrantPort').mockReturnValue({ grant: this.grants })
    Factory.setObjectiveRecorder(this.recorder)
    const event_bus = {
      emit: (event: AppEvent, payload: Record<string, unknown>) => {
        this.events.push({
          event,
          payload,
        })
        return true
      },
    }
    vi.spyOn(Factory, 'getEventBus').mockReturnValue(event_bus as unknown as AppEventBus)
    vi.spyOn(ProductionService, 'getCityEarningsBySecond').mockImplementation(async () => this.earnings_per_second)
    vi.spyOn(ProductionService, 'getOutpostEarningsBySecond').mockImplementation(async () => this.earnings_per_second)
    return this
  }
}
