import { Factory } from '#adapter/factory'
import { relocateSitesOnCell } from '#app/command/site/relocate'
import { maintainSites } from '#app/command/site/maintain'
import { ensureSites } from '#app/command/site/ensure'
import {
  ExpeditionWorld,
  fixedRandom,
} from '#app/test-support/expedition-world'
import type { JobQueue } from '#app/port/job-queue'
import {
  SITE_MAINTAIN_INTERVAL_MS,
  SITE_SPAWN_PER_RUN,
} from '#core/site/constant/rules'
import { EXPLORATION_CONTENT } from '#content/exploration/index'

describe('site maintenance (slice 049)', () => {
  let world: ExpeditionWorld
  let scheduleSiteMaintain: ReturnType<typeof vi.fn>

  beforeEach(() => {
    world = new ExpeditionWorld()
    world.install({ random: fixedRandom({ next: Array.from({ length: 400 }, (_, index) => (index * 0.137) % 1) }) })
    Factory.setExplorationContent(EXPLORATION_CONTENT)
    scheduleSiteMaintain = vi.fn().mockResolvedValue('job')
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleSiteMaintain } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('refills at most 5 sites per run, cleans stale ones and reschedules itself', async () => {
    const result = await maintainSites({ at: 1000 })
    expect(world.repository.site.deleteStalePublic).toHaveBeenCalledWith({ before: 1000 - 24 * 60 * 60 * 1000 })
    expect(result.spawned).toBe(SITE_SPAWN_PER_RUN)
    expect(world.sites.size).toBe(SITE_SPAWN_PER_RUN)
    for (const site of world.sites.values()) {
      expect(site).toMatchObject({
        kind: 'public',
        spawned_at: 1000,
        expires_at: 1000 + 5 * 24 * 60 * 60 * 1000,
      })
      expect(site.visits_left).toBe(EXPLORATION_CONTENT.site_types.get(site.type as never)?.visits)
    }
    expect(scheduleSiteMaintain).toHaveBeenCalledWith({ execute_at: 1000 + SITE_MAINTAIN_INTERVAL_MS })
  })

  it('fills the world up to the target at boot (as many as the cells allow)', async () => {
    const created = await ensureSites({ at: 1000 })
    expect(created).toBeGreaterThan(SITE_SPAWN_PER_RUN)
    expect(created).toBe(world.sites.size)
  })

  it('moves the sites of a newly settled cell away', async () => {
    const site = world.addSite({
      coordinates: {
        x: 12,
        y: 12,
      },
      kind: 'trace',
      type: 'trace',
      owner_player_id: 'owner',
      chain_id: 'mother_compass',
      chain_step: 2,
      tier: null,
      visits_left: null,
    })
    await relocateSitesOnCell({
      cell_id: site.cell_id,
      at: 1000,
    })
    expect(world.sites.get(site.id)?.coordinates).not.toEqual({
      x: 12,
      y: 12,
    })
  })
})
