import { Factory } from '#app/factory'
import {
  aimedSettlements,
  overlapProblem,
  planWorldEvents,
} from '#app/command/world-event/plan'
import { WorldEventWorld } from '#app/test-support/world-event-world'
import type { RelicWorldPort } from '#app/port/relic-world'
import { FactionCode } from '#core/faction/constant/code'
import { planNextStart } from '#core/world-event/calendar'
import type { WorldEventRecord } from '#core/world-event/type'

const AT = Date.UTC(2026, 11, 3, 9, 0)
const HOUR = 3_600_000
const DAY = 24 * HOUR

const pendingEvent = (code: string, starts_at = AT + HOUR, ends_at = AT + 10 * HOUR): WorldEventRecord => ({
  id: `pending-${code}-${starts_at}`,
  code,
  kind: code === 'merchant_caravan' ? 'opportunity' : 'environment',
  status: 'scheduled',
  announce_at: starts_at - HOUR,
  starts_at,
  ends_at,
  region: null,
  params: {},
  state: {},
}) as unknown as WorldEventRecord

describe('favourable weather (slice 076) — calendar and aim', () => {
  let world: WorldEventWorld

  beforeEach(() => {
    world = new WorldEventWorld().install()
    world.settings.anchor_at = AT - 30 * DAY
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
    vi.spyOn(Factory.getWorldEventService(), 'reloadModifiers').mockResolvedValue(undefined)
    vi.spyOn(Factory, 'getRelicWorldPort').mockReturnValue({ pickSurfacingCandidate: vi.fn(async () => null) } as unknown as RelicWorldPort)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('concurrency by polarity', () => {
    const candidate = (code: 'fertile_rain' | 'clear_sky' | 'tailwind' | 'radioactive_storm' | 'mist') => ({
      code,
      announce_at: AT + 2 * HOUR,
      starts_at: AT + 3 * HOUR,
      ends_at: AT + 8 * HOUR,
      region: null,
    })

    it('two favourable at most, two harmful at most, three environmental at most', () => {
      const two_favourable = [
        pendingEvent('fertile_rain'),
        pendingEvent('clear_sky'),
      ]
      expect(overlapProblem(candidate('tailwind'), two_favourable)).toBe('concurrency limit')
      expect(overlapProblem(candidate('radioactive_storm'), two_favourable)).toBeNull()
      const two_harmful = [
        pendingEvent('radioactive_storm'),
        pendingEvent('mist'),
      ]
      expect(overlapProblem(candidate('fertile_rain'), two_harmful)).toBeNull()
      expect(overlapProblem(candidate('mist'), [ pendingEvent('radioactive_storm'), pendingEvent('radioactive_storm', AT + 2 * HOUR) ])).toBe('concurrency limit')
      expect(overlapProblem(candidate('clear_sky'), [
        ...two_harmful,
        pendingEvent('fertile_rain'),
      ])).toBe('concurrency limit')
      // An Embellie that already ended does not count.
      expect(overlapProblem(candidate('tailwind'), [
        pendingEvent('fertile_rain', AT - 10 * HOUR, AT),
        pendingEvent('clear_sky'),
      ])).toBeNull()
    })
  })

  describe('aim', () => {
    it('a storm aims at every human settlement; an Embellie at active players only, those swept recently counting half', async () => {
      const active = world.addPlayer({ name: 'Joueur Actif' })
      const idle = world.addPlayer({ name: 'Joueur Absent' })
      world.addPlayer({
        name: 'Système',
        faction_code: FactionCode.THE_ASH_LITURGY,
        system_controlled: true,
      })
      const swept = world.addCity({
        player_id: active.id,
        at: {
          x: 10,
          y: 10,
        },
      })
      const dry = world.addCity({
        player_id: active.id,
        at: {
          x: 28,
          y: 28,
        },
      })
      world.addCity({
        player_id: idle.id,
        at: {
          x: 20,
          y: 5,
        },
      })
      world.active_player_ids = [ active.id ]
      expect(await aimedSettlements({
        code: 'radioactive_storm',
        at: AT,
      })).toHaveLength(3)
      expect(await aimedSettlements({
        code: 'fertile_rain',
        at: AT,
      })).toEqual([
        swept.coordinates,
        dry.coordinates,
      ])

      // A static rain over (10, 10) finished two days ago.
      world.events.set('rain', {
        ...pendingEvent('fertile_rain', AT - 3 * DAY, AT - 3 * DAY + 10 * HOUR),
        id: 'rain',
        status: 'finished',
        finished_at: AT - 3 * DAY + 10 * HOUR,
        region: {
          center: {
            x: 10,
            y: 10,
          },
          radius: 4,
        },
      } as WorldEventRecord)
      expect(await aimedSettlements({
        code: 'clear_sky',
        at: AT,
      })).toEqual([
        {
          ...swept.coordinates,
          weight: 0.5,
        },
        dry.coordinates,
      ])
      // Past 7 days it counts in full again.
      expect(await aimedSettlements({
        code: 'clear_sky',
        at: AT + 6 * DAY,
      })).toEqual([
        swept.coordinates,
        dry.coordinates,
      ])
    })
  })

  describe('scheduler', () => {
    // The other codes are already planned far ahead: the small test world leaves room for the Embellies alone.
    const humans = () => {
      for (const code of [
        'ash_night',
        'radioactive_storm',
        'mist',
        'merchant_caravan',
        'crashed_convoy',
        'relic_surfacing',
      ]) {
        const record = pendingEvent(code, AT + 100 * DAY, AT + 101 * DAY)
        world.events.set(record.id, record)
      }
      for (let index = 0; index < 6; index += 1) {
        const player = world.addPlayer({ name: `Joueur ${index}` })
        world.addCity({
          player_id: player.id,
          at: {
            x: 3 + index * 5,
            y: 3 + index * 4,
          },
        })
      }
    }

    const firstStart = (code: 'fertile_rain' | 'clear_sky' | 'tailwind', anchor_at: number) => planNextStart({
      code,
      previous_starts_at: null,
      anchor_at,
      now: AT,
      scale: 1,
    }).starts_at

    it('plans the Embellies from their own anchor, not from the old one', async () => {
      humans()
      world.settings.code_anchors = {
        fertile_rain: AT,
        clear_sky: AT,
        tailwind: AT,
      }
      const planned = await planWorldEvents({ at: AT })
      const rain = planned.find(event => event.code === 'fertile_rain')
      const sky = planned.find(event => event.code === 'clear_sky')
      const wind = planned.find(event => event.code === 'tailwind')
      // First after their anchor: 1, 2 and 3 days with the jitter and the quiet hours, pushed only by concurrency.
      expect(rain?.starts_at).toBeGreaterThanOrEqual(firstStart('fertile_rain', AT))
      expect(sky?.starts_at).toBeGreaterThanOrEqual(firstStart('clear_sky', AT))
      expect(wind?.starts_at).toBeGreaterThanOrEqual(firstStart('tailwind', AT))
      expect(wind?.starts_at).toBeGreaterThanOrEqual(AT + 1.5 * DAY)
      for (const event of [
        rain,
        sky,
        wind,
      ]) {
        expect(event?.kind).toBe('environment')
        expect(event?.region).not.toBeNull()
        expect(event?.params.drift?.speed).toBeGreaterThan(0)
      }
    })

    it('without its own anchor a new code would be due at once', async () => {
      humans()
      const planned = await planWorldEvents({ at: AT })
      const rain = planned.find(event => event.code === 'fertile_rain')
      expect(rain?.starts_at).toBe(firstStart('fertile_rain', AT - 30 * DAY))
      // Due at once: the lead, moved into the quiet hours at most.
      expect(rain?.starts_at).toBeLessThan(firstStart('tailwind', AT))
    })
  })
})
