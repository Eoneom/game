import { evaluatePlayerObjectives } from '#app/command/objective/evaluate'
import { claimObjective } from '#app/command/objective/claim'
import { skipObjective } from '#app/command/objective/skip'
import {
  CITY_ID,
  ObjectiveWorld,
  OTHER_PLAYER_ID,
  PLAYER_ID,
  SYSTEM_PLAYER_ID
} from '#app/test-support/objective-world'
import { BuildingCode } from '#core/building/constant/code'
import { AppEvent } from '#core/events'
import { getObjectiveOverview } from '#app/query/objective/overview'
import {
  GUIDE_SKIP_DELAY_MS,
  GUIDE_STEP_CODES
} from '#core/objective/constant/guide'
import { OutpostType } from '#core/outpost/constant/type'
import { ObjectiveError } from '#core/objective/error'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

/** Friday 27 Nov 2026, 11:00 in Paris. */
const AT = Date.UTC(2026, 10, 27, 10, 0)

const guideRows = (world: ObjectiveWorld) => world.rows({ kind: 'guide' }).map(row => `${row.code}:${row.status}`)

/** The line before the outpost loop was reordered (« Transporteurs » first) and « Faire travailler l'avant-poste » added. */
const LEGACY_GUIDE_ORDER = GUIDE_STEP_CODES.filter(code => code !== 'guide_outpost_work' && code !== 'guide_carriers')
  .flatMap(code => code === 'guide_outpost' ? [
    'guide_carriers',
    code,
  ] : [ code ])

/** Claimed rows for every step before `code` in `order`, as a player who went through the line one step at a time. */
const closeGuideBefore = (world: ObjectiveWorld, code: string, order: readonly string[] = GUIDE_STEP_CODES): void => {
  for (const earlier of order.slice(0, order.indexOf(code))) {
    world.insertObjective({
      kind: 'guide',
      code: earlier,
      status: 'claimed',
    })
  }
}

describe('evaluatePlayerObjectives (slice 052)', () => {
  let world: ObjectiveWorld

  beforeEach(() => {
    world = new ObjectiveWorld().install()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('ignores system players', async () => {
    await evaluatePlayerObjectives({
      player_id: SYSTEM_PLAYER_ID,
      at: AT,
    })
    expect(world.objectives).toEqual([])
    expect(world.events).toEqual([])
  })

  describe('guide', () => {
    it('starts at step 1 with a single active step', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(guideRows(world)).toEqual([ 'guide_recycling:active' ])
    })

    it('completes a step whose condition already holds and waits for the claim before opening the next', async () => {
      world.building_levels[BuildingCode.RECYCLING_PLANT] = 2
      world.building_levels[BuildingCode.MUSHROOM_FARM] = 2
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(guideRows(world)).toEqual([ 'guide_recycling:completed' ])
      expect(world.emitted(AppEvent.ObjectiveCompleted)).toContainEqual({
        player_id: PLAYER_ID,
        kind: 'guide',
        code: 'guide_recycling',
        tier: null,
      })

      const [ step ] = world.rows({ kind: 'guide' })
      await claimObjective({
        player_id: PLAYER_ID,
        objective_id: step.id,
        city_id: CITY_ID,
        at: AT + 1000,
      })
      // The next step was already true: it completes at once, one claim at a time.
      expect(guideRows(world)).toEqual([
        'guide_recycling:claimed',
        'guide_farm:completed',
      ])
      expect(world.stock.plastic).toBe(100 + 300)
      expect(world.stock.mushroom).toBe(100 + 200)
    })

    it('skips a skippable step only after 30 minutes active', async () => {
      closeGuideBefore(world, 'guide_trade')
      const step = world.insertObjective({
        kind: 'guide',
        code: 'guide_trade',
        status: 'active',
        assigned_at: AT,
      })
      await expect(skipObjective({
        player_id: PLAYER_ID,
        objective_id: step.id,
        at: AT + GUIDE_SKIP_DELAY_MS - 1,
      })).rejects.toThrow(ObjectiveError.NOT_SKIPPABLE)

      const result = await skipObjective({
        player_id: PLAYER_ID,
        objective_id: step.id,
        at: AT + GUIDE_SKIP_DELAY_MS,
      })
      expect(result.objective.status).toBe('skipped')
      expect(world.rows({
        kind: 'guide',
        status: 'active',
      }).map(row => row.code)).toEqual([ 'guide_alliance' ])
    })

    it('never lets a non-skippable step be skipped', async () => {
      const step = world.insertObjective({
        kind: 'guide',
        code: 'guide_lab',
        status: 'active',
        assigned_at: 0,
      })
      await expect(skipObjective({
        player_id: PLAYER_ID,
        objective_id: step.id,
        at: AT,
      })).rejects.toThrow(ObjectiveError.NOT_SKIPPABLE)
    })

    it('opens the exploration steps once slice 049 shipped', async () => {
      closeGuideBefore(world, 'guide_site')
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(guideRows(world).slice(-2)).toEqual([
        'guide_reconnaissance:claimed',
        'guide_site:active',
      ])
    })

    it('earns guide_complete once every step is closed', async () => {
      world.insertObjective({
        kind: 'guide',
        code: 'guide_garrison',
        status: 'claimed',
      })
      const last = world.insertObjective({
        kind: 'guide',
        code: 'guide_victory',
        status: 'completed',
        reward: { plastic: 4000 },
      })
      // Every earlier step closed.
      for (const code of [
        'guide_recycling',
        'guide_farm',
        'guide_energy',
        'guide_storage',
        'guide_lab',
        'guide_architecture',
        'guide_architecture_2',
        'guide_cloning',
        'guide_scouts',
        'guide_explore',
        'guide_site',
        'guide_journal',
        'guide_outpost',
        'guide_outpost_work',
        'guide_carriers',
        'guide_transport',
        'guide_command_center',
        'guide_guild',
        'guide_wall',
        'guide_water',
        'guide_trading_post',
        'guide_trade',
        'guide_alliance',
      ]) {
        world.insertObjective({
          kind: 'guide',
          code,
          status: 'claimed',
        })
      }
      await claimObjective({
        player_id: PLAYER_ID,
        objective_id: last.id,
        city_id: CITY_ID,
        at: AT,
      })
      expect(world.achievements.map(row => `${row.code}:${row.tier}`)).toContain('guide_complete:gold')
    })
  })

  describe('guide: the outpost loop (« Un avant-poste » → « Faire travailler l\'avant-poste » → « Transporteurs » → « Ravitailler la ville »)', () => {
    const claim = async (code: string, at = AT + 1000) => {
      const row = world.rows({ kind: 'guide' }).find(candidate => candidate.code === code)
      if (!row) {
        throw new Error(`no row ${code}`)
      }
      await claimObjective({
        player_id: PLAYER_ID,
        objective_id: row.id,
        city_id: CITY_ID,
        at,
      })
    }
    const evaluate = (at = AT) => evaluatePlayerObjectives({
      player_id: PLAYER_ID,
      at,
    })
    const current = async () => (await getObjectiveOverview({
      player_id: PLAYER_ID,
      at: AT + 5000,
    })).guide.current?.code ?? null

    it('follows the journal with the outpost, then the gatherers, then the carriers', async () => {
      closeGuideBefore(world, 'guide_outpost')
      await evaluate()
      expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost:active' ])

      world.setCounter(PLAYER_ID, 'outposts_founded', 1)
      await evaluate()
      await claim('guide_outpost')
      expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost_work:active' ])

      // Carriers alone do not make the outpost work.
      world.troops[TroopCode.LIGHT_TRANSPORTER] = 2
      await evaluate()
      expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost_work:active' ])

      world.addOutpost({
        type: OutpostType.PERMANENT,
        troops: { [TroopCode.FARMER]: 1 },
      })
      await evaluate()
      await claim('guide_outpost_work')
      // Carriers already recruited: the next step completes at once.
      expect(guideRows(world).slice(-2)).toEqual([
        'guide_outpost_work:claimed',
        'guide_carriers:completed',
      ])
    })

    it('needs a permanent outpost with a cultivator or salvager stationed on it', async () => {
      closeGuideBefore(world, 'guide_outpost_work')
      world.addOutpost({
        type: OutpostType.TEMPORARY,
        troops: { [TroopCode.RECYCLER]: 3 },
      })
      world.addOutpost({
        type: OutpostType.PERMANENT,
        troops: {
          [TroopCode.EXPLORER]: 2,
          [TroopCode.LIGHT_TRANSPORTER]: 4,
          [TroopCode.FARMER]: 0,
        },
      })
      world.addOutpost({
        type: OutpostType.PERMANENT,
        troops: { [TroopCode.SCRAPPER]: 1 },
        player_id: OTHER_PLAYER_ID,
      })
      await evaluate()
      expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost_work:active' ])

      world.addOutpost({
        type: OutpostType.PERMANENT,
        troops: { [TroopCode.RECYCLER]: 1 },
      })
      await evaluate(AT + 1000)
      expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost_work:completed' ])
    })

    describe('players who started the line under the old order', () => {
      it('« Transporteurs » active: the outpost and its gatherers come first, the carriers row waits untouched', async () => {
        closeGuideBefore(world, 'guide_carriers', LEGACY_GUIDE_ORDER)
        const carriers = world.insertObjective({
          kind: 'guide',
          code: 'guide_carriers',
          status: 'active',
          reward: {
            plastic: 1500,
            mushroom: 1500 
          },
        })
        world.troops[TroopCode.LIGHT_TRANSPORTER] = 2
        await evaluate()
        expect(guideRows(world).slice(-2)).toEqual([
          'guide_carriers:active',
          'guide_outpost:active',
        ])
        expect(await current()).toBe('guide_outpost')

        world.setCounter(PLAYER_ID, 'outposts_founded', 1)
        world.addOutpost({
          type: OutpostType.PERMANENT,
          troops: { [TroopCode.FARMER]: 2 },
        })
        await evaluate()
        await claim('guide_outpost')
        await claim('guide_outpost_work')
        // The old row completes when the line reaches it; no second row.
        expect(world.rows({ kind: 'guide' }).filter(row => row.code === 'guide_carriers')).toEqual([
          expect.objectContaining({
            id: carriers.id,
            status: 'completed',
          }),
        ])
        await claim('guide_carriers')
        expect(guideRows(world).slice(-1)).toEqual([ 'guide_transport:active' ])
      })

      it('« Transporteurs » to claim: nothing opens before the claim, then the outpost', async () => {
        closeGuideBefore(world, 'guide_carriers', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_carriers',
          status: 'completed',
          reward: {
            plastic: 1500,
            mushroom: 1500 
          },
        })
        await evaluate()
        expect(guideRows(world).slice(-1)).toEqual([ 'guide_carriers:completed' ])
        expect(await current()).toBe('guide_carriers')

        await claim('guide_carriers')
        expect(world.stock.plastic).toBe(100 + 1500)
        expect(guideRows(world).slice(-2)).toEqual([
          'guide_carriers:claimed',
          'guide_outpost:active',
        ])
      })

      it('« Un avant-poste » active after the carriers: it stays current, then the gatherers, then the transport', async () => {
        closeGuideBefore(world, 'guide_outpost', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_outpost',
          status: 'active',
        })
        world.setCounter(PLAYER_ID, 'outposts_founded', 1)
        await evaluate()
        await claim('guide_outpost')
        expect(guideRows(world).slice(-1)).toEqual([ 'guide_outpost_work:active' ])
        world.addOutpost({
          type: OutpostType.PERMANENT,
          troops: { [TroopCode.FARMER]: 1 },
        })
        await evaluate()
        await claim('guide_outpost_work')
        // « Transporteurs » was claimed under the old order: never shown again.
        expect(guideRows(world).filter(row => row.startsWith('guide_carriers'))).toEqual([ 'guide_carriers:claimed' ])
        expect(guideRows(world).slice(-1)).toEqual([ 'guide_transport:active' ])
      })

      it('« Ravitailler la ville » active: the gatherers step comes first, the transport row waits', async () => {
        closeGuideBefore(world, 'guide_transport', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_transport',
          status: 'active',
        })
        world.setCounter(PLAYER_ID, 'transports_delivered', 1)
        await evaluate()
        expect(guideRows(world).slice(-2)).toEqual([
          'guide_transport:active',
          'guide_outpost_work:active',
        ])
        expect(await current()).toBe('guide_outpost_work')
      })

      it('past the loop with a worked outpost: the new step is ready to claim and the current step waits', async () => {
        closeGuideBefore(world, 'guide_wall', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_wall',
          status: 'active',
        })
        world.addOutpost({
          type: OutpostType.PERMANENT,
          troops: { [TroopCode.FARMER]: 1 },
        })
        await evaluate()
        expect(guideRows(world).slice(-2)).toEqual([
          'guide_wall:active',
          'guide_outpost_work:completed',
        ])
        expect(world.emitted(AppEvent.ObjectiveCompleted)).toContainEqual({
          player_id: PLAYER_ID,
          kind: 'guide',
          code: 'guide_outpost_work',
          tier: null,
        })
        expect(await current()).toBe('guide_outpost_work')

        await claim('guide_outpost_work')
        expect(world.stock.plastic).toBe(100 + 1500)
        expect(await current()).toBe('guide_wall')
      })

      it('past the loop without a worked outpost: the new step is skipped, the current step stays', async () => {
        closeGuideBefore(world, 'guide_wall', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_wall',
          status: 'active',
        })
        await evaluate()
        expect(guideRows(world).slice(-2)).toEqual([
          'guide_wall:active',
          'guide_outpost_work:skipped',
        ])
        expect(world.emitted(AppEvent.ObjectiveCompleted)).toEqual([])
        expect(await current()).toBe('guide_wall')
      })

      it('a finished line stays finished', async () => {
        closeGuideBefore(world, 'guide_victory', LEGACY_GUIDE_ORDER)
        world.insertObjective({
          kind: 'guide',
          code: 'guide_victory',
          status: 'claimed',
        })
        await evaluate()
        const overview = await getObjectiveOverview({
          player_id: PLAYER_ID,
          at: AT + 5000,
        })
        expect(overview.guide).toEqual(expect.objectContaining({
          current: null,
          finished: true,
          done: GUIDE_STEP_CODES.length,
        }))
      })
    })
  })

  describe('achievements', () => {
    it('earns several tiers at once, never twice', async () => {
      world.setCounter(PLAYER_ID, 'research_finished', 80)
      world.battle_record = {
        ...world.battle_record,
        attacks_won: 12,
      }
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(world.achievements.map(row => `${row.code}:${row.tier}`).sort()).toEqual([
        'conqueror:bronze',
        'scholar:bronze',
        'scholar:silver',
      ])
      expect(world.emitted(AppEvent.ObjectiveCompleted).filter(event => event.kind === 'achievement')).toHaveLength(3)

      world.events = []
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT + 1000,
      })
      expect(world.achievements).toHaveLength(3)
      expect(world.events).toEqual([])
    })
  })

  describe('evaluation', () => {
    it('is idempotent: a second pass changes nothing and emits nothing', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      const snapshot = JSON.stringify(world.objectives)
      world.events = []
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT + 1000,
      })
      expect(JSON.stringify(world.objectives)).toBe(snapshot)
      expect(world.events).toEqual([])
    })

    it('emits one objective:updated per pass with changes, after the commit, with the claimable count', async () => {
      world.building_levels[BuildingCode.RECYCLING_PLANT] = 3
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(world.emitted(AppEvent.ObjectiveUpdated)).toEqual([
        {
          player_id: PLAYER_ID,
          claimable_count: 1,
        },
      ])
    })

    it('serialises concurrent passes of one player on the evaluation lock', async () => {
      const order: string[] = []
      const repository = world.repository()
      const list = vi.mocked(repository.player_objective.listByPlayer).getMockImplementation()!
      vi.mocked(repository.player_objective.listByPlayer).mockImplementation(async (args) => {
        order.push('read')
        await new Promise(resolve => setTimeout(resolve, 5))
        return list(args)
      })
      vi.mocked(repository.player_achievement.insertMany).mockImplementation(async () => {
        order.push('write')
        return []
      })
      const { Factory } = await import('#adapter/factory')
      vi.mocked(Factory.getRepository).mockReturnValue(repository)

      await Promise.all([
        evaluatePlayerObjectives({
          player_id: PLAYER_ID,
          at: AT,
        }),
        evaluatePlayerObjectives({
          player_id: PLAYER_ID,
          at: AT,
        }),
      ])
      // The second pass reads only after the first one wrote.
      const first_write = order.indexOf('write')
      expect(order.slice(0, first_write).every(step => step === 'read')).toBe(true)
      expect(order.lastIndexOf('write')).toBe(order.length - 1)
      expect(order.indexOf('read', first_write)).toBeGreaterThan(first_write)
      expect(world.rows({ kind: 'guide' })).toHaveLength(1)
    })
  })

  describe('tasks', () => {
    it('draws 3 daily and 3 weekly tasks among the eligible ones, with fewer when few are eligible', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      // A new player can only build.
      expect(world.rows({ kind: 'daily' }).map(row => row.code)).toEqual([ 'task_build' ])
      expect(world.rows({ kind: 'weekly' }).map(row => row.code)).toEqual([ 'task_build' ])
      expect(world.rows({ kind: 'daily' })[0]).toMatchObject({
        period_key: 'd:2026-11-27',
        target: 3,
        expires_at: Date.UTC(2026, 10, 28, 3, 0),
      })
      expect(world.rows({ kind: 'weekly' })[0]).toMatchObject({
        period_key: 'w:2026-W48',
        target: 15,
      })
    })

    it('draws deterministically among eligible tasks and reads battle codes through the battle record', async () => {
      world.building_levels[BuildingCode.RESEARCH_LAB] = 1
      world.building_levels[BuildingCode.CLONING_FACTORY] = 1
      world.building_levels[BuildingCode.TRADING_POST] = 1
      world.technology_levels[TechnologyCode.ESPIONAGE] = 1
      world.troops[TroopCode.LEGIONNAIRE] = 12
      world.troops[TroopCode.EXPLORER] = 1
      world.battle_record = {
        ...world.battle_record,
        attacks_won: 7,
      }
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      const first = world.rows({ kind: 'daily' }).map(row => row.code)
      expect(first).toHaveLength(3)

      const again = new ObjectiveWorld()
      Object.assign(again, {
        building_levels: world.building_levels,
        technology_levels: world.technology_levels,
        troops: world.troops,
        battle_record: world.battle_record,
      })
      again.install()
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      expect(again.rows({ kind: 'daily' }).map(row => row.code)).toEqual(first)
      const raid = again.rows().find(row => row.code === 'task_raid')
      if (raid) {
        expect(raid.baseline).toBe(7)
      }
    })

    it('counts the triggering delta in the baseline of a task drawn by that fact', async () => {
      world.setCounter(PLAYER_ID, 'buildings_finished', 10)
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
        deltas: [
          {
            counter: 'buildings_finished',
            delta: 1,
          },
        ],
      })
      expect(world.rows({ kind: 'daily' })[0].baseline).toBe(9)
    })

    it('completes a task when the counter moved by its target since the draw', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      world.setCounter(PLAYER_ID, 'buildings_finished', 3)
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT + 1000,
      })
      expect(world.rows({ kind: 'daily' })[0].status).toBe('completed')
      expect(world.rows({ kind: 'weekly' })[0].status).toBe('active')
    })

    it('expires the previous period at the reset (04:00 Paris) and draws again', async () => {
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      world.setCounter(PLAYER_ID, 'buildings_finished', 3)
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT + 1000,
      })
      // Saturday 04:00 Paris = 03:00 UTC.
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: Date.UTC(2026, 10, 28, 3, 0),
      })
      expect(world.rows({ kind: 'daily' }).map(row => `${row.period_key}:${row.status}`)).toEqual([
        'd:2026-11-27:expired',
        'd:2026-11-28:active',
      ])
      expect(world.rows({ kind: 'weekly' })).toHaveLength(1)
    })

    it('fixes the reward from 30 min (daily) and 4 h (weekly) of production, with minimums', async () => {
      world.earnings_per_second = {
        plastic: 1,
        mushroom: 0.1,
        plasma: 0.05,
        water: 0,
      }
      await evaluatePlayerObjectives({
        player_id: PLAYER_ID,
        at: AT,
      })
      // One city: 3600 plastic, 360 mushroom, 180 plasma per hour.
      expect(world.rows({ kind: 'daily' })[0].reward).toEqual({
        plastic: 1800,
        mushroom: 500,
        plasma: 90,
      })
      expect(world.rows({ kind: 'weekly' })[0].reward).toEqual({
        plastic: 14400,
        mushroom: 2000,
        plasma: 720,
      })
    })
  })
})
