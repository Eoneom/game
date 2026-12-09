import { Factory } from '#app/factory'
import { endOccupation } from '#app/command/occupation/end'
import { isCombatTroop } from '#app/command/occupation/shared'
import { closePost } from '#app/command/troop/post/shared'
import {
  type UpkeepReportFigures,
  writeUpkeepReport,
} from '#app/command/troop/upkeep-report'
import type { MushroomDebit } from '#app/port/repository/resource-stock'
import { upkeepTickIntervalMs } from '#app/scheduling/intervals'
import {
  gameHourMs,
  type PlayerUpkeepReading,
  readUpkeep,
} from '#app/service/upkeep'
import { runCommand } from '#command/run'
import { AppEvent } from '#core/events'
import { CombatRole } from '#core/troop/constant/combat-role'
import { troop_characteristics } from '#core/troop/constant/characteristic'
import {
  DESERTION_RATE_PER_HOUR,
  DESERTION_REPORT_EVERY_HOURS,
  UPKEEP_FREE_PERIOD_MS,
  UPKEEP_LOW_RESERVES_HOURS,
  UPKEEP_LOW_RESERVES_REARM_HOURS,
  UPKEEP_SHORTAGE_GRACE_HOURS,
} from '#core/troop/constant/upkeep'
import { TroopEntity } from '#core/troop/entity'
import {
  desertionLosses,
  type DesertionStack,
  distributeDebit,
  EMPTY_DESERTION_PENDING,
  initialUpkeepState,
  mergeLosses,
  type PlayerUpkeepState,
  upkeepShareOfProduction,
  upkeepStatus,
} from '#core/troop/upkeep'
import type {
  DesertionLoss,
  UpkeepUpdatedPayload,
} from '#core/troop/view'
import type { Coordinates } from '#core/world/value/coordinates'

const ORIGIN: Coordinates = {
  x: 0,
  y: 0,
}

type UpkeepAlert = UpkeepUpdatedPayload['alert']

/** What one Player's tick tells the web, emitted after the commit (real Players only). */
interface UpkeepNotice {
  alert: UpkeepAlert
  report_id: string | null
  deserted: number
}

/** The figures of a report, from the stored rates. */
const figuresOf = (state: PlayerUpkeepState, reserves_hours: number | null): UpkeepReportFigures => ({
  rate_per_hour: state.rate_per_hour,
  mushroom_production_per_hour: state.mushroom_production_per_hour,
  reserves_hours,
  shortage_since: state.shortage_since,
})

/** `upkeep:updated` to a real Player once the transaction commits. */
function emitUpkeepUpdated({
  state,
  reading,
  notice,
  at,
}: {
  state: PlayerUpkeepState
  reading: PlayerUpkeepReading
  notice: UpkeepNotice
  at: number
}): void {
  Factory.afterCommit(() => {
    Factory.getEventBus().emit(AppEvent.UpkeepUpdated, {
      player_id: state.player_id,
      status: upkeepStatus({
        state,
        at,
        game_hour_ms: gameHourMs(),
      }),
      rate_per_hour: state.rate_per_hour,
      share: upkeepShareOfProduction(state),
      deserted: notice.deserted,
      alert: notice.alert,
      report_id: notice.report_id,
      reserves_hours: reading.shares.reserves_hours,
    })
  })
}

/** The Player's first city on the map, where their `upkeep` reports point. */
async function reportCoordinates(reading: PlayerUpkeepReading): Promise<Coordinates> {
  const first = reading.cities[0]
  if (!first) {
    return ORIGIN
  }
  const [ cell ] = await Factory.getRepository().cell.listByIds([ first.city.cell_id ])
  return cell?.coordinates ?? ORIGIN
}

/**
 * The minute's charge of one Player (§2.1 steps 4–6, §3.2 start, §7 `low_reserves`): what is owed since the last tick
 * with the carry, the debit spread over the cities, the hour's accounting, the Shortage start and the low reserves
 * warning. Returns the stocks to debit and what to tell the Player.
 */
async function chargePlayer({
  state: previous,
  reading,
  human,
  at,
}: {
  state: PlayerUpkeepState
  reading: PlayerUpkeepReading
  human: boolean
  at: number
}): Promise<{ state: PlayerUpkeepState, debits: MushroomDebit[], notice: UpkeepNotice | null }> {
  const hour_ms = gameHourMs()
  const charged = at >= previous.charge_from
  const rate = reading.rates.total
  let whole = 0
  let carry = 0
  if (charged) {
    const from = Math.max(previous.charged_at, previous.charge_from)
    const owed = rate * Math.max(0, at - from) / hour_ms + (previous.charged_at >= previous.charge_from ? previous.carry : 0)
    whole = Math.floor(owed)
    carry = owed - whole
  }
  const debit = distributeDebit(whole, reading.cities.map(city => ({
    city_id: city.city.id,
    production: city.production_per_hour,
    stock: city.stock?.mushroom ?? 0,
  })))
  const debits: MushroomDebit[] = []
  for (const city of reading.cities) {
    const amount = debit.paid.get(city.city.id) ?? 0
    if (city.stock && amount > 0) {
      debits.push({
        stock_id: city.stock.id,
        amount,
      })
    }
  }
  let state: PlayerUpkeepState = {
    ...previous,
    charged_at: at,
    carry,
    rate_per_hour: rate,
    raw_rate_per_hour: reading.rates.raw,
    en_ville_per_hour: reading.rates.en_ville,
    en_campagne_per_hour: reading.rates.en_campagne,
    mushroom_production_per_hour: reading.production_per_hour,
    hour_owed: previous.hour_owed + whole,
    hour_paid: previous.hour_paid + (whole - debit.unpaid),
  }
  let notice: UpkeepNotice | null = null
  const figures = () => figuresOf(state, reading.shares.reserves_hours)
  const coordinates = () => reportCoordinates(reading)

  if (charged && previous.charged_at < previous.charge_from && rate > 0) {
    notice = {
      alert: 'charged',
      report_id: null,
      deserted: 0,
    }
  }
  if (charged && debit.unpaid > 0 && state.shortage_since === null) {
    state = {
      ...state,
      shortage_since: at,
      desertion_pending: { ...EMPTY_DESERTION_PENDING },
      desertion_carry: 0,
      desertion_reported_at: null,
    }
    const report_id = human
      ? await writeUpkeepReport({
        player_id: state.player_id,
        kind: 'shortage',
        figures: figures(),
        details: { desertion_from: at + UPKEEP_SHORTAGE_GRACE_HOURS * hour_ms },
        coordinates: await coordinates(),
        at,
      })
      : null
    notice = {
      alert: 'shortage',
      report_id,
      deserted: 0,
    }
  } else if (charged && !reading.shares.fed && state.shortage_since === null) {
    const reserves = reading.shares.reserves_hours ?? 0
    if (reserves <= UPKEEP_LOW_RESERVES_HOURS && !state.low_reserves_warned) {
      state = {
        ...state,
        low_reserves_warned: true,
      }
      const report_id = human
        ? await writeUpkeepReport({
          player_id: state.player_id,
          kind: 'low_reserves',
          figures: figures(),
          coordinates: await coordinates(),
          at,
        })
        : null
      notice = {
        alert: 'low_reserves',
        report_id,
        deserted: 0,
      }
    } else if (reserves > UPKEEP_LOW_RESERVES_REARM_HOURS && state.low_reserves_warned) {
      state = {
        ...state,
        low_reserves_warned: false,
      }
    }
  }
  if (!notice && upkeepStatus({
    state: previous,
    at,
    game_hour_ms: hour_ms,
  }) !== upkeepStatus({
    state,
    at,
    game_hour_ms: hour_ms,
  })) {
    notice = {
      alert: null,
      report_id: null,
      deserted: 0,
    }
  }
  return {
    state,
    debits,
    notice,
  }
}

/**
 * The deserters of one hungry hour taken from the Player's stationed stacks (§3.3), and their consequences: a stack at 0
 * is deleted, a Field post left without units leaves its cargo as Wreckage and closes, an Occupation garrison without
 * combat units ends `abandoned`. Assigned carriers are reconciled by the next `route.check`. Not battle losses.
 */
async function desert({
  state,
  coverage,
  at,
}: {
  state: PlayerUpkeepState
  coverage: number
  at: number
}): Promise<{ deserters: number, losses: DesertionLoss[], carry: number }> {
  const repository = Factory.getRepository()
  const player_id = state.player_id
  const [
    stationed,
    battle_cells,
    own_cities,
    own_outposts,
  ] = await Promise.all([
    repository.player_upkeep.listStationed(player_id),
    repository.player_upkeep.listBattleCellIds(),
    repository.city.list({ player_id }),
    repository.outpost.list({ player_id }),
  ])
  // The rows of the Player's own settlements stay at 0, as after a battle (recruitment and gathering read them).
  const home_cells = new Set([
    ...own_cities.map(city => city.cell_id),
    ...own_outposts.map(outpost => outpost.cell_id),
  ])
  const fighting = new Set(battle_cells)
  const carrier_cells = [ ...new Set(stationed
    .filter(troop => troop_characteristics[troop.code].combat_role === CombatRole.CARRIER && troop.cell_id)
    .map(troop => troop.cell_id as string)) ]
  const reservations = new Map<string, number>()
  for (const cell_id of carrier_cells) {
    for (const reservation of await repository.exchange.listReservedInCell({
      cell_id,
      player_id,
    })) {
      const key = `${cell_id}:${reservation.troop_code}`
      reservations.set(key, (reservations.get(key) ?? 0) + reservation.count)
    }
  }
  const stacks: DesertionStack[] = stationed.map(troop => ({
    id: troop.id,
    code: troop.code,
    count: troop.count,
    protected_count: fighting.has(troop.cell_id ?? '')
      ? troop.count
      : Math.min(troop.count, reservations.get(`${troop.cell_id}:${troop.code}`) ?? 0),
  }))
  const result = desertionLosses({
    stacks,
    coverage,
    carry: state.desertion_carry,
  })
  if (result.deserters <= 0) {
    return {
      deserters: 0,
      losses: [],
      carry: result.carry,
    }
  }
  const touched = stationed.filter((_, index) => result.taken[index] > 0)
  const cells = new Map((await repository.cell.listByIds([ ...new Set(touched.map(troop => troop.cell_id as string)) ])).map(cell => [
    cell.id,
    cell.coordinates,
  ]))
  const losses: DesertionLoss[] = []
  const left = new Map<string, TroopEntity[]>()
  for (const [
    index,
    troop,
  ] of stationed.entries()) {
    const taken = result.taken[index]
    const cell_id = troop.cell_id as string
    if (taken <= 0) {
      left.set(cell_id, [ ...left.get(cell_id) ?? [], troop ])
      continue
    }
    losses.push({
      code: troop.code,
      count: taken,
      coordinates: cells.get(cell_id) ?? ORIGIN,
    })
    if (troop.count - taken <= 0 && !home_cells.has(cell_id)) {
      await repository.troop.delete(troop.id)
    } else if (troop.count - taken <= 0) {
      await repository.troop.updateOne(troop.removeCount(taken))
    } else {
      const updated = troop.removeCount(taken)
      await repository.troop.updateOne(updated)
      left.set(cell_id, [ ...left.get(cell_id) ?? [], updated ])
    }
  }

  const touched_cells = new Set(touched.map(troop => troop.cell_id as string))
  // A Field post emptied by Desertion: its cargo is left as Wreckage on its cell (068 Encounter path).
  for (const post of await repository.field_post.listByPlayers([ player_id ])) {
    if (!touched_cells.has(post.cell_id) || (left.get(post.cell_id) ?? []).length > 0) {
      continue
    }
    const wreckage = {
      plastic: post.cargo.plastic,
      mushroom: post.cargo.mushroom,
      plasma: post.cargo.plasma,
    }
    if (wreckage.plastic + wreckage.mushroom + wreckage.plasma > 0) {
      await repository.cell_wreckage.add({
        cell_id: post.cell_id,
        amounts: wreckage,
      })
    }
    await closePost({
      post,
      event: 'lost',
      at,
    })
  }
  // An Occupation garrison without combat units ends `abandoned` (070 §3.2).
  for (const open of await repository.occupation.listOpen()) {
    if (open.occupier_player_id !== player_id || !touched_cells.has(open.cell_id)) {
      continue
    }
    if ((left.get(open.cell_id) ?? []).some(troop => isCombatTroop(troop))) {
      continue
    }
    const occupation = await repository.occupation.findByIdForUpdate(open.id)
    if (occupation && occupation.ended_at === null) {
      await endOccupation({
        occupation,
        reason: 'abandoned',
        at,
      })
    }
  }
  return {
    deserters: result.deserters,
    losses,
    carry: result.carry,
  }
}

/**
 * The hourly evaluation (§3.2, §3.3): coverage of the game hour; a fully paid hour ends the Shortage (`restored`, the
 * last desertion summary); a hungry hour after 6 game hours of Shortage makes units desert (the first desertion
 * reported at once, then a summary every 6 game hours). A Fed hour re-arms the low reserves warning.
 */
async function evaluateHour({
  state: previous,
  reading,
  human,
  at,
}: {
  state: PlayerUpkeepState
  reading: PlayerUpkeepReading
  human: boolean
  at: number
}): Promise<{ state: PlayerUpkeepState, notice: UpkeepNotice | null }> {
  const hour_ms = gameHourMs()
  const coverage = previous.hour_owed > 0 ? Math.min(1, previous.hour_paid / previous.hour_owed) : 1
  const fully_paid = previous.hour_owed - previous.hour_paid < 1
  let state: PlayerUpkeepState = {
    ...previous,
    hour_started_at: at,
    hour_owed: 0,
    hour_paid: 0,
    low_reserves_warned: reading.shares.fed ? false : previous.low_reserves_warned,
  }
  let notice: UpkeepNotice | null = null
  if (previous.shortage_since === null) {
    return {
      state,
      notice,
    }
  }
  const pending = previous.desertion_pending
  const figures = () => figuresOf(state, reading.shares.reserves_hours)
  const desertionDetails = (losses: DesertionLoss[], coverages: number[], period_start: number | null) => ({
    losses,
    coverages,
    period_start,
    period_end: at,
    desertion_rate_per_hour: DESERTION_RATE_PER_HOUR * (1 - (pending.last_coverage ?? coverage)),
    total_deserted: pending.total,
  })

  if (fully_paid) {
    if (human && pending.losses.length > 0) {
      await writeUpkeepReport({
        player_id: state.player_id,
        kind: 'desertion',
        figures: figures(),
        details: desertionDetails(pending.losses, pending.coverages, previous.desertion_reported_at),
        coordinates: await reportCoordinates(reading),
        at,
      })
    }
    const report_id = human
      ? await writeUpkeepReport({
        player_id: state.player_id,
        kind: 'restored',
        figures: figures(),
        details: {
          period_start: previous.shortage_since,
          period_end: at,
          total_deserted: pending.total,
        },
        coordinates: await reportCoordinates(reading),
        at,
      })
      : null
    state = {
      ...state,
      shortage_since: null,
      desertion_carry: 0,
      desertion_pending: { ...EMPTY_DESERTION_PENDING },
      desertion_reported_at: null,
    }
    return {
      state,
      notice: {
        alert: 'restored',
        report_id,
        deserted: 0,
      },
    }
  }

  if (at - previous.shortage_since < UPKEEP_SHORTAGE_GRACE_HOURS * hour_ms) {
    state = {
      ...state,
      desertion_pending: {
        ...pending,
        last_coverage: coverage,
      },
    }
    return {
      state,
      notice,
    }
  }

  const deserted = await desert({
    state: previous,
    coverage,
    at,
  })
  let next_pending = {
    losses: mergeLosses(pending.losses, deserted.losses),
    coverages: [ ...pending.coverages, coverage ],
    total: pending.total + deserted.deserters,
    first_reported: pending.first_reported,
    last_coverage: coverage,
  }
  let reported_at = previous.desertion_reported_at
  let report_id: string | null = null
  const first = deserted.deserters > 0 && !pending.first_reported
  const summary_due = !first && reported_at !== null && at - reported_at >= DESERTION_REPORT_EVERY_HOURS * hour_ms && next_pending.losses.length > 0
  if (first || summary_due) {
    state = {
      ...state,
      desertion_pending: next_pending,
    }
    if (human) {
      report_id = await writeUpkeepReport({
        player_id: state.player_id,
        kind: 'desertion',
        figures: figures(),
        details: {
          ...desertionDetails(next_pending.losses, next_pending.coverages, reported_at ?? previous.shortage_since),
          desertion_rate_per_hour: DESERTION_RATE_PER_HOUR * (1 - coverage),
          total_deserted: next_pending.total,
        },
        coordinates: await reportCoordinates(reading),
        at,
      })
    }
    next_pending = {
      ...next_pending,
      losses: [],
      coverages: [],
      first_reported: true,
    }
    reported_at = at
  }
  state = {
    ...state,
    desertion_carry: deserted.carry,
    desertion_pending: next_pending,
    desertion_reported_at: reported_at,
  }
  if (first) {
    notice = {
      alert: 'desertion',
      report_id,
      deserted: deserted.deserters,
    }
  } else if (deserted.deserters > 0) {
    notice = {
      alert: null,
      report_id,
      deserted: deserted.deserters,
    }
  }
  return {
    state,
    notice,
  }
}

interface UpkeepTickResult {
  players: number
  debited: number
  evaluated: number
}

/**
 * `troop.upkeep` (§2.1): every Player with troops or cities. The charges go out in one transaction with one delta
 * statement; each Player whose game hour is over is then evaluated in their own transaction (one failure does not stop
 * the others).
 */
export async function tickUpkeep({ at }: { at: number }): Promise<UpkeepTickResult> {
  const repository = Factory.getRepository()
  const logger = Factory.getLogger('app:command:troop:upkeep')
  const readings = await readUpkeep({ at })
  const [
    rows,
    players,
  ] = await Promise.all([
    repository.player_upkeep.listAll(),
    repository.player.listByIds([ ...readings.keys() ]),
  ])
  const states = new Map(rows.map(row => [
    row.player_id,
    row,
  ]))
  const humans = new Set(players.filter(player => !player.system_controlled).map(player => player.id))
  const known = new Set(players.map(player => player.id))
  const due: string[] = []
  let debited = 0
  await runCommand('troop:upkeep', async () => {
    const debits: MushroomDebit[] = []
    for (const reading of readings.values()) {
      if (!known.has(reading.player_id)) {
        continue
      }
      const previous = states.get(reading.player_id) ?? initialUpkeepState({
        player_id: reading.player_id,
        at,
        free_period_ms: UPKEEP_FREE_PERIOD_MS,
      })
      const human = humans.has(reading.player_id)
      const charge = await chargePlayer({
        state: previous,
        reading,
        human,
        at,
      })
      debits.push(...charge.debits)
      await repository.player_upkeep.save(charge.state)
      if (charge.notice && human) {
        emitUpkeepUpdated({
          state: charge.state,
          reading,
          notice: charge.notice,
          at,
        })
      }
      if (at >= charge.state.hour_started_at + gameHourMs()) {
        due.push(reading.player_id)
      }
    }
    await repository.resource_stock.debitMushroom(debits)
    debited = debits.reduce((sum, debit) => sum + debit.amount, 0)
  }, { pulse: true })

  let evaluated = 0
  for (const player_id of due) {
    const reading = readings.get(player_id) as PlayerUpkeepReading
    const human = humans.has(player_id)
    try {
      await runCommand('troop:upkeep:hour', async () => {
        const state = await repository.player_upkeep.get(player_id)
        if (!state) {
          return
        }
        const result = await evaluateHour({
          state,
          reading,
          human,
          at,
        })
        await repository.player_upkeep.save(result.state)
        if (result.notice && human) {
          emitUpkeepUpdated({
            state: result.state,
            reading,
            notice: result.notice,
            at,
          })
        }
      }, { pulse: true })
      evaluated++
    } catch (err) {
      logger.error('upkeep hourly evaluation failed', {
        player_id,
        err,
      })
    }
  }
  return {
    players: readings.size,
    debited,
    evaluated,
  }
}

/** Job `troop.upkeep`: the tick, then the next one a game minute later. */
export async function runUpkeepTick({ at }: { at: number }): Promise<void> {
  try {
    await tickUpkeep({ at })
  } catch (err) {
    Factory.getLogger('app:command:troop:upkeep').error('troop upkeep tick failed', { err })
  } finally {
    await Factory.getJobQueue().scheduleTroopUpkeep({ execute_at: at + upkeepTickIntervalMs() })
  }
}
