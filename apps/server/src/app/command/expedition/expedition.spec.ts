import { Factory } from '#adapter/factory'
import {
  expireSiteEvent,
  resolveSiteEvent,
} from '#app/command/expedition/resolve'
import {
  finishTroopExploreMovement,
  SITE_ALREADY_VISITED_NOTE,
  SITE_GONE_NOTE,
} from '#app/command/troop/movement/finish/explore'
import {
  ExpeditionWorld,
  fixedRandom,
} from '#app/test-support/expedition-world'
import { fixtureExplorationContent } from '#app/test-support/exploration-content'
import { spyObjectiveRecorder } from '#app/test-support/objective-recorder'
import { ReportType } from '#core/communication/value/report-type'
import { AppEvent } from '#core/events'
import { SITE_EVENT_CHOICE_TIMEOUT_MS } from '#core/expedition/constant/rules'
import { ExpeditionError } from '#core/expedition/error'
import { TroopCode } from '#core/troop/constant/code'

const AT = 1_000_000

describe('expeditions (slice 049)', () => {
  let world: ExpeditionWorld
  let emit: ReturnType<typeof vi.fn>

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install()
    Factory.setExplorationContent(fixtureExplorationContent())
    emit = vi.fn()
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const arrive = (movement_id: string) => finishTroopExploreMovement({
    player_id: world.player_id,
    movement_id,
    arrived_at: AT,
  })

  const pendingEvent = () => [ ...world.site_events.values() ].find(record => record.status === 'pending')

  describe('arrival', () => {
    it('draws a pending event at a public site: visit consumed, troops wait, timeout job, no report', async () => {
      const recorder = spyObjectiveRecorder()
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 4 
          } 
        ],
        site_id: site.id,
      })

      const result = await arrive(movement.id)

      expect(result.base_movement).toBeNull()
      const event = pendingEvent()
      expect(event).toMatchObject({
        event_id: 'evt.bunker.01',
        movement_id: movement.id,
        default_choice_id: 'careful',
        expires_at: AT + SITE_EVENT_CHOICE_TIMEOUT_MS,
        profile: {
          roles: { scout: 4 },
          transport_capacity: 800,
        },
      })
      expect(world.sites.get(site.id)?.visits_left).toBe(3)
      expect(world.visits.has(`${site.id}:${world.player_id}`)).toBe(true)
      expect(world.movements.get(movement.id)?.site_event_id).toBe(event?.id)
      expect(world.returnTrips()).toHaveLength(0)
      expect(world.reports).toHaveLength(0)
      expect(world.scheduled).toContainEqual({
        queue: 'expedition.event-expire',
        args: {
          site_event_id: event?.id,
          execute_at: AT + SITE_EVENT_CHOICE_TIMEOUT_MS,
        },
      })
      expect(emit).toHaveBeenCalledWith(AppEvent.ExpeditionEventPending, expect.objectContaining({
        player_id: world.player_id,
        site_event_id: event?.id,
        site_name: 'Bunker effondré',
      }))
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: world.player_id,
        counter: 'sites_explored',
      })
    })

    it('depletes the site on its last visit', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        },
        visits_left: 1,
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      expect(world.sites.get(site.id)).toMatchObject({
        visits_left: 0,
        depleted_at: AT,
      })
      expect(emit).toHaveBeenCalledWith(AppEvent.WorldSitesUpdated, {})
    })

    it('skips events whose conditions do not hold', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      // `evt.bunker.02` needs one `before` fragment: never drawn for a fresh player, whatever the roll.
      world.install({ random: fixedRandom({ seed: 7 }) })
      await arrive(movement.id)
      expect(pendingEvent()?.event_id).toBe('evt.bunker.01')
    })

    it('turns a second expedition to an already searched site into a plain explore with a note', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      world.visits.add(`${site.id}:${world.player_id}`)
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      const result = await arrive(movement.id)
      expect(result.base_movement).not.toBeNull()
      expect(pendingEvent()).toBeUndefined()
      expect(world.sites.get(site.id)?.visits_left).toBe(4)
      expect(world.reports[0]).toMatchObject({
        report: { type: ReportType.EXPEDITION },
        metadata: {
          event: null,
          note: SITE_ALREADY_VISITED_NOTE,
        },
      })
    })

    it('plays no event when the site depleted meanwhile', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        },
        visits_left: 0,
        depleted_at: AT - 1,
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      expect(pendingEvent()).toBeUndefined()
      expect(world.reports[0].metadata?.note).toBe(SITE_GONE_NOTE)
      expect(world.returnTrips()).toHaveLength(1)
    })

    it('never plays site events for system players', async () => {
      world.system_controlled = true
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      expect(pendingEvent()).toBeUndefined()
      expect(world.sites.get(site.id)?.visits_left).toBe(4)
      expect(world.reports[0].report.type).toBe(ReportType.EXPLORATION)
    })
  })

  describe('trouvailles', () => {
    it('finds one on 12 % of plain explores: expedition report, loot carried home', async () => {
      world.install({ random: fixedRandom({ next: [ 0.05 ] }) })
      const movement = world.addExplore({
        destination: {
          x: 20,
          y: 20 
        },
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
      })
      const result = await arrive(movement.id)
      expect(world.reports[0]).toMatchObject({
        report: { type: ReportType.EXPEDITION },
        metadata: {
          choice: null,
          event: { id: 'evt.trouvaille.01' },
          resources_found: { water: 20 },
        },
      })
      expect(result.base_movement?.resources.water).toBe(20)
    })

    it('keeps the exploration report otherwise', async () => {
      world.install({ random: fixedRandom({ next: [ 0.5 ] }) })
      const movement = world.addExplore({
        destination: {
          x: 20,
          y: 20 
        },
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
      })
      await arrive(movement.id)
      expect(world.reports[0].report.type).toBe(ReportType.EXPLORATION)
    })
  })

  describe('resolution', () => {
    const waitAtBunker = async (troops = [
      {
        code: TroopCode.EXPLORER,
        count: 2 
      } 
    ], stance: 'bold' | 'careful' | 'leave' = 'careful') => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops,
        site_id: site.id,
        site_stance: stance,
      })
      await arrive(movement.id)
      return {
        site,
        movement,
        event: pendingEvent()!,
      }
    }

    it('applies the chosen outcome: fragment, loot within capacity, report, return trip', async () => {
      const recorder = spyObjectiveRecorder()
      const { event } = await waitAtBunker()
      const {
        site_event, report_id 
      } = await resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'careful',
        by: 'player',
        at: AT + 10,
      })
      expect(site_event).toMatchObject({
        status: 'resolved',
        choice_id: 'careful',
        choice_by: 'player',
        outcome: {
          outcome_id: 'crawl',
          report_id,
        },
      })
      expect(world.fragments.map(fragment => fragment.fragment_id)).toHaveLength(1)
      const [ trip ] = world.returnTrips()
      // 2 explorers carry 400: plastic first, then water (weight 2).
      expect(trip.resources).toEqual({
        plastic: 400,
        mushroom: 0,
        plasma: 0,
        water: 0,
      })
      const report = world.reports.find(entry => entry.report.id === report_id)
      expect(report?.metadata).toMatchObject({
        choice: {
          id: 'careful',
          by: 'player',
        },
        resources_found: {
          plastic: 500,
          water: 10,
        },
        resources_left_behind: {
          plastic: 100,
          water: 10,
        },
        return_movement_id: trip.id,
      })
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: world.player_id,
        counter: 'site_events_resolved',
      })
      expect(recorder.count).toHaveBeenCalledWith({
        player_id: world.player_id,
        counter: 'fragments_found',
        delta: 1,
      })
      expect(emit).toHaveBeenCalledWith(AppEvent.ExpeditionEventResolved, {
        player_id: world.player_id,
        site_event_id: event.id,
        report_id,
        by: 'player',
      })
    })

    it('refuses a choice whose requirements the troops did not meet', async () => {
      const { event } = await waitAtBunker()
      await expect(resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'bold',
        by: 'player',
        at: AT,
      })).rejects.toThrow(ExpeditionError.CHOICE_UNAVAILABLE)
      await expect(resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'nope',
        by: 'player',
        at: AT,
      })).rejects.toThrow(ExpeditionError.INVALID_CHOICE)
    })

    it('refuses another player and a second choice', async () => {
      const { event } = await waitAtBunker()
      await expect(resolveSiteEvent({
        site_event_id: event.id,
        player_id: 'someone-else',
        choice_id: 'careful',
        by: 'player',
        at: AT,
      })).rejects.toThrow(ExpeditionError.EVENT_NOT_OWNER)
      await resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'leave',
        by: 'player',
        at: AT,
      })
      await expect(resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'careful',
        by: 'player',
        at: AT,
      })).rejects.toThrow(ExpeditionError.EVENT_ALREADY_RESOLVED)
    })

    it('applies the stance at the timeout, falling back to careful when the stance is unavailable', async () => {
      const { event } = await waitAtBunker(undefined, 'bold')
      expect(event.default_choice_id).toBe('careful')
      await expireSiteEvent({
        site_event_id: event.id,
        at: AT + SITE_EVENT_CHOICE_TIMEOUT_MS,
      })
      expect(world.site_events.get(event.id)).toMatchObject({
        status: 'expired',
        choice_id: 'careful',
        choice_by: 'timeout',
      })
      // A second run of the job does nothing.
      await expireSiteEvent({
        site_event_id: event.id,
        at: AT + SITE_EVENT_CHOICE_TIMEOUT_MS,
      })
      expect(world.returnTrips()).toHaveLength(1)
    })

    it('applies the bold stance when the troops meet its requirement', async () => {
      const { event } = await waitAtBunker([
        {
          code: TroopCode.LEGIONNAIRE,
          count: 1 
        } 
      ], 'bold')
      expect(event.default_choice_id).toBe('bold')
    })

    it('deletes the movement when every unit died', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        },
        type: 'laboratory',
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      const event = pendingEvent()!
      await resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: 'bold',
        by: 'player',
        at: AT,
      })
      expect(world.movements.has(movement.id)).toBe(false)
      expect(world.returnTrips()).toHaveLength(0)
      expect(world.troopsOn(movement.id)).toHaveLength(0)
      const report = world.reports.at(-1)
      expect(report?.metadata?.skirmish?.winner).not.toBe('attacker')
      expect(report?.metadata?.return_movement_id).toBeNull()
      expect(report?.report.troops).toEqual([
        {
          code: TroopCode.EXPLORER,
          count: 1 
        } 
      ])
    })

    it('resolves a vanished event as « Le terrain a changé »', async () => {
      const { event } = await waitAtBunker()
      world.site_events.set(event.id, {
        ...event,
        event_id: 'evt.bunker.99',
      })
      await resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id: null,
        by: 'player',
        at: AT,
      })
      expect(world.reports.at(-1)?.metadata?.note).toBe('Le terrain a changé ; vos troupes rentrent.')
      expect(world.returnTrips()).toHaveLength(1)
    })
  })

  describe('story chains', () => {
    it('starts a chain at a laboratory and follows it to the next private site', async () => {
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        },
        type: 'laboratory',
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      await resolveSiteEvent({
        site_event_id: pendingEvent()!.id,
        player_id: world.player_id,
        choice_id: 'careful',
        by: 'player',
        at: AT,
      })

      expect(world.chains).toEqual([
        expect.objectContaining({
          chain_id: 'mother_compass',
          step: 1,
          status: 'in_progress',
        }),
      ])
      const trace = [ ...world.sites.values() ].find(candidate => candidate.kind === 'trace')
      expect(trace).toMatchObject({
        owner_player_id: world.player_id,
        chain_id: 'mother_compass',
        chain_step: 2,
      })
      const distance = Math.abs(trace!.coordinates.x - 15) + Math.abs(trace!.coordinates.y - 15)
      expect(distance).toBeGreaterThanOrEqual(5)
      expect(distance).toBeLessThanOrEqual(6)
      const [ first ] = world.fragments
      expect(first.rendered_text).toContain(`vers (${trace!.coordinates.x}, ${trace!.coordinates.y})`)
      expect(first.rendered_text).toContain(`à ${distance} cases`)
      expect(world.reports.at(-1)?.metadata?.revealed_site?.name).toBe('Dernier relais')

      // The trace site plays the step 2 event and reveals step 3.
      const next = world.addExplore({
        destination: trace!.coordinates,
        troops: [
          {
            code: TroopCode.EXPLORER,
            count: 1 
          } 
        ],
        site_id: trace!.id,
      })
      await arrive(next.id)
      const step_event = pendingEvent()!
      expect(step_event.event_id).toBe('evt.mother_compass.02')
      await resolveSiteEvent({
        site_event_id: step_event.id,
        player_id: world.player_id,
        choice_id: 'careful',
        by: 'player',
        at: AT,
      })
      expect(world.sites.has(trace!.id)).toBe(false)
      expect([ ...world.sites.values() ].filter(candidate => candidate.kind === 'trace')).toEqual([ expect.objectContaining({ chain_step: 3 }) ])
      expect(world.chains[0].step).toBe(2)
    })

    it('turns an already owned fragment into water', async () => {
      world.fragments.push(...[
        'frag.before.1',
        'frag.before.2',
      ].map(fragment_id => ({
        player_id: world.player_id,
        fragment_id,
        arc: 'before',
        title: fragment_id,
        rendered_text: '',
        site_event_id: null,
        acquired_at: 0,
        read_at: null,
      })))
      const site = world.addSite({
        coordinates: {
          x: 15,
          y: 15 
        } 
      })
      const movement = world.addExplore({
        destination: site.coordinates,
        troops: [
          {
            code: TroopCode.LIGHT_TRANSPORTER,
            count: 1 
          } 
        ],
        site_id: site.id,
      })
      await arrive(movement.id)
      const event = pendingEvent()!
      const choice_id = event.event_id === 'evt.bunker.01' ? 'careful' : 'careful'
      await resolveSiteEvent({
        site_event_id: event.id,
        player_id: world.player_id,
        choice_id,
        by: 'player',
        at: AT,
      })
      const metadata = world.reports.at(-1)?.metadata
      expect(metadata?.duplicate_fragments).toBe(1)
      expect(metadata?.fragments).toEqual([])
      expect(metadata?.resources_found.water).toBeGreaterThanOrEqual(25)
    })
  })
})
