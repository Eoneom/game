import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { runCommand } from '#command/run'
import { territoryKey } from '#app/port/territory'
import { ReportEntity } from '#core/communication/report/entity'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { SHADE_DETECTION_LEVEL } from '#core/guild/constant/rules'
import { TechnologyCode } from '#core/technology/constant/code'
import {
  PASSAGE_DETECTION_LEVEL,
  PASSAGE_GROUP_MAX,
  PASSAGE_GROUP_WINDOW_MS,
} from '#core/territory/constant'
import { TerritoryService } from '#core/territory/service'
import type {
  PassageAction,
  ReportTerritoryPassageMetadata,
  TerritoryCellWithSeat,
  TerritoryPassage,
} from '#core/territory/type'
import { MovementAction } from '#core/troop/constant/movement-action'
import type { MovementEntity } from '#core/troop/movement/entity'
import { FieldPostService } from '#core/troop/post/service'
import { TroopError } from '#core/troop/error'
import { decodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { id } from '#shared/identification'

const EMPTY_RESOURCES = {
  plastic: 0,
  mushroom: 0,
  plasma: 0,
  water: 0,
}

/** `attack` and `spy` only, never a horde nor a concealed attack, and only with a stored path (§4). */
export const isPassageCandidate = (movement: MovementEntity): boolean =>
  (movement.action === MovementAction.ATTACK || movement.action === MovementAction.SPY)
  && movement.world_event_id === null
  && !movement.concealed
  && Boolean(movement.path)
  && movement.arrive_at !== null

const passageAction = (movement: MovementEntity): PassageAction => movement.action === MovementAction.SPY ? 'spy' : 'attack'

/** The owners whose claimed cells the path meets from `from_index` on, with the path index of the first such cell. */
async function crossingsOf({
  path,
  from_index,
}: {
  path: Coordinates[]
  from_index: number
}): Promise<{ crossings: Map<string, number>, claims: Map<string, TerritoryCellWithSeat> }> {
  const claims = await Factory.getTerritoryPort().claimsAt(path.slice(Math.max(1, from_index)))
  const crossings = TerritoryService.firstCrossings(path, cell => claims.get(territoryKey(cell))?.player_id ?? null, from_index)
  return {
    crossings,
    claims,
  }
}

/**
 * Passage jobs of a movement (§4): its path from `from_index` (the origin excluded) is matched against the territory
 * in one query; each human owner other than the mover gets a `territory.passage` job at the entry time of their first
 * crossed cell. The singleton key keeps one job per movement and owner, so owners already scheduled are skipped.
 */
async function schedulePassagesFrom({
  movement,
  from_index,
  at,
}: {
  movement: MovementEntity
  from_index: number
  at: number
}): Promise<number> {
  if (!isPassageCandidate(movement) || movement.arrive_at === null) {
    return 0
  }
  const path = decodePath(movement.path)
  if (path.length < 2) {
    return 0
  }
  const { crossings } = await crossingsOf({
    path,
    from_index,
  })
  crossings.delete(movement.player_id)
  if (crossings.size === 0) {
    return 0
  }
  const repository = Factory.getRepository()
  const owners = await repository.player.listByIds([ ...crossings.keys() ])
  const humans = new Set(owners.filter(owner => !owner.system_controlled).map(owner => owner.id))
  if (humans.size === 0) {
    return 0
  }
  const cumulative = await Factory.getRoutePort().cumulativeCosts(path)
  let scheduled = 0
  for (const [
    owner_player_id,
    index,
  ] of crossings) {
    if (!humans.has(owner_player_id)) {
      continue
    }
    const entry_at = TerritoryService.timeAt({
      started_at: movement.started_at,
      arrive_at: movement.arrive_at,
      cumulative,
      index,
    })
    await Factory.getJobQueue().scheduleTerritoryPassage({
      movement_id: movement.id,
      owner_player_id,
      execute_at: Math.max(entry_at, at),
    })
    scheduled++
  }
  return scheduled
}

/** `createTroopMovement` of an `attack` or `spy`, for human and system movers alike (§4 step 1). */
export async function scheduleTerritoryPassages({
  movement,
  at,
}: {
  movement: MovementEntity
  at: number
}): Promise<number> {
  return schedulePassagesFrom({
    movement,
    from_index: 1,
    at,
  })
}

/**
 * After a territory change (§4 step 2): the in-flight hostile movements whose remaining path meets the changed cells
 * get jobs for the owners who have none yet, so land claimed while a movement travels is still noticed.
 */
export async function rescheduleTerritoryPassages({
  cells,
  at,
}: {
  cells: Coordinates[]
  at: number
}): Promise<number> {
  if (cells.length === 0) {
    return 0
  }
  const changed = new Set(cells.map(territoryKey))
  const movements = (await Factory.getRepository().movement.listInFlight({ at })).filter(isPassageCandidate)
  let scheduled = 0
  for (const movement of movements) {
    if (movement.arrive_at === null) {
      continue
    }
    const path = decodePath(movement.path)
    const cumulative = await Factory.getRoutePort().cumulativeCosts(path)
    const current = TerritoryService.indexAt({
      started_at: movement.started_at,
      arrive_at: movement.arrive_at,
      cumulative,
      at,
    })
    if (!path.slice(Math.max(1, current)).some(cell => changed.has(territoryKey(cell)))) {
      continue
    }
    scheduled += await schedulePassagesFrom({
      movement,
      from_index: Math.max(1, current),
      at,
    })
  }
  return scheduled
}

/** The movement as the job sees it, `null` when it is gone (arrived, destroyed). */
async function findMovement(movement_id: string, at: number): Promise<MovementEntity | null> {
  try {
    const movement = await Factory.getRepository().movement.getById(movement_id)
    return movement.arrive_at !== null && movement.arrive_at > at ? movement : null
  } catch (err) {
    if ((err as Error).message === TroopError.MOVEMENT_NOT_FOUND) {
      return null
    }
    throw err
  }
}

/** The owner's claimed cells on the remaining path, outside mist (§4 step 4), with their path index. */
async function ownerCellsOnPath({
  movement,
  owner_player_id,
  at,
}: {
  movement: MovementEntity
  owner_player_id: string
  at: number
}): Promise<{ path: Coordinates[], indices: number[], claims: Map<string, TerritoryCellWithSeat> }> {
  const path = decodePath(movement.path)
  const claims = await Factory.getTerritoryPort().claimsAt(path.slice(1))
  const world_events = Factory.getWorldEventService()
  const indices: number[] = []
  for (let index = 1; index < path.length; index++) {
    const claim = claims.get(territoryKey(path[index]))
    if (claim?.player_id === owner_player_id && !world_events.isMisted(path[index], at)) {
      indices.push(index)
    }
  }
  return {
    path,
    indices,
    claims,
  }
}

/** Aimed at one of the owner's cities, outposts or stationed troops: an incoming attack or a secret spy (030). */
async function isAimedAtOwner(movement: MovementEntity, owner_player_id: string): Promise<boolean> {
  const repository = Factory.getRepository()
  const cell = await repository.cell.getCell({ coordinates: movement.destination })
  const [
    city,
    outpost,
    troops,
  ] = await Promise.all([
    repository.city.searchByCell({ cell_id: cell.id }),
    repository.outpost.searchByCell({ cell_id: cell.id }),
    repository.troop.listInCell({
      cell_id: cell.id,
      player_id: owner_player_id,
    }),
  ])
  return Boolean(city?.isOwnedBy(owner_player_id))
    || Boolean(outpost?.isOwnedBy(owner_player_id))
    || troops.some(troop => troop.movement_id === null && troop.count > 0)
}

async function areAllied(left: string, right: string): Promise<boolean> {
  const repository = Factory.getRepository()
  const [
    left_membership,
    right_membership,
  ] = await Promise.all([
    repository.alliance.findMembership(left),
    repository.alliance.findMembership(right),
  ])
  return left_membership !== null && left_membership.alliance_id === right_membership?.alliance_id
}

/**
 * `sendTerritoryPassageAlert` (§4 step 3), the `territory.passage` job: re-reads the movement and the current
 * territory, reschedules itself when the first entry moved later, then checks the conditions again (alliance,
 * destination, Détection, Ombres) and sends the alert, appended to a recent unread report about the same mover.
 */
export async function sendTerritoryPassageAlert({
  movement_id,
  owner_player_id,
  at,
}: {
  movement_id: string
  owner_player_id: string
  at: number
}): Promise<{ report_id: string, grouped: boolean } | null> {
  const result = await runCommand('territory:passage', async () => {
    const repository = Factory.getRepository()
    const movement = await findMovement(movement_id, at)
    if (!movement || !isPassageCandidate(movement) || movement.arrive_at === null || movement.player_id === owner_player_id) {
      return null
    }
    const {
      path,
      indices,
      claims,
    } = await ownerCellsOnPath({
      movement,
      owner_player_id,
      at,
    })
    if (indices.length === 0) {
      return null
    }
    const cumulative = await Factory.getRoutePort().cumulativeCosts(path)
    const first = indices[0]
    const entry_at = TerritoryService.timeAt({
      started_at: movement.started_at,
      arrive_at: movement.arrive_at,
      cumulative,
      index: first,
    })
    if (entry_at > at) {
      // Cells changed hands: the first entry is later now.
      await Factory.getJobQueue().scheduleTerritoryPassage({
        movement_id,
        owner_player_id,
        execute_at: entry_at,
      })
      return null
    }

    const [
      owner,
      mover,
    ] = await Promise.all([
      repository.player.get(owner_player_id),
      repository.player.get(movement.player_id),
    ])
    if (owner.system_controlled) {
      return null
    }
    if (await repository.territory.hasPassageAlert({
      player_id: owner_player_id,
      movement_id,
    })) {
      return null
    }
    if (await areAllied(owner_player_id, movement.player_id)) {
      return null
    }
    if (await isAimedAtOwner(movement, owner_player_id)) {
      return null
    }
    const levels = await AppService.getTechnologyLevels({
      player_id: owner_player_id,
      codes: [ TechnologyCode.DETECTION ],
    })
    const detection = levels[TechnologyCode.DETECTION]
    if (detection < PASSAGE_DETECTION_LEVEL) {
      return null
    }
    if (movement.action === MovementAction.SPY && detection < SHADE_DETECTION_LEVEL) {
      const troops = await repository.troop.listByMovement({ movement_id })
      if (FieldPostService.isShadeOnly(troops)) {
        return null
      }
    }

    const [ tag ] = await repository.alliance.listTagsByPlayerIds([ mover.id ])
    const passage: TerritoryPassage = {
      movement_id,
      action: passageAction(movement),
      entry_at,
    }
    const mover_view = {
      id: mover.id,
      name: mover.name,
      alliance_tag: tag?.tag ?? null,
      faction_code: mover.faction_code,
    }

    const groupable = await repository.territory.findGroupablePassageReport({
      player_id: owner_player_id,
      mover_player_id: mover.id,
      since: at - scaleGameDurationMs(PASSAGE_GROUP_WINDOW_MS),
    })
    let report_id: string
    let metadata: ReportTerritoryPassageMetadata
    let grouped = false
    if (groupable && groupable.metadata.passages.length < PASSAGE_GROUP_MAX) {
      metadata = {
        mover: mover_view,
        passages: [
          ...groupable.metadata.passages,
          passage,
        ],
      }
      await repository.territory.updatePassageReport({
        report_id: groupable.report_id,
        metadata,
      })
      report_id = groupable.report_id
      grouped = true
    } else {
      // The seat of the owner's settlement claiming the entry cell: no crossed cell, origin or destination is stored.
      const seat = claims.get(territoryKey(path[first]))?.seat ?? path[first]
      const report = ReportEntity.create({
        id: id(),
        type: ReportType.TERRITORY_PASSAGE,
        was_read: false,
        troops: [],
        player_id: owner_player_id,
        recorded_at: at,
        origin: seat,
        destination: seat,
        resources: EMPTY_RESOURCES,
        remaining_resources: EMPTY_RESOURCES,
      })
      metadata = {
        mover: mover_view,
        passages: [ passage ],
      }
      await repository.report.create(report)
      await repository.territory.savePassageReport({
        report_id: report.id,
        mover_player_id: mover.id,
        metadata,
      })
      report_id = report.id
    }

    Factory.afterCommit(() => {
      Factory.getEventBus().emit(AppEvent.TerritoryPassage, {
        player_id: owner_player_id,
        report_id,
        movement_id,
        mover: {
          id: mover_view.id,
          name: mover_view.name,
          alliance_tag: mover_view.alliance_tag,
        },
        action: passage.action,
        entry_at,
        passage_count: metadata.passages.length,
        grouped,
      })
    })
    return {
      report_id,
      grouped,
    }
  })
  return result
}
