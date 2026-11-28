/** The kind of a site event choice and the default set in the send wizard (slice 049). Relative imports only. */
export const STANCES = [
  'bold',
  'careful',
  'leave',
] as const

export type Stance = typeof STANCES[number]

export const isStance = (value: unknown): value is Stance => typeof value === 'string' && (STANCES as readonly string[]).includes(value)
