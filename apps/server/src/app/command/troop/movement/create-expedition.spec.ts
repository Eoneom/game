import { createTroopMovement } from '#app/command/troop/movement/create'
import { Factory } from '#adapter/factory'
import { AppService } from '#app/service'
import { JobQueue } from '#app/port/job-queue'
import { Repository } from '#app/port/repository/generic'
import { emptyExplorationRepositories } from '#app/test-support/exploration'
import { SiteError } from '#core/site/error'
import type { Site } from '#core/site/type'
import { TroopCode } from '#core/troop/constant/code'
import { MovementAction } from '#core/troop/constant/movement-action'
import { TroopEntity } from '#core/troop/entity'
import type { MovementEntity } from '#core/troop/movement/entity'
import { CellEntity } from '#core/world/cell/entity'
import { CellType } from '#core/world/value/cell-type'
import { id } from '#shared/identification'

describe('createTroopMovement expeditions (slice 049)', () => {
  const player_id = id()
  const origin = {
    x: 1,
    y: 2,
  }
  const destination = {
    x: 4,
    y: 5,
  }
  const cell = CellEntity.create({
    id: id(),
    coordinates: origin,
    type: CellType.RUINS,
    resource_coefficient: {
      plastic: 1,
      mushroom: 1,
      plasma: 0,
    },
    solar_coefficient: 1,
  })
  const site: Site = {
    id: id(),
    kind: 'public',
    type: 'bunker',
    cell_id: cell.id,
    coordinates: destination,
    tier: 1,
    visits_left: 3,
    owner_player_id: null,
    chain_id: null,
    chain_step: null,
    relic_code: null,
    world_event_id: null,
    spawned_at: 0,
    expires_at: null,
    depleted_at: null,
  }
  let repository: Repository
  let created: MovementEntity[]
  let system_controlled: boolean

  beforeEach(() => {
    created = []
    system_controlled = false
    vi.spyOn(AppService, 'getTacticalPropulsionLevel').mockResolvedValue(0)
    vi.spyOn(AppService, 'getLogisticsModifier').mockResolvedValue({
      transport_capacity: 1,
      non_combat_speed: 1,
    })
    vi.spyOn(AppService, 'getMovementCapacity').mockResolvedValue({
      used: 0,
      limit: 5,
    })
    const exploration = emptyExplorationRepositories()
    exploration.site.listOnCell = vi.fn().mockResolvedValue([ site ])
    repository = {
      ...exploration,
      player: { get: vi.fn(async () => ({ system_controlled })) },
      cell: { getCell: vi.fn().mockResolvedValue(cell) },
      city: { searchByCell: vi.fn().mockResolvedValue(null) },
      outpost: { searchByCell: vi.fn().mockResolvedValue(null) },
      troop: {
        listInCell: vi.fn().mockResolvedValue([
          TroopEntity.create({
            id: id(),
            code: TroopCode.EXPLORER,
            count: 5,
            player_id,
            cell_id: cell.id,
            movement_id: null,
          }),
        ]),
        create: vi.fn().mockResolvedValue(undefined),
        updateOne: vi.fn().mockResolvedValue(undefined),
      },
      movement: {
        create: vi.fn(async (movement: MovementEntity) => {
          created.push(movement)
        }),
      },
      exchange: { listReservedInCell: vi.fn().mockResolvedValue([]) },
    } as unknown as Repository
    vi.spyOn(Factory, 'getRepository').mockReturnValue(repository)
    vi.spyOn(Factory, 'getJobQueue').mockReturnValue({ scheduleTroopMovementFinish: vi.fn().mockResolvedValue('job') } as unknown as JobQueue)
    vi.spyOn(Factory, 'getEventBus').mockReturnValue({ emit: vi.fn() } as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const send = (action: MovementAction, site_stance?: 'bold' | 'careful' | 'leave') => createTroopMovement({
    player_id,
    origin,
    destination,
    action,
    move_troops: [
      {
        code: TroopCode.EXPLORER,
        count: 1,
      },
    ],
    site_stance,
  })

  it('stores the visible site and the stance on an explore movement', async () => {
    await send(MovementAction.EXPLORE, 'bold')
    expect(created[0]).toMatchObject({
      site_id: site.id,
      site_stance: 'bold',
      site_event_id: null,
    })
  })

  it('defaults the stance to careful', async () => {
    await send(MovementAction.EXPLORE)
    expect(created[0].site_stance).toBe('careful')
  })

  it('refuses a public site the player already searched', async () => {
    repository.site.hasVisited = vi.fn().mockResolvedValue(true)
    await expect(send(MovementAction.EXPLORE)).rejects.toThrow(SiteError.ALREADY_VISITED)
  })

  it('keeps a plain explore for system players', async () => {
    system_controlled = true
    await send(MovementAction.EXPLORE)
    expect(created[0].site_id).toBeNull()
  })

  it('refuses a temporary outpost on a public site', async () => {
    await expect(send(MovementAction.BASE)).rejects.toThrow(SiteError.CELL_HAS_SITE)
  })
})
