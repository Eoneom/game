import { createFileRoute } from '@tanstack/react-router'

import { isObjectiveTab, type ObjectiveTab } from '#objective/translations'

type ObjectivesSearch = { tab?: ObjectiveTab }

export const Route = createFileRoute('/objectives')({
  validateSearch: (search: Record<string, unknown>): ObjectivesSearch => ({
    tab: isObjectiveTab(search.tab) ? search.tab : undefined,
  }),
})
