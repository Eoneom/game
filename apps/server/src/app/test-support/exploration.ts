import { vi } from 'vitest'
import type { Repository } from '#app/port/repository/generic'

/**
 * Empty site, site event and Journal repositories (slice 049) for specs that do not test exploration: no site
 * anywhere, nothing visited, no fragment.
 */
export const emptyExplorationRepositories = (): Pick<Repository, 'site' | 'site_event' | 'journal'> => ({
  site: {
    create: vi.fn().mockResolvedValue(undefined),
    getById: vi.fn().mockResolvedValue(null),
    getForUpdate: vi.fn().mockResolvedValue(null),
    listAll: vi.fn().mockResolvedValue([]),
    listActivePublic: vi.fn().mockResolvedValue([]),
    listVisible: vi.fn().mockResolvedValue([]),
    listOnCell: vi.fn().mockResolvedValue([]),
    update: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    deleteStalePublic: vi.fn().mockResolvedValue(0),
    findPrivate: vi.fn().mockResolvedValue(null),
    hasVisited: vi.fn().mockResolvedValue(false),
    addVisit: vi.fn().mockResolvedValue(undefined),
    listVisitedSiteIds: vi.fn().mockResolvedValue([]),
    hasVisitedType: vi.fn().mockResolvedValue(false),
  },
  site_event: {
    create: vi.fn().mockResolvedValue(undefined),
    getById: vi.fn().mockResolvedValue(null),
    getForUpdate: vi.fn().mockResolvedValue(null),
    update: vi.fn().mockResolvedValue(undefined),
    listPendingByPlayer: vi.fn().mockResolvedValue([]),
    listPendingBySite: vi.fn().mockResolvedValue([]),
    listRecentEventIds: vi.fn().mockResolvedValue([]),
    hasResolvedChainStep: vi.fn().mockResolvedValue(false),
    countPending: vi.fn().mockResolvedValue(0),
  },
  journal: {
    listFragments: vi.fn().mockResolvedValue([]),
    getFragment: vi.fn().mockResolvedValue(null),
    addFragment: vi.fn().mockResolvedValue(true),
    markRead: vi.fn().mockResolvedValue(undefined),
    listChainProgress: vi.fn().mockResolvedValue([]),
    saveChainProgress: vi.fn().mockResolvedValue(undefined),
    listWorldEntries: vi.fn().mockResolvedValue([]),
    unlockWorldEntry: vi.fn().mockResolvedValue(undefined),
  },
})
