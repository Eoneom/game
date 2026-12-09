import assert from 'node:assert/strict'
import { Factory } from '#app/factory'
import {
  adminWorldEventView,
  listAdminWorldEvents,
  previewHorde,
} from '#app/query/world-event/admin'
import { sizeHordeFor } from '#app/query/world-event/horde-sizing'
import {
  getHordeDetail,
  getWorldEvent,
  listWorldEvents,
} from '#app/query/world-event/overview'
import { WorldEventWorld } from '#app/test-support/world-event-world'
import { DefenseCode } from '#core/defense/constant/code'
import { ExchangeResource } from '#core/exchange/value/resource'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import {
  cityPower,
  hordePower,
  troopPower,
} from '#core/world-event/horde'
import { WorldEventError } from '#core/world-event/error'
import type { WorldEventRecord } from '#core/world-event/type'
import { gameTimeScale } from '#shared/game-time-scale'

const AT = Date.UTC(2026, 10, 28, 12, 0)
const HOUR = 3_600_000 / gameTimeScale

type Troop = { id: string, player_id: string, code: TroopCode, count: number, movement_id: string | null }
type Extra = Record<string, Record<string, unknown>>

describe('world event queries (slices 053, 070)', () => {
  let world: WorldEventWorld
  let cell_troops: Record<string, Troop[]>
  let defenses: Record<string, { code: DefenseCode, count: number }[]>
  let empire: Record<string, Partial<Record<TroopCode, number>>>
  let stocks: Record<string, { plastic: number, mushroom: number, plasma: number, water: number } | null>
  let militia: Record<string, number>
  let battle_reports: { report_id: string, city_id: string | null, wave: number, held: boolean }[]
  let memberships: Record<string, string>
  let alliances: Record<string, { tag: string, name: string | null }>

  const extend = (extra: Extra) => {
    const repository = world.repository as unknown as Extra
    for (const [
      key,
      members,
    ] of Object.entries(extra)) {
      repository[key] = {
        ...(repository[key] ?? {}),
        ...members,
      }
    }
  }

  const addEvent = (event: Partial<WorldEventRecord> & Pick<WorldEventRecord, 'id' | 'code' | 'kind' | 'status'>): WorldEventRecord => {
    const record: WorldEventRecord = {
      source: 'scheduler',
      announce_at: AT - 48 * HOUR,
      starts_at: AT - HOUR,
      ends_at: AT + 23 * HOUR,
      finished_at: null,
      region: null,
      point: null,
      params: {},
      state: {},
      created_by_player_id: null,
      created_at: 0,
      ...event,
    }
    world.events.set(record.id, record)
    return record
  }

  beforeEach(() => {
    world = new WorldEventWorld().install()
    cell_troops = {}
    defenses = {}
    empire = {}
    stocks = {}
    militia = {}
    battle_reports = []
    memberships = {}
    alliances = {}
    extend({
      troop: {
        listAllInCell: async ({ cell_id }: { cell_id: string }) => cell_troops[cell_id] ?? [],
        sumCountsByCodeForPlayer: async ({ player_id }: { player_id: string }) => empire[player_id] ?? {},
      },
      defense: { listByCity: async ({ city_id }: { city_id: string }) => defenses[city_id] ?? [] },
      resource_stock: {
        getByCellId: async ({ cell_id }: { cell_id: string }) => {
          const stock = stocks[cell_id]
          if (stock === undefined) {
            throw new Error('resource-stock:not-found')
          }
          return stock
        },
      },
      building: { getLevel: async () => 0 },
      alliance: {
        findMembership: async (player_id: string) => memberships[player_id]
          ? {
            alliance_id: memberships[player_id],
            player_id,
          }
          : null,
        listMembers: async (alliance_id: string) => Object.entries(memberships)
          .filter(([
            , alliance,
          ]) => alliance === alliance_id)
          .map(([ player_id ]) => ({
            alliance_id,
            player_id,
          })),
        listTagsByPlayerIds: async (player_ids: string[]) => player_ids
          .filter(player_id => memberships[player_id])
          .map(player_id => ({
            player_id,
            alliance_id: memberships[player_id],
            tag: alliances[memberships[player_id]].tag,
          })),
        findById: async (alliance_id: string) => alliances[alliance_id]?.name ? { name: alliances[alliance_id].name } : null,
      },
    })
    const world_event = world.repository.world_event as unknown as Extra[string]
    world_event.listHordeBattleReports = async () => battle_reports
    vi.spyOn(Factory.getOccupationPort(), 'militiaFor').mockImplementation(async place => militia[place.id] ?? 0)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('horde sizing', () => {
    it('counts the owner garrison, allied reinforcements, defenses and militia, never the horde or moving troops', async () => {
      const owner = world.addPlayer({ name: 'Owner' })
      const ally = world.addPlayer({ name: 'Ally' })
      const horde = world.addPlayer({
        name: 'Horde',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      const city = world.addCity({
        player_id: owner.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      cell_troops[city.cell_id] = [
        {
          id: 't1',
          player_id: owner.id,
          code: TroopCode.LEGIONNAIRE,
          count: 10,
          movement_id: null,
        },
        {
          id: 't2',
          player_id: owner.id,
          code: TroopCode.LEGIONNAIRE,
          count: 50,
          movement_id: 'leaving',
        },
        {
          id: 't3',
          player_id: ally.id,
          code: TroopCode.SHOCK_TROOPER,
          count: 4,
          movement_id: null,
        },
        {
          id: 't4',
          player_id: horde.id,
          code: TroopCode.PENITENT_HORDE,
          count: 30,
          movement_id: null,
        },
        {
          id: 't5',
          player_id: ally.id,
          code: TroopCode.SHOCK_TROOPER,
          count: 0,
          movement_id: null,
        },
      ]
      defenses[city.id] = [
        {
          code: DefenseCode.TURRET,
          count: 2,
        },
        {
          code: DefenseCode.TURRET,
          count: 0,
        },
      ]
      militia[city.id] = 6
      stocks[city.cell_id] = {
        plastic: 30_000,
        mushroom: 20_000,
        plasma: 0,
        water: 0,
      }

      const sizing = await sizeHordeFor({
        city,
        wave: 2,
        difficulty: 1.5,
        city_count: 1,
        horde_player_id: horde.id,
      })

      const expected_city_power = cityPower({
        stationed: [ {
          code: TroopCode.LEGIONNAIRE,
          count: 10,
        } ],
        reinforcements: [ {
          code: TroopCode.SHOCK_TROOPER,
          count: 4,
        } ],
        defenses: [ {
          code: DefenseCode.TURRET,
          count: 2,
        } ],
        militia: 6,
        empire_troops: [],
        city_count: 1,
      })
      assert.equal(sizing.city_power, expected_city_power)
      assert.equal(sizing.horde_power, hordePower({
        city_power: expected_city_power,
        wave: 2,
        difficulty: 1.5,
      }))
      assert.deepEqual(sizing.defender_stacks, [
        {
          kind: 'troop',
          code: TroopCode.LEGIONNAIRE,
          count: 10,
        },
        {
          kind: 'troop',
          code: TroopCode.SHOCK_TROOPER,
          count: 4,
        },
        {
          kind: 'defense',
          code: DefenseCode.TURRET,
          count: 2,
        },
        {
          kind: 'militia',
          count: 6,
        },
      ])
      // 20 % of 50 000 lootable in carts of 10 000.
      assert.deepEqual(sizing.troops.find(stack => stack.code === TroopCode.BONE_CART), {
        code: TroopCode.BONE_CART,
        count: 1,
      })
    })

    it('uses the empire share when the city is emptied, and sends no cart without a stock', async () => {
      const owner = world.addPlayer({ name: 'Owner' })
      const city = world.addCity({
        player_id: owner.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      empire[owner.id] = {
        [TroopCode.LEGIONNAIRE]: 300,
        [TroopCode.LIGHT_TRANSPORTER]: 50,
      }

      const sizing = await sizeHordeFor({
        city,
        wave: 0,
        difficulty: 1,
        city_count: 3,
        horde_player_id: null,
      })

      assert.equal(sizing.city_power, Math.round(troopPower([ {
        code: TroopCode.LEGIONNAIRE,
        count: 300,
      } ]) / 3))
      assert.deepEqual(sizing.defender_stacks, [])
      assert.equal(sizing.troops.some(stack => stack.code === TroopCode.BONE_CART), false)
      assert.ok(sizing.troops.every(stack => stack.count >= 1))
    })
  })

  describe('player views', () => {
    it('lists current events by kind then start with the caravan quota of the viewer, and hides the convoy point until it starts', async () => {
      const viewer = world.addPlayer({ faction_code: FactionCode.THE_SYMBIOSIS })
      addEvent({
        id: 'caravan',
        code: 'merchant_caravan',
        kind: 'opportunity',
        status: 'active',
        starts_at: AT - 3 * HOUR,
        params: {
          resource: ExchangeResource.PLASMA,
          prices: { [FactionCode.THE_SYMBIOSIS]: 120 },
          total_lots: 10,
          player_cap: 3,
        },
        state: { sold_lots: 4 },
      })
      addEvent({
        id: 'convoy',
        code: 'crashed_convoy',
        kind: 'opportunity',
        status: 'announced',
        starts_at: AT + HOUR,
        point: {
          x: 5,
          y: 5,
        },
      })
      addEvent({
        id: 'horde',
        code: 'ash_night',
        kind: 'horde',
        status: 'active',
        starts_at: AT - HOUR,
        ends_at: AT - HOUR + 24 * HOUR,
      })
      addEvent({
        id: 'hidden',
        code: 'mist',
        kind: 'environment',
        status: 'scheduled',
      })
      addEvent({
        id: 'old-storm',
        code: 'radioactive_storm',
        kind: 'environment',
        status: 'finished',
        finished_at: AT - 50 * HOUR,
      })
      await world.repository.world_event.addToParticipant({
        world_event_id: 'caravan',
        player_id: viewer.id,
        delta: { lots_sold: 2 },
      })

      const list = await listWorldEvents({
        player_id: viewer.id,
        at: AT,
      })

      assert.deepEqual(list.current.map(event => event.id), [
        'horde',
        'caravan',
        'convoy',
      ])
      assert.deepEqual(list.recent.map(event => event.id), [ 'old-storm' ])
      const caravan = list.current.find(event => event.id === 'caravan')!
      assert.deepEqual(caravan.caravan, {
        resource: ExchangeResource.PLASMA,
        price: 120,
        remaining_lots: 6,
        total_lots: 10,
        player_remaining_lots: 1,
      })
      assert.equal(list.current.find(event => event.id === 'convoy')!.point, null)
      const horde = list.current.find(event => event.id === 'horde')!
      assert.equal(horde.horde?.wave_count, 4)
      assert.equal(horde.horde?.next_wave_at, AT - HOUR + 6 * HOUR)
      assert.ok(list.recent[0].effects?.production_multiplier !== undefined)
    })

    it('hides a scheduled or missing event', async () => {
      const viewer = world.addPlayer()
      addEvent({
        id: 'hidden',
        code: 'mist',
        kind: 'environment',
        status: 'scheduled',
      })
      addEvent({
        id: 'mist',
        code: 'mist',
        kind: 'environment',
        status: 'announced',
        starts_at: AT + HOUR,
      })

      for (const world_event_id of [
        'hidden',
        'missing',
      ]) {
        await assert.rejects(getWorldEvent({
          player_id: viewer.id,
          world_event_id,
          at: AT,
        }), (err: Error) => err.message === WorldEventError.NOT_FOUND)
      }
      const mist = await getWorldEvent({
        player_id: viewer.id,
        world_event_id: 'mist',
        at: AT,
      })
      assert.equal(mist.status, 'announced')
      assert.equal(mist.effects?.hides_incoming, true)
    })
  })

  describe('horde detail', () => {
    let me: string
    let mate: string
    let rival: string
    let my_city: { id: string }

    beforeEach(() => {
      me = world.addPlayer({ name: 'Me' }).id
      mate = world.addPlayer({ name: 'Mate' }).id
      rival = world.addPlayer({ name: 'Rival' }).id
      world.addPlayer({
        name: 'Horde',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      my_city = world.addCity({
        player_id: me,
        at: {
          x: 4,
          y: 4,
        },
        name: 'Mine',
      })
      world.addCity({
        player_id: mate,
        at: {
          x: 8,
          y: 4,
        },
        name: 'Mate city',
      })
      world.addCity({
        player_id: rival,
        at: {
          x: 20,
          y: 4,
        },
        name: 'Rival city',
      })
      memberships[me] = 'alliance-a'
      memberships[mate] = 'alliance-a'
      memberships[rival] = 'alliance-b'
      alliances['alliance-a'] = {
        tag: 'AAA',
        name: 'Alpha',
      }
      alliances['alliance-b'] = {
        tag: 'BBB',
        name: null,
      }
    })

    it('gives wave results, alliance cities to reinforce, ranks and the server ratio', async () => {
      addEvent({
        id: 'horde',
        code: 'ash_night',
        kind: 'horde',
        status: 'active',
        starts_at: AT - 7 * HOUR,
        ends_at: AT - 7 * HOUR + 24 * HOUR,
        params: { difficulty: 2 },
        state: {
          waves: [
            {
              wave: 0,
              cities: 3,
              horde_value_sent: 600,
              arrive_from: 0,
              arrive_to: 0,
            },
            {
              wave: 1,
              cities: 3,
              horde_value_sent: 400,
              arrive_from: 0,
              arrive_to: 0,
            },
          ],
          horde_value_sent: 1_000,
          horde_value_destroyed: 650,
        },
      })
      battle_reports = [ {
        report_id: 'report-1',
        city_id: my_city.id,
        wave: 1,
        held: true,
      } ]
      for (const [
        player_id,
        score,
      ] of [
          [
            rival,
            500,
          ],
          [
            me,
            300,
          ],
          [
            mate,
            250,
          ],
        ] as const) {
        await world.repository.world_event.addToParticipant({
          world_event_id: 'horde',
          player_id,
          delta: {
            score,
            waves_held: 1,
          },
        })
      }

      const detail = await getHordeDetail({
        player_id: me,
        world_event_id: 'horde',
      })

      assert.equal(detail.my_cities.length, 1)
      const [ mine ] = detail.my_cities
      assert.equal(mine.name, 'Mine')
      assert.deepEqual(mine.waves.map(wave => wave.result), [
        'held',
        'pending',
        null,
        null,
      ])
      assert.equal(mine.waves[0].report_id, 'report-1')
      // An empty city sizes on the minimum power: wave 3 (factor 0.9) × difficulty 2.
      assert.equal(mine.city_power, 0)
      assert.equal(mine.next_wave_power, Math.round(300 * 0.9 * 2))
      assert.deepEqual(detail.alliance_cities.map(city => [
        city.player_name,
        city.name,
      ]), [ [
        'Mate',
        'Mate city',
      ] ])
      assert.deepEqual(detail.me, {
        score: 300,
        rank: 2,
        waves_held: 1,
        waves_lost: 0,
      })
      assert.deepEqual(detail.top.map(row => [
        row.rank,
        row.player_name,
        row.alliance_tag,
      ]), [
        [
          1,
          'Rival',
          'BBB',
        ],
        [
          2,
          'Me',
          'AAA',
        ],
        [
          3,
          'Mate',
          'AAA',
        ],
      ])
      // Alliance scores add up its members; a missing name falls back to the tag.
      assert.deepEqual(detail.alliances, [
        {
          rank: 1,
          tag: 'AAA',
          name: 'Alpha',
          score: 550,
        },
        {
          rank: 2,
          tag: 'BBB',
          name: 'BBB',
          score: 500,
        },
      ])
      assert.deepEqual(detail.server, {
        destroyed_ratio: 0.65,
        tier: 2,
        horde_value_sent: 1_000,
        horde_value_destroyed: 650,
      })
    })

    it('shows no next wave once finished and an unranked viewer without an alliance', async () => {
      delete memberships[me]
      addEvent({
        id: 'horde',
        code: 'ash_night',
        kind: 'horde',
        status: 'finished',
        starts_at: AT - 30 * HOUR,
        ends_at: AT - 6 * HOUR,
        finished_at: AT - 6 * HOUR,
      })
      battle_reports = [ {
        report_id: 'report-4',
        city_id: my_city.id,
        wave: 4,
        held: false,
      } ]

      const detail = await getHordeDetail({
        player_id: me,
        world_event_id: 'horde',
      })

      assert.equal(detail.my_cities[0].next_wave_power, 0)
      assert.equal(detail.my_cities[0].waves[3].result, 'lost')
      assert.deepEqual(detail.alliance_cities, [])
      assert.deepEqual(detail.me, {
        score: 0,
        rank: null,
        waves_held: 0,
        waves_lost: 0,
      })
      assert.deepEqual(detail.server, {
        destroyed_ratio: 0,
        tier: 0,
        horde_value_sent: 0,
        horde_value_destroyed: 0,
      })
    })

    it('refuses scheduled, missing and non-horde events', async () => {
      addEvent({
        id: 'scheduled',
        code: 'ash_night',
        kind: 'horde',
        status: 'scheduled',
      })
      addEvent({
        id: 'storm',
        code: 'radioactive_storm',
        kind: 'environment',
        status: 'active',
      })

      for (const [
        world_event_id,
        error,
      ] of [
          [
            'scheduled',
            WorldEventError.NOT_FOUND,
          ],
          [
            'missing',
            WorldEventError.NOT_FOUND,
          ],
          [
            'storm',
            WorldEventError.WRONG_KIND,
          ],
        ]) {
        await assert.rejects(getHordeDetail({
          player_id: me,
          world_event_id,
        }), (err: Error) => err.message === error)
      }
    })
  })

  describe('admin views', () => {
    it('lists pending and recent events with counts, the next start per code and the horde ratio', async () => {
      addEvent({
        id: 'storm-late',
        code: 'radioactive_storm',
        kind: 'environment',
        status: 'scheduled',
        starts_at: AT + 40 * HOUR,
      })
      addEvent({
        id: 'storm-soon',
        code: 'radioactive_storm',
        kind: 'environment',
        status: 'announced',
        starts_at: AT + 10 * HOUR,
      })
      addEvent({
        id: 'horde',
        code: 'ash_night',
        kind: 'horde',
        status: 'finished',
        finished_at: AT - HOUR,
        state: {
          horde_value_sent: 200,
          horde_value_destroyed: 50,
        },
      })
      const world_event = world.repository.world_event as unknown as Extra[string]
      world_event.countParticipants = async () => ({ horde: 7 })
      world_event.countMovements = async () => ({ 'storm-soon': 2 })
      world.settings.scheduler_enabled = false
      world.settings.anchor_at = AT - 100

      const view = await listAdminWorldEvents()

      assert.deepEqual(view.events.map(event => [
        event.id,
        event.participant_count,
        event.pending_movement_count,
        event.destroyed_ratio,
      ]), [
        [
          'storm-soon',
          0,
          2,
          null,
        ],
        [
          'storm-late',
          0,
          0,
          null,
        ],
        [
          'horde',
          7,
          0,
          0.25,
        ],
      ])
      assert.equal(view.scheduler.enabled, false)
      assert.equal(view.scheduler.anchor_at, AT - 100)
      assert.equal(view.scheduler.next.radioactive_storm, AT + 10 * HOUR)
      assert.equal(view.scheduler.next.ash_night, null)

      const single = await adminWorldEventView(world.events.get('horde')!)
      assert.equal(single.participant_count, 7)
      assert.equal(single.pending_movement_count, 0)
    })

    it('lists the Trouées of a storm with their launcher, cost and refund (slice 076)', async () => {
      addEvent({
        id: 'storm-soon',
        code: 'radioactive_storm',
        kind: 'environment',
        status: 'active',
        starts_at: AT - HOUR,
      })
      const seeder = world.addPlayer({ name: 'Joueur Semeur' })
      world.clearings.push({
        id: 'clearing-1',
        world_event_id: 'storm-soon',
        player_id: seeder.id,
        launch_city_id: 'city-1',
        target_kind: 'city',
        target_id: 'city-1',
        center: {
          x: 4,
          y: 5,
        },
        radius: 2,
        starts_at: AT,
        ends_at: AT + HOUR,
        cost: {
          plastic: 300,
          mushroom: 300,
          plasma: 30,
        },
        end_notified_at: null,
        refunded_at: null,
        created_at: AT,
      })
      const view = await listAdminWorldEvents()
      assert.deepEqual(view.events.find(event => event.id === 'storm-soon')?.clearings, [
        {
          id: 'clearing-1',
          player_id: seeder.id,
          player_name: 'Joueur Semeur',
          target_kind: 'city',
          target_id: 'city-1',
          center: {
            x: 4,
            y: 5,
          },
          radius: 2,
          cost: {
            plastic: 300,
            mushroom: 300,
            plasma: 30,
          },
          starts_at: AT,
          ends_at: AT + HOUR,
          refunded_at: null,
        },
      ])
    })

    it('previews the wave 1 horde of every human city', async () => {
      const first = world.addPlayer({ name: 'First' })
      const second = world.addPlayer({ name: 'Second' })
      world.addPlayer({
        name: 'Horde',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      world.addCity({
        player_id: first.id,
        at: {
          x: 3,
          y: 3,
        },
        name: 'One',
      })
      world.addCity({
        player_id: first.id,
        at: {
          x: 6,
          y: 3,
        },
        name: null as unknown as string,
      })
      world.addCity({
        player_id: second.id,
        at: {
          x: 9,
          y: 3,
        },
        name: 'Three',
      })
      empire[first.id] = { [TroopCode.LEGIONNAIRE]: 400 }

      const preview = await previewHorde({ difficulty: 1 })

      assert.equal(preview.cities.length, 3)
      assert.deepEqual(preview.cities.map(city => [
        city.player_name,
        city.name,
      ]), [
        [
          'First',
          'One',
        ],
        [
          'First',
          '',
        ],
        [
          'Second',
          'Three',
        ],
      ])
      // The first player's empire splits across its two cities.
      const share = Math.round(troopPower([ {
        code: TroopCode.LEGIONNAIRE,
        count: 400,
      } ]) / 2)
      assert.equal(preview.cities[0].city_power, share)
      assert.equal(preview.cities[2].city_power, 0)
      assert.equal(preview.total_power, preview.cities.reduce((sum, city) => sum + city.horde_power, 0))
      assert.equal(preview.cities[2].horde_power, Math.round(300 * 0.5))
    })
  })
})
