import { createFileRoute } from '@tanstack/react-router'

type JournalSearch = { arc?: string, fragment?: string, tab?: 'relics', carnet?: true }

/**
 * The Journal (slice 049): `?arc=` selects an arc, `?fragment=` opens the reader, `?tab=relics` the relics (slice 050),
 * `?carnet=1` the opening page « Le carnet » (slice 059).
 */
export const Route = createFileRoute('/journal')({
  validateSearch: (search: Record<string, unknown>): JournalSearch => ({
    arc: typeof search.arc === 'string' && search.arc ? search.arc : undefined,
    fragment: typeof search.fragment === 'string' && search.fragment ? search.fragment : undefined,
    tab: search.tab === 'relics' ? 'relics' : undefined,
    carnet: search.carnet === true || search.carnet === 1 || search.carnet === '1' || search.carnet === 'true' ? true : undefined,
  }),
})
