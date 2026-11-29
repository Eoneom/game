import type { MockInstance } from 'vitest'
import { RequestError } from '@eoneom/api-client'
import { createBugReport } from './create'
import { Factory } from '#adapter/factory'
import { RateLimiterInMemory } from '#adapter/rate-limiter'
import { resetServerBuildIdCache } from '#adapter/build-id'
import { Repository } from '#app/port/repository/generic'
import { BugReportEntity } from '#core/bug-report/entity'
import { BugReportError } from '#core/bug-report/error'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'

const CITY_ID = '0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d'

describe('createBugReport', () => {
  const player = PlayerEntity.initPlayer({
    name: 'Alice',
    faction_code: FactionCode.THE_CONFEDERATION
  })
  const system = PlayerEntity.initPlayer({
    name: 'Horde',
    faction_code: FactionCode.THE_ASH_LITURGY,
    system_controlled: true
  })

  let clock: number
  let create: MockInstance
  let cityGet: MockInstance

  const report = (overrides: Partial<Parameters<typeof createBugReport>[0]> = {}) => createBugReport({
    player_id: player.id,
    description: 'Le bouton Améliorer ne fait rien',
    context: {
      page: `/city/${CITY_ID}/base/building?token=secret`,
      build_id: 'f16bca4c',
      client_errors: [
        {
          at: 1,
          kind: 'api',
          message: 'PUT /building/upgrade → building:not-enough-resources'
        }
      ],
    },
    ...overrides
  })

  beforeEach(() => {
    clock = 1_000_000_000
    create = vi.fn().mockResolvedValue(undefined)
    cityGet = vi.fn().mockResolvedValue({
      id: CITY_ID,
      player_id: player.id,
      name: 'Ville-Mère',
      cell_id: 'cell'
    })
    process.env.BUILD_ID = 'server-build'
    resetServerBuildIdCache()

    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: { get: vi.fn(async (player_id: string) => (player_id === system.id ? system : player)) },
      city: { get: cityGet },
      outpost: { getById: vi.fn() },
      cell: {
        getById: vi.fn().mockResolvedValue({
          coordinates: {
            x: 12,
            y: 34
          }
        })
      },
      bug_report: { create },
    } as unknown as Repository)
    vi.spyOn(Factory, 'getRateLimiter').mockReturnValue(new RateLimiterInMemory({ clock: () => clock }))
  })

  afterEach(() => {
    delete process.env.BUILD_ID
    resetServerBuildIdCache()
    vi.restoreAllMocks()
  })

  it('stores an open report with the client context and the server fields', async () => {
    const { id } = await report()

    expect(create).toHaveBeenCalledTimes(1)
    const stored = create.mock.calls[0][0] as BugReportEntity
    expect(stored).toMatchObject({
      id,
      player_id: player.id,
      description: 'Le bouton Améliorer ne fait rien',
      status: 'open',
      outcome: null,
    })
    expect(stored.context.page).toBe(`/city/${CITY_ID}/base/building`)
    expect(stored.context.build_id).toBe('f16bca4c')
    expect(stored.context.server).toEqual({
      location: {
        kind: 'city',
        id: CITY_ID,
        name: 'Ville-Mère',
        coordinates: {
          x: 12,
          y: 34
        }
      },
      server_version: 'server-build',
    })
  })

  it('does not attach a location the reporter does not own', async () => {
    cityGet.mockResolvedValue({
      id: CITY_ID,
      player_id: 'someone-else',
      name: 'Ailleurs',
      cell_id: 'cell'
    })
    await report()
    expect((create.mock.calls[0][0] as BugReportEntity).context.server?.location).toBeNull()
  })

  it('validates the description before using the rate limit', async () => {
    await expect(report({ description: 'court' })).rejects.toThrow(BugReportError.DESCRIPTION_TOO_SHORT)
    await expect(report({ description: 'x'.repeat(2001) })).rejects.toThrow(BugReportError.DESCRIPTION_TOO_LONG)
    for (let index = 0; index < 5; index++) {
      await report()
    }
    expect(create).toHaveBeenCalledTimes(5)
  })

  it('allows 5 reports per hour', async () => {
    for (let index = 0; index < 5; index++) {
      await report()
    }
    await expect(report()).rejects.toThrow(RequestError.RATE_LIMITED)
    clock += 60 * 60 * 1000
    await expect(report()).resolves.toBeDefined()
  })

  it('allows 20 reports per day', async () => {
    for (let index = 0; index < 20; index++) {
      if (index > 0 && index % 5 === 0) {
        clock += 60 * 60 * 1000
      }
      await report()
    }
    clock += 60 * 60 * 1000
    await expect(report()).rejects.toThrow(RequestError.RATE_LIMITED)
    clock += 24 * 60 * 60 * 1000
    await expect(report()).resolves.toBeDefined()
  })

  it('refuses system-controlled players', async () => {
    await expect(report({ player_id: system.id })).rejects.toThrow(BugReportError.SYSTEM_PLAYER)
  })
})
