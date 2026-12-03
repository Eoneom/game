import assert from 'assert'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { Factory } from '#adapter/factory'
import {
  rescheduleTerritoryPassages,
  scheduleTerritoryPassages,
  sendTerritoryPassageAlert,
} from '#app/command/territory/passage'
import { TerritoryPassagePositionQuery } from '#app/query/world/territory-passage'
import { TerritoryWorld } from '#app/test-support/territory-world'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { PASSAGE_GROUP_MAX } from '#core/territory/constant'
import { TerritoryError } from '#core/territory/error'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import { MovementEntity } from '#core/troop/movement/entity'
import { encodePath } from '#core/world/path/encoding'
import type { Coordinates } from '#core/world/value/coordinates'

const at = (x: number, y: number): Coordinates => ({
  x,
  y,
})

/** A straight row path from (from_x, y) to (to_x, y): one step per cell, so path cell i is reached at i × 1000. */
const rowPath = (from_x: number, to_x: number, y = 10): Coordinates[] => {
  const step = from_x <= to_x ? 1 : -1
  const cells: Coordinates[] = []
  for (let x = from_x; x !== to_x + step; x += step) {
    cells.push(at(x, y))
  }
  return cells
}

describe('territory passages (slice 065)', () => {
  let world: TerritoryWorld

  const foundCity = async (id: string, player_id: string, seat: Coordinates, claimed_since = 1) => {
    world.addCity(id, player_id, seat, claimed_since)
    await Factory.getTerritoryPort().onSettlementChanged({
      cell: { coordinates: seat },
      kind: 'city',
      at: claimed_since,
    })
  }

  const addMovement = ({
    id = 'm1',
    player_id = 'p2',
    action = MovementAction.ATTACK,
    path = rowPath(10, 30),
    started_at = 0,
    concealed = false,
    world_event_id = null,
  }: {
    id?: string
    player_id?: string
    action?: MovementAction
    path?: Coordinates[]
    started_at?: number
    concealed?: boolean
    world_event_id?: string | null
  } = {}): MovementEntity => {
    const movement = MovementEntity.create({
      id,
      player_id,
      action,
      origin: path[0],
      destination: path[path.length - 1],
      started_at,
      arrive_at: started_at + (path.length - 1) * 1000,
      path: encodePath(path),
      concealed,
      world_event_id,
    })
    world.movements.set(movement.id, movement)
    return movement
  }

  const alert = (movement_id = 'm1', owner_player_id = 'p1', time = 7000) => sendTerritoryPassageAlert({
    movement_id,
    owner_player_id,
    at: time,
  })

  beforeEach(async () => {
    world = new TerritoryWorld().install()
    world.addPlayer('p1')
    world.addPlayer('p2')
    world.addPlayer('p3')
    world.addPlayer('bot', { system_controlled: true })
    world.tags.set('p2', 'TAG')
    // p1's land on row 10: x 17 to 23.
    await foundCity('c1', 'p1', at(20, 10))
    world.events = []
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('scheduling', () => {
    it('schedules a job at the entry time of the first claimed cell, not at departure', async () => {
      const movement = addMovement()
      expect(await scheduleTerritoryPassages({
        movement,
        at: 0,
      })).toBe(1)
      expect(world.jobsNamed('territory.passage')).toEqual([
        {
          movement_id: 'm1',
          owner_player_id: 'p1',
          execute_at: 7000,
        },
      ])
    })

    it('only looks at attacks and spies, never hordes nor concealed attacks', async () => {
      for (const movement of [
        addMovement({
          id: 'explore',
          action: MovementAction.EXPLORE,
        }),
        addMovement({
          id: 'base',
          action: MovementAction.BASE,
        }),
        addMovement({
          id: 'horde',
          world_event_id: 'event',
        }),
        addMovement({
          id: 'concealed',
          concealed: true,
        }),
      ]) {
        expect(await scheduleTerritoryPassages({
          movement,
          at: 0,
        })).toBe(0)
      }
      expect(await scheduleTerritoryPassages({
        movement: addMovement({
          id: 'spy',
          action: MovementAction.SPY,
        }),
        at: 0,
      })).toBe(1)
    })

    it('skips the mover own land, the origin cell and system owners', async () => {
      await foundCity('cb', 'bot', at(30, 20))
      // Starts on p1's land (origin ignored), crosses the bot's land.
      const movement = addMovement({
        player_id: 'p2',
        path: [
          at(20, 10),
          ...rowPath(20, 30, 11).slice(1),
          ...Array.from({ length: 9 }, (_, index) => at(30, 12 + index)),
        ],
      })
      expect(await scheduleTerritoryPassages({
        movement,
        at: 0,
      })).toBe(1)
      // (21,11) is p1's: the first cell after the origin.
      expect(world.jobsNamed('territory.passage')).toEqual([
        expect.objectContaining({ owner_player_id: 'p1' }),
      ])

      world.jobs = []
      const own = addMovement({
        id: 'own',
        player_id: 'p1',
      })
      expect(await scheduleTerritoryPassages({
        movement: own,
        at: 0,
      })).toBe(0)
    })

    it('does not count a diagonal step grazing the corner of a territory', async () => {
      // The diagonal steps graze (18,11) and (19,12), both p1's, without standing on them.
      const movement = addMovement({
        path: [
          at(15, 11),
          at(16, 11),
          at(17, 11),
          at(18, 12),
          at(19, 13),
        ],
      })
      expect(world.ownerAt(at(18, 11))).toBe('p1')
      expect(world.ownerAt(at(19, 12))).toBe('p1')
      expect(await scheduleTerritoryPassages({
        movement,
        at: 0,
      })).toBe(0)
    })

    it('schedules the movements in flight when land is claimed during the trip', async () => {
      addMovement({ path: rowPath(1, 39, 20) })
      expect(world.jobsNamed('territory.passage')).toEqual([])

      await foundCity('c3', 'p3', at(30, 20), 5000)

      await vi.waitFor(() => expect(world.jobsNamed('territory.passage')).toEqual([
        {
          movement_id: 'm1',
          owner_player_id: 'p3',
          execute_at: 26_000,
        },
      ]))
    })

    it('ignores changes on cells the movement already passed', async () => {
      addMovement({ path: rowPath(1, 39, 20) })
      world.addCity('c3', 'p3', at(5, 20), 1)
      await Factory.getRepository().territory.replaceCells({
        cells: [ at(5, 20) ],
        rows: [
          {
            x: 5,
            y: 20,
            player_id: 'p3',
            location_kind: 'city',
            location_id: 'c3',
            claimed_at: 1,
          },
        ],
      })
      expect(await rescheduleTerritoryPassages({
        cells: [ at(5, 20) ],
        at: 10_000,
      })).toBe(0)
    })
  })

  describe('the alert', () => {
    it('sends a report and an event carrying only the mover, the action and the entry time', async () => {
      addMovement()
      const result = await alert()

      assert.ok(result)
      expect(result.grouped).toBe(false)
      const report = world.reports[0]
      expect(report.type).toBe(ReportType.TERRITORY_PASSAGE)
      expect(report.player_id).toBe('p1')
      expect(report.troops).toEqual([])
      // The seat of the claiming city, never the movement's origin or destination.
      expect(report.origin).toEqual(at(20, 10))
      expect(report.destination).toEqual(at(20, 10))
      expect(world.passage_reports.get(report.id)?.metadata).toEqual({
        mover: {
          id: 'p2',
          name: 'name-p2',
          alliance_tag: 'TAG',
          faction_code: world.players.get('p2')?.faction_code,
        },
        passages: [
          {
            movement_id: 'm1',
            action: 'attack',
            entry_at: 7000,
          },
        ],
      })
      expect(world.eventsNamed(AppEvent.TerritoryPassage)).toEqual([
        {
          player_id: 'p1',
          report_id: report.id,
          movement_id: 'm1',
          mover: {
            id: 'p2',
            name: 'name-p2',
            alliance_tag: 'TAG',
          },
          action: 'attack',
          entry_at: 7000,
          passage_count: 1,
          grouped: false,
        },
      ])
    })

    it('says the same at Détection 1 and 6', async () => {
      addMovement()
      await alert()
      const low = world.passage_reports.get(world.reports[0].id)?.metadata

      world.passage_reports.clear()
      world.reports = []
      world.detection.set('p1', 6)
      await alert()
      expect(world.passage_reports.get(world.reports[0].id)?.metadata).toEqual(low)
    })

    it('sends nothing at Détection 0, and counts Détection researched during the trip', async () => {
      world.detection.set('p1', 0)
      addMovement()
      expect(await alert()).toBeNull()
      expect(world.reports).toEqual([])
      expect(world.eventsNamed(AppEvent.TerritoryPassage)).toEqual([])

      world.detection.set('p1', 1)
      expect(await alert()).not.toBeNull()
    })

    it('skips allies', async () => {
      world.ally('a', [
        'p1',
        'p2',
      ])
      addMovement()
      expect(await alert()).toBeNull()
    })

    it('skips movements aimed at the owner city, outposts or troops, but alerts one ending inside', async () => {
      addMovement({ path: rowPath(10, 20) })
      expect(await alert()).toBeNull()

      world.troops.push(TroopEntity.create({
        id: 't1',
        player_id: 'p1',
        cell_id: world.cellAt(at(22, 10)).id,
        code: TroopCode.LEGIONNAIRE,
        count: 3,
        movement_id: null,
      }))
      addMovement({
        id: 'm2',
        path: rowPath(10, 22),
      })
      expect(await alert('m2')).toBeNull()

      addMovement({
        id: 'm3',
        path: rowPath(10, 18),
      })
      expect(await alert('m3')).not.toBeNull()
    })

    it('alerts once per movement and owner, even when the path re-enters', async () => {
      addMovement({
        path: [
          ...rowPath(10, 17),
          at(16, 10),
          ...rowPath(17, 30),
        ],
      })
      expect(await alert()).not.toBeNull()
      expect(await alert('m1', 'p1', 9000)).toBeNull()
      expect(world.reports).toHaveLength(1)
    })

    it('sends nothing once the movement is gone or the territory was lost meanwhile', async () => {
      expect(await alert('missing')).toBeNull()

      addMovement()
      expect(await alert('m1', 'p1', 21_000)).toBeNull()

      world.territory.clear()
      expect(await alert()).toBeNull()
      expect(world.reports).toEqual([])
    })

    it('reschedules itself when the first entry moved later', async () => {
      addMovement()
      for (const x of [
        17,
        18,
      ]) {
        world.territory.delete(`${x}:10`)
      }
      expect(await alert()).toBeNull()
      expect(world.jobsNamed('territory.passage')).toEqual([
        {
          movement_id: 'm1',
          owner_player_id: 'p1',
          execute_at: 9000,
        },
      ])
    })

    it('drops misted cells', async () => {
      addMovement()
      for (let x = 17; x <= 23; x++) {
        world.misted.add(`${x}:10`)
      }
      expect(await alert()).toBeNull()
    })

    it('only reports a spy of Ombres alone from Détection 5', async () => {
      addMovement({ action: MovementAction.SPY })
      world.troops.push(TroopEntity.create({
        id: 'shade',
        player_id: 'p2',
        cell_id: null,
        code: TroopCode.SHADOWS_SHADE,
        count: 2,
        movement_id: 'm1',
      }))
      world.detection.set('p1', 4)
      expect(await alert()).toBeNull()
      world.detection.set('p1', 5)
      const result = await alert()
      assert.ok(result)
      expect(world.passage_reports.get(result.report_id)?.metadata.passages[0].action).toBe('spy')
    })

    it('gives system owners nothing', async () => {
      await foundCity('cb', 'bot', at(30, 20))
      addMovement({ path: rowPath(20, 39, 20) })
      expect(await alert('m1', 'bot', 7000)).toBeNull()
      expect(world.reports).toEqual([])
    })
  })

  describe('grouping', () => {
    it('appends to the unread report about the same mover within the window, up to the cap', async () => {
      addMovement()
      addMovement({
        id: 'm2',
        started_at: 1000,
      })
      const first = await alert('m1', 'p1', 7000)
      const second = await alert('m2', 'p1', 8000)

      assert.ok(first && second)
      expect(second).toEqual({
        report_id: first.report_id,
        grouped: true,
      })
      expect(world.passage_reports.get(first.report_id)?.metadata.passages.map(passage => passage.movement_id)).toEqual([
        'm1',
        'm2',
      ])
      expect(world.eventsNamed(AppEvent.TerritoryPassage)[1]).toMatchObject({
        grouped: true,
        passage_count: 2,
      })
    })

    it('starts a new report once read, for another mover, or past the cap', async () => {
      addMovement()
      const first = await alert('m1', 'p1', 7000)
      assert.ok(first)
      const entry = world.passage_reports.get(first.report_id)
      assert.ok(entry)
      entry.was_read = true

      addMovement({
        id: 'm2',
        started_at: 1000,
      })
      const after_read = await alert('m2', 'p1', 8000)
      expect(after_read?.grouped).toBe(false)

      addMovement({
        id: 'm3',
        player_id: 'p3',
        started_at: 1000,
      })
      expect((await alert('m3', 'p1', 8000))?.grouped).toBe(false)

      const open = world.passage_reports.get(after_read?.report_id ?? '')
      assert.ok(open)
      open.metadata = {
        ...open.metadata,
        passages: Array.from({ length: PASSAGE_GROUP_MAX }, (_, index) => ({
          movement_id: `old-${index}`,
          action: 'attack' as const,
          entry_at: 1,
        })),
      }
      addMovement({
        id: 'm4',
        started_at: 1000,
      })
      expect((await alert('m4', 'p1', 8000))?.grouped).toBe(false)
    })
  })

  describe('« Voir sur la carte »', () => {
    const position = (movement_id: string, player_id: string, time: number) => new TerritoryPassagePositionQuery().run({
      player_id,
      movement_id,
      at: time,
    })

    it('gives the current cell while the movement is on the viewer land, outside mist', async () => {
      addMovement()
      await alert()
      expect(await position('m1', 'p1', 8000)).toEqual({ coordinates: at(18, 10) })

      world.misted.add('18:10')
      await assert.rejects(() => position('m1', 'p1', 8000), new RegExp(TerritoryError.PASSAGE_NOT_VISIBLE))
    })

    it('answers not visible once it left, arrived, or for a viewer who got no alert', async () => {
      addMovement()
      await alert()
      await assert.rejects(() => position('m1', 'p1', 15_000), new RegExp(TerritoryError.PASSAGE_NOT_VISIBLE))
      await assert.rejects(() => position('m1', 'p1', 25_000), new RegExp(TerritoryError.PASSAGE_NOT_VISIBLE))
      await assert.rejects(() => position('m1', 'p3', 8000), new RegExp(TerritoryError.PASSAGE_NOT_VISIBLE))
    })
  })
})
