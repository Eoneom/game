import { act } from '@testing-library/react'

/** Runs a mutation and swallows its rejection: the hooks report errors through the radio. */
export const settle = async (run: () => Promise<unknown>) => {
  await act(async () => {
    await run().catch(() => undefined)
  })
}

/** The texts a mocked radio function was called with, in order. */
export const textsOf = (fn: { mock: { calls: unknown[][] } }): unknown[] => fn.mock.calls.map(([ text ]) => text)
