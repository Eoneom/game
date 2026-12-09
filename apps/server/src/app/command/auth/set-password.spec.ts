import { setPlayerPassword } from './set-password'
import { Factory } from '#app/factory'
import { Repository } from '#app/port/repository/generic'
import { AuthError } from '#core/auth/error'
import { FactionCode } from '#core/faction/constant/code'
import { PlayerEntity } from '#core/player/entity'
import { PlayerError } from '#core/player/error'
import { verifyPassword } from '#shared/password'

describe('setPlayerPassword (slice 062)', () => {
  const human = PlayerEntity.create({
    id: 'player-1',
    name: 'Joueur',
    faction_code: FactionCode.THE_CONFEDERATION,
    system_controlled: false
  })
  let setPasswordHash: ReturnType<typeof vi.fn>
  let deleteByPlayer: ReturnType<typeof vi.fn>
  let getByName: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setPasswordHash = vi.fn().mockResolvedValue(undefined)
    deleteByPlayer = vi.fn().mockResolvedValue(2)
    getByName = vi.fn().mockResolvedValue(human)
    vi.spyOn(Factory, 'getRepository').mockReturnValue({
      player: {
        getByName,
        setPasswordHash
      },
      auth: { deleteByPlayer }
    } as unknown as Repository)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores a hash of the new password and ends every session of the player', async () => {
    const result = await setPlayerPassword({
      player_name: 'Joueur',
      password: 'new strong password'
    })

    expect(result).toEqual({ revoked_session_count: 2 })
    const {
      player_id, password_hash 
    } = setPasswordHash.mock.calls[0][0]
    expect(player_id).toBe('player-1')
    expect(await verifyPassword('new strong password', password_hash)).toBe(true)
    expect(deleteByPlayer).toHaveBeenCalledWith('player-1')
  })

  it('refuses system-controlled players', async () => {
    getByName.mockResolvedValue(PlayerEntity.create({
      id: 'ai',
      name: 'Alpha',
      faction_code: FactionCode.THE_TECHNOLOGICAL_SINGULARITY,
      system_controlled: true
    }))

    await expect(setPlayerPassword({
      player_name: 'Alpha',
      password: 'new strong password'
    })).rejects.toThrow(PlayerError.SYSTEM_CONTROLLED)
    expect(setPasswordHash).not.toHaveBeenCalled()
  })

  it('refuses a too short password before touching the database', async () => {
    await expect(setPlayerPassword({
      player_name: 'Joueur',
      password: 'short'
    })).rejects.toThrow(AuthError.PASSWORD_TOO_SHORT)
    expect(getByName).not.toHaveBeenCalled()
  })
})
