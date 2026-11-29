import { onTerraformSettlementBattle } from '#app/command/terraform/hooks'
import {
  cancelTerraformProject,
  finishTerraformProject,
  startTerraformProject,
} from '#app/command/terraform/project'
import {
  cancelOutpostTerraform,
  finishTerraformConvoy,
  finishTerraformWork,
  orderOutpostTerraform,
  resumeOutpostTerraform,
} from '#app/command/terraform/work'
import { getCityTerraform } from '#app/query/terraform/city'
import { getOutpostTerraform } from '#app/query/terraform/outpost'
import { WorldExplorationQuery } from '#query/world/exploration'
import { WorldCellCache } from '#app/query/world/world-cells'
import { TerraformWorld } from '#app/test-support/terraform-world'
import { CityError } from '#core/city/error'
import { AppEvent } from '#core/events'
import { OutpostType } from '#core/outpost/constant/type'
import { TERRAFORM_DURATION_MS } from '#core/terraform/constant'
import { TerraformError } from '#core/terraform/error'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { createTroopMovement } from '#app/command/troop/movement/create'
import { TroopError } from '#core/troop/error'
import { scaleGameDurationMs } from '#shared/game-time-scale'
import { OutpostEntity } from '#core/outpost/entity'

const DAY = scaleGameDurationMs(TERRAFORM_DURATION_MS)
const RICH = {
  plastic: 5_000_000,
  mushroom: 5_000_000,
  plasma: 5_000_000,
  water: 5_000_000,
}

describe('terraforming (slice 060)', () => {
  let world: TerraformWorld
  let player_id: string

  beforeEach(() => {
    world = new TerraformWorld()
    world.bind()
    player_id = world.addPlayer('Aube')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('city projects', () => {
    const setup = (station_level: number, coefficients: { mushroom?: number, water?: number } = {}) => {
      const cell = world.addCell({
        x: 10,
        y: 10,
        mushroom: coefficients.mushroom ?? 0.57,
        water: coefficients.water ?? 1,
      })
      const city = world.addCity({
        player_id,
        cell,
        station_level,
      })
      world.setStock(cell.id, RICH)
      return {
        cell,
        city,
      }
    }

    it('gates the tiers by the station level (1 / 4 / 8)', async () => {
      const { city } = setup(0)
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'small',
      })).rejects.toThrow(TerraformError.STATION_LEVEL)
      world.station_levels.set(city.id, 3)
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'standard',
      })).rejects.toThrow(TerraformError.STATION_LEVEL)
      world.station_levels.set(city.id, 7)
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'large',
      })).rejects.toThrow(TerraformError.STATION_LEVEL)
    })

    it('runs one project per city, pays the cost and ends after 24 h with the tier gain', async () => {
      const {
        city, cell 
      } = setup(4)
      const project = await startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'standard',
      })
      expect(project.finish_at - project.started_at).toBe(DAY)
      expect(world.terraform_jobs).toEqual([
        {
          kind: 'project-finish',
          project_id: project.id,
          execute_at: project.finish_at,
        },
      ])
      expect(world.stockOf(cell.id)).toEqual({
        plastic: RICH.plastic - 120_000,
        mushroom: RICH.mushroom - 120_000,
        plasma: RICH.plasma - 60_000,
        water: RICH.water,
      })
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'mirrors',
        tier: 'small',
      })).rejects.toThrow(TerraformError.BUSY)
      expect(world.events.map(event => event.event)).toContain(AppEvent.TerraformStarted)

      // An early job does nothing.
      await finishTerraformProject({
        project_id: project.id,
        at: project.finish_at - 1,
      })
      expect(world.improvementOf(cell.id).mushroom).toBe(0)

      await finishTerraformProject({
        project_id: project.id,
        at: project.finish_at,
      })
      expect(world.improvementOf(cell.id).mushroom).toBe(0.1)
      expect(world.cell(cell.id).resource_coefficient.mushroom).toBeCloseTo(0.67)
      expect(world.projects.size).toBe(0)
      expect(world.lastTerraformReport(player_id)).toMatchObject({
        event: 'finished',
        resource: 'mushroom',
        project: 'soil',
        tier: 'standard',
        gain: 0.1,
        coefficient_before: 0.57,
      })
      const finished = world.events.find(event => event.event === AppEvent.TerraformFinished)?.payload as { gain: number, coefficient: number }
      expect(finished.gain).toBe(0.1)
      expect(finished.coefficient).toBeCloseTo(0.67)
    })

    it('repeats a tier at the same cost and gain', async () => {
      const {
        city, cell 
      } = setup(1)
      for (let run = 1; run <= 3; run++) {
        const project = await startTerraformProject({
          player_id,
          city_id: city.id,
          track: 'deep_salvage',
          tier: 'small',
        })
        await finishTerraformProject({
          project_id: project.id,
          at: project.finish_at,
        })
      }
      expect(world.improvementOf(cell.id).plastic).toBe(0.15)
      expect(world.stockOf(cell.id).plasma).toBe(RICH.plasma - 3 * 15_000)
    })

    it('adds water to the aquifer cost and shortens projects by 5 % per station level above 8', async () => {
      const {
        city, cell 
      } = setup(10)
      const project = await startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'aquifer',
        tier: 'large',
      })
      expect(world.stockOf(cell.id).water).toBe(RICH.water - 120_000)
      expect(project.finish_at - project.started_at).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.9))
    })

    it('refunds 80 % on cancel; the pending job then does nothing', async () => {
      const {
        city, cell 
      } = setup(1)
      const project = await startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'mirrors',
        tier: 'small',
      })
      const { refund } = await cancelTerraformProject({
        player_id,
        city_id: city.id,
      })
      expect(refund).toEqual({
        plastic: 24_000,
        mushroom: 24_000,
        plasma: 12_000,
        water: 0,
      })
      expect(world.stockOf(cell.id).plasma).toBe(RICH.plasma - 15_000 + 12_000)
      await finishTerraformProject({
        project_id: project.id,
        at: project.finish_at,
      })
      expect(world.improvementOf(cell.id).solar).toBe(0)
      await expect(cancelTerraformProject({
        player_id,
        city_id: city.id,
      })).rejects.toThrow(TerraformError.NOT_FOUND)
    })

    it('lands exactly on 3.5, then refuses further runs', async () => {
      const {
        city, cell 
      } = setup(8, { water: 3.42 })
      const project = await startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'aquifer',
        tier: 'large',
      })
      await finishTerraformProject({
        project_id: project.id,
        at: project.finish_at,
      })
      expect(world.improvementOf(cell.id).water).toBe(0.08)
      expect(world.cell(cell.id).resource_coefficient.water).toBe(3.5)
      expect(world.lastTerraformReport(player_id)?.gain).toBe(0.08)
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'aquifer',
        tier: 'small',
      })).rejects.toThrow(TerraformError.CAP_REACHED)
      const view = await getCityTerraform({
        player_id,
        city_id: city.id,
      })
      expect(view.tracks.find(track => track.track === 'aquifer')).toMatchObject({
        base: 3.42,
        bonus: 0.08,
        effective: 3.5,
        cap_reached: true,
      })
    })

    it('refuses another player, a poor city and unknown tracks or tiers', async () => {
      const {
        city, cell 
      } = setup(1)
      const other = world.addPlayer('Brume')
      await expect(startTerraformProject({
        player_id: other,
        city_id: city.id,
        track: 'soil',
        tier: 'small',
      })).rejects.toThrow(CityError.NOT_OWNER)
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'plasma',
        tier: 'small',
      })).rejects.toThrow(TerraformError.INVALID_TRACK)
      world.setStock(cell.id, { plasma: 100 })
      await expect(startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'small',
      })).rejects.toThrow(CityError.NOT_ENOUGH_RESOURCES)
    })

    it('lists the four tracks with base, bonus and the three tiers', async () => {
      const {
        city, cell 
      } = setup(4)
      world.setImprovement(cell.id, { mushroom: 0.2 })
      const view = await getCityTerraform({
        player_id,
        city_id: city.id,
      })
      expect(view.tracks.map(track => track.track)).toEqual([
        'soil',
        'aquifer',
        'deep_salvage',
        'mirrors',
      ])
      const soil = view.tracks[0]
      expect(soil).toMatchObject({
        resource: 'mushroom',
        base: 0.57,
        bonus: 0.2,
      })
      expect(soil.effective).toBeCloseTo(0.77)
      expect(soil.tiers.map(tier => [
        tier.tier,
        tier.unlocked,
      ])).toEqual([
        [
          'small',
          true,
        ],
        [
          'standard',
          true,
        ],
        [
          'large',
          false,
        ],
      ])
      expect(view.tracks[1].tiers[0].cost.water).toBe(7_500)
      expect(view.project).toBeNull()
    })

    it('cancels the project of a captured city, without refund, and tells the former owner', async () => {
      const {
        city, cell 
      } = setup(1)
      await startTerraformProject({
        player_id,
        city_id: city.id,
        track: 'soil',
        tier: 'small',
      })
      const plasma = world.stockOf(cell.id).plasma
      await onTerraformSettlementBattle({
        target: {
          kind: 'city',
          id: city.id,
        },
        defender_player_id: player_id,
        captured: true,
        defender_held: false,
        at: Date.now(),
      })
      expect(world.projects.size).toBe(0)
      expect(world.stockOf(cell.id).plasma).toBe(plasma)
      expect(world.lastTerraformReport(player_id)).toMatchObject({
        event: 'cancelled',
        reason: 'captured',
      })
    })
  })

  describe('outpost improvements by convoy', () => {
    const setup = ({
      station_level = 1,
      carriers = 3000,
      type = OutpostType.PERMANENT,
      plastic = 0.8,
    }: {
      station_level?: number
      carriers?: number
      type?: OutpostType
      plastic?: number
    } = {}) => {
      const city_cell = world.addCell({
        x: 10,
        y: 10,
      })
      const city = world.addCity({
        player_id,
        cell: city_cell,
        station_level,
      })
      world.setStock(city_cell.id, RICH)
      world.addTroops({
        player_id,
        cell_id: city_cell.id,
        code: TroopCode.LIGHT_TRANSPORTER,
        count: carriers,
      })
      const outpost_cell = world.addCell({
        x: 14,
        y: 10,
        plastic,
        mushroom: 1.2,
      })
      const outpost = world.addOutpost({
        player_id,
        cell: outpost_cell,
        type,
      })
      return {
        city,
        city_cell,
        outpost,
        outpost_cell,
      }
    }

    it('improves plastic and mushroom only; water and solar are refused', async () => {
      const {
        city, outpost 
      } = setup()
      for (const type of [
        'aquifer',
        'mirrors',
        'water',
      ]) {
        await expect(orderOutpostTerraform({
          player_id,
          outpost_id: outpost.id,
          type,
          tier: 'small',
          city_id: city.id,
        })).rejects.toThrow(TerraformError.INVALID_TYPE)
      }
    })

    it('refuses a temporary outpost, a low source station and a city without enough carriers', async () => {
      const temporary = setup({ type: OutpostType.TEMPORARY })
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: temporary.outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: temporary.city.id,
      })).rejects.toThrow(TerraformError.OUTPOST_TEMPORARY)

      world = new TerraformWorld()
      world.bind()
      player_id = world.addPlayer('Aube')
      const low = setup({ station_level: 3 })
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: low.outpost.id,
        type: 'deep_drill',
        tier: 'standard',
        city_id: low.city.id,
      })).rejects.toThrow(TerraformError.STATION_LEVEL)

      world = new TerraformWorld()
      world.bind()
      player_id = world.addPlayer('Aube')
      const few = setup({ carriers: 155 })
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: few.outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: few.city.id,
      })).rejects.toThrow(TerraformError.NOT_ENOUGH_CARRIERS)
      expect(world.movements.size).toBe(0)
    })

    it('sends the materials on carriers, starts the work on arrival and brings the carriers home empty', async () => {
      const {
        city, city_cell, outpost, outpost_cell 
      } = setup()
      const {
        work, movement_id 
      } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
      })
      const movement = world.movements.get(movement_id)
      expect(movement?.action).toBe(MovementAction.TERRAFORM)
      expect(movement?.resources).toEqual({
        plastic: 30_000,
        mushroom: 30_000,
        plasma: 15_000,
        water: 0,
      })
      // Load 1 560 000 = 156 carriers of 10 000.
      expect(world.troops.filter(troop => troop.movement_id === movement_id)).toEqual([
        expect.objectContaining({
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 156,
        }),
      ])
      expect(world.stationed(city_cell.id, TroopCode.LIGHT_TRANSPORTER)).toBe(3000 - 156)
      expect(world.stockOf(city_cell.id).plasma).toBe(RICH.plasma - 15_000)
      expect(work).toMatchObject({
        status: 'convoy',
        movement_id,
        duration_ms: DAY,
      })
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'mycelium_beds',
        tier: 'small',
        city_id: city.id,
      })).rejects.toThrow(TerraformError.BUSY)
      await expect(cancelOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })).rejects.toThrow(TerraformError.CONVOY_UNDER_WAY)

      const view = await getOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })
      expect(view.work).toMatchObject({
        status: 'convoy',
        arrive_at: world.movement_jobs[0].execute_at,
      })

      const arrived_at = Date.now()
      const { base_movement } = await finishTerraformConvoy({
        player_id,
        movement_id,
        arrived_at,
      })
      expect(base_movement.action).toBe(MovementAction.BASE)
      expect(base_movement.resources).toEqual({
        plastic: 0,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      const started = world.workOf(outpost.id)
      expect(started).toMatchObject({
        status: 'working',
        movement_id: null,
        started_at: arrived_at,
        finish_at: arrived_at + DAY,
      })
      expect(world.terraform_jobs.at(-1)).toEqual({
        kind: 'work-finish',
        work_id: work.id,
        execute_at: arrived_at + DAY,
      })

      await finishTerraformWork({
        work_id: work.id,
        at: arrived_at + DAY,
      })
      expect(world.improvementOf(outpost_cell.id).plastic).toBe(0.05)
      expect(world.cell(outpost_cell.id).resource_coefficient.plastic).toBeCloseTo(0.85)
      expect(world.workOf(outpost.id)).toBeNull()
      expect(world.lastTerraformReport(player_id)).toMatchObject({
        event: 'finished',
        project: 'deep_drill',
        location: { kind: 'outpost' },
        gain: 0.05,
      })
    })

    it('gates the tier by the source city station and keeps the costs, gains and 24 h of cities', async () => {
      const {
        city, outpost 
      } = setup({ station_level: 9 })
      const { work } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'mycelium_beds',
        tier: 'large',
        city_id: city.id,
      })
      expect(work.duration_ms).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.95))
      expect(world.movements.get(work.movement_id as string)?.resources).toEqual({
        plastic: 480_000,
        mushroom: 480_000,
        plasma: 240_000,
        water: 0,
      })
    })

    it('halves the work time with a Bâtisseurs engineer in the convoy', async () => {
      const {
        city, city_cell, outpost 
      } = setup()
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
        engineer: true,
      })).rejects.toThrow(TerraformError.NO_ENGINEER)
      world.addTroops({
        player_id,
        cell_id: city_cell.id,
        code: TroopCode.BUILDERS_ENGINEER,
        count: 2,
      })
      const {
        work, movement_id 
      } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
        engineer: true,
      })
      expect(work.duration_ms).toBe(scaleGameDurationMs(TERRAFORM_DURATION_MS * 0.5))
      expect(world.troops.filter(troop => troop.movement_id === movement_id).map(troop => [
        troop.code,
        troop.count,
      ])).toContainEqual([
        TroopCode.BUILDERS_ENGINEER,
        1,
      ])
    })

    it('brings the cargo home when the outpost was lost before the convoy arrived', async () => {
      const {
        city, outpost 
      } = setup()
      const { movement_id } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
      })
      const rival = world.addPlayer('Brume')
      world.outposts.set(outpost.id, OutpostEntity.create({
        ...outpost,
        player_id: rival,
      }))
      const { base_movement } = await finishTerraformConvoy({
        player_id,
        movement_id,
        arrived_at: Date.now(),
      })
      expect(base_movement.resources.plasma).toBe(15_000)
      expect(world.workOf(outpost.id)).toBeNull()
      expect(world.lastTerraformReport(player_id)).toMatchObject({
        event: 'cancelled',
        reason: 'destination_lost',
      })
    })

    it('pauses the work after a battle the outpost did not win, resumes it, and cancels it on capture', async () => {
      const {
        city, outpost, outpost_cell 
      } = setup()
      const {
        work, movement_id 
      } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'mycelium_beds',
        tier: 'small',
        city_id: city.id,
      })
      const arrived_at = Date.now() - 1000
      await finishTerraformConvoy({
        player_id,
        movement_id,
        arrived_at,
      })
      const battle_at = arrived_at + 1000
      await onTerraformSettlementBattle({
        target: {
          kind: 'outpost',
          id: outpost.id,
        },
        defender_player_id: player_id,
        captured: false,
        defender_held: false,
        at: battle_at,
      })
      expect(world.workOf(outpost.id)).toMatchObject({
        status: 'paused',
        remaining_ms: DAY - 1000,
        finish_at: null,
      })
      // The job of the paused work does nothing.
      await finishTerraformWork({
        work_id: work.id,
        at: arrived_at + DAY,
      })
      expect(world.improvementOf(outpost_cell.id).mushroom).toBe(0)

      const resumed = await resumeOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })
      expect(resumed.status).toBe('working')
      expect((resumed.finish_at as number) - (resumed.started_at as number)).toBe(DAY - 1000)
      await expect(resumeOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })).rejects.toThrow(TerraformError.NOT_PAUSED)

      await onTerraformSettlementBattle({
        target: {
          kind: 'outpost',
          id: outpost.id,
        },
        defender_player_id: player_id,
        captured: true,
        defender_held: false,
        at: battle_at,
      })
      expect(world.workOf(outpost.id)).toBeNull()
      expect(world.lastTerraformReport(player_id)).toMatchObject({
        event: 'cancelled',
        reason: 'captured',
      })
    })

    it('raises both types to the cap independently and keeps the improvements with the cell', async () => {
      const {
        city, outpost, outpost_cell 
      } = setup({
        station_level: 8,
        plastic: 3.35,
        // Two large convoys of 2 496 carriers each (the first one's carriers are still on their way home).
        carriers: 6000,
      })
      for (const type of [
        'deep_drill',
        'mycelium_beds',
      ] as const) {
        const {
          work, movement_id 
        } = await orderOutpostTerraform({
          player_id,
          outpost_id: outpost.id,
          type,
          tier: 'large',
          city_id: city.id,
        })
        const arrived_at = Date.now()
        await finishTerraformConvoy({
          player_id,
          movement_id,
          arrived_at,
        })
        await finishTerraformWork({
          work_id: work.id,
          at: arrived_at + DAY,
        })
      }
      expect(world.improvementOf(outpost_cell.id)).toMatchObject({
        plastic: 0.15,
        mushroom: 0.2,
      })
      expect(world.cell(outpost_cell.id).resource_coefficient.plastic).toBe(3.5)
      await expect(orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
      })).rejects.toThrow(TerraformError.CAP_REACHED)

      // The outpost goes; a city later founded on the cell benefits from its improvements.
      world.outposts.delete(outpost.id)
      const next = world.addCity({
        player_id: world.addPlayer('Brume'),
        cell: world.cell(outpost_cell.id),
      })
      const view = await getCityTerraform({
        player_id: next.player_id,
        city_id: next.id,
      })
      expect(view.tracks.find(track => track.track === 'deep_salvage')).toMatchObject({
        bonus: 0.15,
        effective: 3.5,
      })
    })

    it('cancels a running work on demand, materials lost', async () => {
      const {
        city, outpost 
      } = setup()
      const { movement_id } = await orderOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
        type: 'deep_drill',
        tier: 'small',
        city_id: city.id,
      })
      await finishTerraformConvoy({
        player_id,
        movement_id,
        arrived_at: Date.now(),
      })
      await cancelOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })
      expect(world.workOf(outpost.id)).toBeNull()
    })

    it('lists the source cities with their carriers per tier', async () => {
      const {
        city, outpost 
      } = setup({ carriers: 200 })
      const view = await getOutpostTerraform({
        player_id,
        outpost_id: outpost.id,
      })
      expect(view.types.map(type => [
        type.type,
        type.resource,
      ])).toEqual([
        [
          'mycelium_beds',
          'mushroom',
        ],
        [
          'deep_drill',
          'plastic',
        ],
      ])
      const source = view.sources.find(candidate => candidate.city_id === city.id)
      expect(source?.station_level).toBe(1)
      expect(source?.tiers.small.carriers).toEqual([
        {
          code: TroopCode.LIGHT_TRANSPORTER,
          count: 156,
        },
      ])
      expect(source?.tiers.small.travel_ms).toBeGreaterThan(0)
      expect(source?.tiers.standard.carriers).toBeNull()
    })

    it('never lets a terraform convoy be created through the movement endpoint', async () => {
      const {
        city_cell, outpost_cell 
      } = setup()
      await expect(createTroopMovement({
        player_id,
        origin: city_cell.coordinates,
        destination: outpost_cell.coordinates,
        action: MovementAction.TERRAFORM,
        move_troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 10,
          },
        ],
      })).rejects.toThrow(TroopError.MOVEMENT_ACTION_NOT_IMPLEMENTED)
    })
  })

  describe('exploration data', () => {
    it('returns the effective coefficients and the improvement of an explored improved cell', async () => {
      const cell = world.addCell({
        x: 3,
        y: 4,
        plastic: 0.6,
        mushroom: 1.4,
        water: 1,
        solar: 0.9,
      })
      const plain = world.addCell({
        x: 4,
        y: 4,
      })
      world.setImprovement(cell.id, {
        plastic: 0.3,
        solar: 0.2,
      })
      vi.spyOn(WorldCellCache, 'get').mockResolvedValue({
        cells: [
          world.cells.get(cell.id),
          world.cells.get(plain.id),
        ],
      } as never)
      const repository = world.repository()
      const exploration = new WorldExplorationQuery()
      ;(exploration as unknown as { repository: unknown }).repository = {
        ...repository,
        exploration: {
          get: async () => ({
            cell_ids: [
              cell.id,
              plain.id,
            ],
          }),
        },
      }
      const { cells } = await exploration.run({ player_id })
      expect(cells).toEqual([
        [
          3,
          4,
          0.9,
          1.4,
          1.1,
          1,
          [
            0.3,
            0,
            0.2,
            0,
          ],
        ],
        [
          4,
          4,
          1,
          1,
          1,
          1,
        ],
      ])
    })
  })
})
