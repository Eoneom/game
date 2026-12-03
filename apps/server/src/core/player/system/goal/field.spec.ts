import assert from 'assert'
import {
  testAiCity,
  testAiOutpost,
  testAiState,
} from '#app/test-support/ai-state'
import { FactionCode } from '#core/faction/constant/code'
import {
  getSystemAiProfile,
  SystemAiProfileId,
} from '#core/player/system/ai-profile'
import {
  AMBUSH_CADENCE_REASON,
  ambushCell,
  interceptionStrategy,
  mayEvaluateInterception,
  spareTroops,
} from '#core/player/system/goal/field'
import { generateGoalPlans } from '#core/player/system/goal/generator'
import {
  recordTickInMemory,
  refreshMemoryBeforePlan,
} from '#core/player/system/goal/memory-update'
import { gameHoursMs } from '#core/player/system/goal/roster'
import {
  AiGoalCode,
  type AiGoalPlan,
  type AiIncomingAttack,
  type AiState,
} from '#core/player/system/goal/type'
import { EMPTY_SYSTEM_PLAYER_MEMORY } from '#core/player/system/memory'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { encodePath } from '#core/world/path/encoding'

const NOW = 1_000_000_000

const goal = (state: AiState, code: AiGoalCode): AiGoalPlan => {
  const found = generateGoalPlans(state).plans.find(entry => entry.code === code)
  assert.ok(found, `goal ${code}`)
  return found
}

const path = (from: number, to: number, y = 50) => Array.from({ length: Math.abs(to - from) + 1 }, (_, index) => ({
  x: from + Math.sign(to - from) * index,
  y,
}))

const attack = (overrides: Partial<AiIncomingAttack> = {}): AiIncomingAttack => ({
  id: 'attack',
  target_kind: 'outpost',
  target_id: 'outpost-1',
  coordinates: {
    x: 60,
    y: 50,
  },
  arrive_at: NOW + gameHoursMs(1),
  origin: {
    x: 80,
    y: 50,
  },
  attacker_player_id: 'enemy',
  attacker_name: 'Ennemi',
  troops: [
    {
      code: TroopCode.PRIME_UNIT,
      count: 2,
    },
  ],
  unit_count: null,
  is_horde: false,
  path: path(80, 60),
  ...overrides,
})

describe('AI field control (slice 068 §12.1)', () => {
  describe('helpers', () => {
    it('keeps at home what holds against the strongest threat × 1.2', () => {
      const combat = [
        {
          code: TroopCode.PRIME_UNIT,
          count: 100,
        },
      ]
      expect(spareTroops({
        combat,
        strongest_threat_value: 0,
      })).toEqual(combat)
      const spare = spareTroops({
        combat,
        strongest_threat_value: 1e12,
      })
      expect(spare).toEqual([])
    })

    it('intercepts only with the profile margin and a winning simulation', () => {
      const attackers = [
        {
          code: TroopCode.PRIME_UNIT,
          count: 10,
        },
      ]
      expect(interceptionStrategy({
        interceptor: [
          {
            code: TroopCode.PRIME_UNIT,
            count: 12,
          },
        ],
        attackers,
        margin: 1.3,
      })).toBeNull()
      expect(interceptionStrategy({
        interceptor: [
          {
            code: TroopCode.PRIME_UNIT,
            count: 60,
          },
        ],
        attackers,
        margin: 1.3,
      })).not.toBeNull()
    })

    it('evaluates one attack at most every 15 game minutes and never twice once sent', () => {
      const memory = {
        ...EMPTY_SYSTEM_PLAYER_MEMORY,
        intercept_attempts: [
          {
            movement_id: 'a',
            at: NOW - gameHoursMs(0.1),
            sent: false,
          },
          {
            movement_id: 'b',
            at: NOW - gameHoursMs(1),
            sent: true,
          },
          {
            movement_id: 'c',
            at: NOW - gameHoursMs(0.5),
            sent: false,
          },
        ],
      }
      expect(mayEvaluateInterception({
        memory,
        movement_id: 'a',
        now: NOW,
      })).toBe(false)
      expect(mayEvaluateInterception({
        memory,
        movement_id: 'b',
        now: NOW,
      })).toBe(false)
      expect(mayEvaluateInterception({
        memory,
        movement_id: 'c',
        now: NOW,
      })).toBe(true)
    })

    it('picks the first free cell 3 to 5 steps from the target, counting back from it', () => {
      const route = path(80, 60)
      expect(ambushCell({
        route,
        target: {
          x: 60,
          y: 50,
        },
        isFree: () => true,
      })).toEqual({
        x: 63,
        y: 50,
      })
      expect(ambushCell({
        route,
        target: {
          x: 60,
          y: 50,
        },
        isFree: cell => cell.x !== 63,
      })).toEqual({
        x: 64,
        y: 50,
      })
    })
  })

  describe('defensive interception', () => {
    const state = (overrides: Partial<AiState> = {}) => testAiState({
      now: NOW,
      cities: [ testAiCity({ garrison: { [TroopCode.PRIME_UNIT]: 80 } }) ],
      outposts: [
        testAiOutpost({
          id: 'outpost-1',
          cell: {
            ...testAiCity().cell,
            id: 'outpost-cell',
            x: 60,
            y: 50,
          },
        }),
      ],
      incoming: [ attack() ],
      ...overrides,
    })

    it('intercepts an attack on an outpost with the nearest idle combat troops when it wins with the margin', () => {
      const defend = goal(state(), AiGoalCode.DEFEND)

      const step = defend.steps.find(candidate => candidate.step.kind === 'intercept')
      assert.ok(step && step.step.kind === 'intercept')
      expect(step.step.target_movement_id).toBe('attack')
      expect(step.step.origin).toEqual({
        x: 50,
        y: 50,
      })
      expect(step.queue).toEqual({ kind: 'movement' })
      expect(defend.reason).toContain('intercepter')
    })

    it('does not intercept without the path (Détection below 2), a horde, or a fresh attempt', () => {
      expect(goal(state({ incoming: [ attack({ path: null }) ] }), AiGoalCode.DEFEND).steps.some(step => step.step.kind === 'intercept')).toBe(false)
      expect(goal(state({ incoming: [ attack({ is_horde: true }) ] }), AiGoalCode.DEFEND).steps.some(step => step.step.kind === 'intercept')).toBe(false)
      expect(goal(state({
        memory: {
          ...EMPTY_SYSTEM_PLAYER_MEMORY,
          intercept_attempts: [
            {
              movement_id: 'attack',
              at: NOW - 1_000,
              sent: false,
            },
          ],
        },
      }), AiGoalCode.DEFEND).steps.some(step => step.step.kind === 'intercept')).toBe(false)
    })

    it('keeps at most 2 interceptions open', () => {
      const memory = {
        ...EMPTY_SYSTEM_PLAYER_MEMORY,
        intercept_attempts: [
          {
            movement_id: 'x',
            at: NOW - 1_000,
            sent: true,
          },
          {
            movement_id: 'y',
            at: NOW - 1_000,
            sent: true,
          },
        ],
      }
      const defend = goal(state({
        memory,
        incoming: [
          attack(),
          attack({
            id: 'x',
            path: null,
          }),
          attack({
            id: 'y',
            path: null,
          }),
        ],
      }), AiGoalCode.DEFEND)
      expect(defend.steps.some(step => step.step.kind === 'intercept')).toBe(false)
    })
  })

  describe('redirects and posts', () => {
    it('recalls an own attack from the threatened city when it gets back in time and turns the battle', () => {
      const capital = testAiCity({ garrison: { [TroopCode.PRIME_UNIT]: 1 } })
      const defend = goal(testAiState({
        now: NOW,
        cities: [ capital ],
        movements: [
          {
            id: 'raid',
            action: MovementAction.ATTACK,
            origin: {
              x: 50,
              y: 50,
            },
            destination: {
              x: 30,
              y: 50,
            },
            troops: { [TroopCode.PRIME_UNIT]: 80 },
            resources: {
              plastic: 0,
              mushroom: 0,
              plasma: 0,
              water: 0,
            },
            is_return: false,
            started_at: NOW - 60_000,
            arrive_at: NOW + gameHoursMs(2),
            current: {
              x: 49,
              y: 50,
            },
            combat_strategy: null,
          },
        ],
        incoming: [
          attack({
            target_kind: 'city',
            target_id: capital.id,
            coordinates: {
              x: 50,
              y: 50,
            },
            path: null,
            arrive_at: NOW + gameHoursMs(3),
            troops: [
              {
                code: TroopCode.PRIME_UNIT,
                count: 10,
              },
            ],
          }),
        ],
      }), AiGoalCode.DEFEND)

      const step = defend.steps.find(candidate => candidate.step.kind === 'redirect')
      assert.ok(step && step.step.kind === 'redirect')
      expect(step.step).toEqual({
        kind: 'redirect',
        movement_id: 'raid',
        destination: {
          x: 50,
          y: 50,
        },
        action: 'base',
      })
      expect(step.queue).toEqual({ kind: 'instant' })
    })

    it('sends home an own attack that a newer spy report says now loses', () => {
      const defend = goal(testAiState({
        now: NOW,
        movements: [
          {
            id: 'raid',
            action: MovementAction.ATTACK,
            origin: {
              x: 50,
              y: 50,
            },
            destination: {
              x: 30,
              y: 50,
            },
            troops: { [TroopCode.PRIME_UNIT]: 2 },
            resources: {
              plastic: 0,
              mushroom: 0,
              plasma: 0,
              water: 0,
            },
            is_return: false,
            started_at: NOW - 60_000,
            arrive_at: NOW + gameHoursMs(1),
            current: {
              x: 45,
              y: 50,
            },
            combat_strategy: null,
          },
        ],
        settlements: [
          {
            kind: 'outpost',
            id: 'target',
            player_id: 'human',
            player_name: 'Humain',
            faction_code: FactionCode.THE_CONFEDERATION,
            is_human: true,
            coordinates: {
              x: 30,
              y: 50,
            },
            distance: 20,
            owner_score: 0,
            owner_created_at: null,
            intel: {
              recorded_at: NOW - 1_000,
              troops: [
                {
                  code: TroopCode.PRIME_UNIT,
                  count: 50,
                },
              ],
              defenses: null,
              resources: null,
              shelter_hidden: null,
            },
          },
        ],
      }), AiGoalCode.DEFEND)

      expect(defend.status).toBe('active')
      expect(defend.steps.map(step => step.step)).toContainEqual({
        kind: 'redirect',
        movement_id: 'raid',
        destination: {
          x: 50,
          y: 50,
        },
        action: 'base',
      })
    })

    it('brings leftover hold posts home and leaves ambush posts to expire', () => {
      const defend = goal(testAiState({
        now: NOW,
        posts: [
          {
            id: 'hold',
            stance: 'hold',
            coordinates: {
              x: 55,
              y: 50,
            },
            troops: { [TroopCode.PRIME_UNIT]: 3 },
          },
          {
            id: 'ambush',
            stance: 'ambush',
            coordinates: {
              x: 56,
              y: 50,
            },
            troops: { [TroopCode.PRIME_UNIT]: 3 },
          },
        ],
      }), AiGoalCode.DEFEND)

      expect(defend.steps.map(step => step.step)).toEqual([
        {
          kind: 'post_return',
          post_id: 'hold',
        },
      ])
    })
  })

  describe('ambush goal', () => {
    const ambushState = (overrides: Partial<AiState> = {}) => testAiState({
      now: NOW,
      profile: getSystemAiProfile(SystemAiProfileId.ASH_LITURGY_AGGRESSIVE),
      cities: [ testAiCity({ garrison: { [TroopCode.PRIME_UNIT]: 200 } }) ],
      memory: {
        ...EMPTY_SYSTEM_PLAYER_MEMORY,
        attackers: [
          {
            player_id: 'enemy',
            name: 'Ennemi',
            attacks: 1,
            last_at: NOW - 1_000,
            captured: false,
          },
        ],
        approach_routes: [
          {
            attacker_player_id: 'enemy',
            path: encodePath(path(70, 50)),
            target: {
              x: 50,
              y: 50,
            },
            at: NOW - 1_000,
          },
        ],
      },
      ...overrides,
    })

    it('lays one ambush on the attacker\'s route with a share of the nearest city and hold_the_line', () => {
      const state = ambushState()
      const plans = generateGoalPlans(state).plans
      const army = plans.find(entry => entry.code === AiGoalCode.ARMY)
      const ambush = plans.find(entry => entry.code === AiGoalCode.AMBUSH)
      assert.ok(ambush)
      expect(army?.status).toBe('done')
      expect(ambush.priority).toBe(70)
      const step = ambush.steps[0]
      assert.ok(step && step.step.kind === 'ambush')
      expect(step.step.destination).toEqual({
        x: 53,
        y: 50,
      })
      expect(step.step.strategy).toBe('hold_the_line')
      expect(step.step.troops[0].count).toBeLessThanOrEqual(Math.floor(200 * 0.35))
    })

    it('waits an hour between two evaluations and keeps one ambush post', () => {
      expect(goal(ambushState({
        memory: {
          ...ambushState().memory,
          last_ambush_check_at: NOW - 1_000,
        },
      }), AiGoalCode.AMBUSH).reason).toBe(AMBUSH_CADENCE_REASON)
      expect(goal(ambushState({
        posts: [
          {
            id: 'p',
            stance: 'ambush',
            coordinates: {
              x: 53,
              y: 50,
            },
            troops: {},
          },
        ],
      }), AiGoalCode.AMBUSH).status).toBe('done')
    })
  })

  describe('memory', () => {
    it('keeps the latest approach route of each attacker and drops attempts on attacks gone', () => {
      const state = testAiState({
        now: NOW,
        memory: {
          ...EMPTY_SYSTEM_PLAYER_MEMORY,
          intercept_attempts: [
            {
              movement_id: 'gone',
              at: NOW - 1_000,
              sent: true,
            },
          ],
        },
        incoming: [ attack() ],
      })
      const memory = refreshMemoryBeforePlan({
        state,
        blocking: new Set(),
        city_site: null,
      })
      expect(memory.approach_routes).toEqual([
        {
          attacker_player_id: 'enemy',
          path: encodePath(path(80, 60)),
          target: {
            x: 60,
            y: 50,
          },
          at: NOW,
        },
      ])
      expect(memory.intercept_attempts).toEqual([])
    })

    it('records interception attempts and the ambush evaluation time', () => {
      const memory = recordTickInMemory({
        memory: EMPTY_SYSTEM_PLAYER_MEMORY,
        goals: [
          {
            code: AiGoalCode.AMBUSH,
            priority: 40,
            status: 'done',
            reason: 'aucun itinéraire d\'attaque connu',
            chain: [],
            steps: [],
          },
        ],
        outcomes: [
          {
            step: {
              goal: AiGoalCode.DEFEND,
              label: 'interception',
              queue: { kind: 'movement' },
              step: {
                kind: 'intercept',
                origin: {
                  x: 50,
                  y: 50,
                },
                target_movement_id: 'attack',
                troops: [],
                strategy: 'balanced' as never,
              },
            },
            result: 'skipped',
            reason: 'intercept:too-slow',
          },
        ],
        skipped: [],
        now: NOW,
      })
      expect(memory.intercept_attempts).toEqual([
        {
          movement_id: 'attack',
          at: NOW,
          sent: false,
        },
      ])
      expect(memory.last_ambush_check_at).toBe(NOW)
    })
  })
})
