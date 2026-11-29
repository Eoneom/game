import {
  dummyPasswordHash, hashPassword, verifyPassword
} from './password'

describe('password hashing (slice 062)', () => {
  it('stores algorithm, parameters, salt and hash in one string', async () => {
    const stored = await hashPassword('correct horse battery')
    const parts = stored.split('$')

    expect(parts.slice(0, 4)).toEqual([
      'scrypt',
      '16384',
      '8',
      '1' 
    ])
    expect(Buffer.from(parts[4], 'base64url')).toHaveLength(16)
    expect(Buffer.from(parts[5], 'base64url')).toHaveLength(64)
  })

  it('uses a random salt: the same password gives two different strings', async () => {
    expect(await hashPassword('same password')).not.toBe(await hashPassword('same password'))
  })

  it('verifies the right password only', async () => {
    const stored = await hashPassword('correct horse battery')

    expect(await verifyPassword('correct horse battery', stored)).toBe(true)
    expect(await verifyPassword('correct horse batterz', stored)).toBe(false)
    expect(await verifyPassword('', stored)).toBe(false)
  })

  it('never matches a malformed or foreign stored string', async () => {
    expect(await verifyPassword('x', '')).toBe(false)
    expect(await verifyPassword('x', 'bcrypt$2b$10$abc')).toBe(false)
    expect(await verifyPassword('x', 'scrypt$0$8$1$AAAA$AAAA')).toBe(false)
    expect(await verifyPassword('x', 'scrypt$16384$8$1$$')).toBe(false)
  })

  it('keeps one dummy hash that no password matches', async () => {
    const dummy = await dummyPasswordHash()

    expect(await dummyPasswordHash()).toBe(dummy)
    expect(await verifyPassword('password', dummy)).toBe(false)
  })
})
