import {
  AppEvent,
  type ObjectiveCompletedEventPayload,
  type ObjectiveOverviewDataResponse,
} from '@eoneom/api-client'
import { createElement } from 'react'
import { toast } from 'react-toastify'

import { wsClient } from '#helpers/websocket'
import { queryClient } from '#helpers/query-client'
import { objectiveKeys } from '#objective/hooks'
import { completionToastText, groupedToastText } from '#objective/translations'
import { playerKeys } from '#player/hooks'
import { ObjectiveToastContent } from '#objective/toast-content'

/** More than this many completions within the window collapse into one toast. */
const OBJECTIVE_TOAST_GROUP_LIMIT = 3
const OBJECTIVE_TOAST_GROUP_WINDOW_MS = 2000

type ToastApi = {
  show: (text: string, options: { toastId: string, link: boolean }) => void
  update: (toastId: string, text: string) => void
  dismiss: (toastId: string) => void
}

/**
 * Completion toasts (slice 052): each one at once, but when more than 3 arrive within 2 s (after the backfill or a
 * chain of satisfied Guide steps) they are replaced by one « N objectifs accomplis » that keeps counting.
 */
export class ObjectiveToaster {
  private window_started_at = 0
  private shown: string[] = []
  private total = 0
  private sequence = 0
  private group_id = ''

  constructor(private readonly api: ToastApi, private readonly clock: () => number = Date.now) {}

  push(text: string, { link }: { link: boolean }): void {
    const at = this.clock()
    if (at - this.window_started_at > OBJECTIVE_TOAST_GROUP_WINDOW_MS) {
      this.window_started_at = at
      this.shown = []
      this.total = 0
    }
    this.total++

    if (this.total <= OBJECTIVE_TOAST_GROUP_LIMIT) {
      const toastId = `objective-completed-${++this.sequence}`
      this.shown.push(toastId)
      this.api.show(text, { toastId, link })
      return
    }
    if (this.total === OBJECTIVE_TOAST_GROUP_LIMIT + 1) {
      this.shown.forEach(toastId => this.api.dismiss(toastId))
      this.shown = []
      this.group_id = `objective-completed-group-${++this.sequence}`
      this.api.show(groupedToastText(this.total), { toastId: this.group_id, link: true })
      return
    }
    this.api.update(this.group_id, groupedToastText(this.total))
  }
}

const toaster = new ObjectiveToaster({
  show: (text, { toastId, link }) => {
    toast.success(createElement(ObjectiveToastContent, { text, link }), {
      toastId,
      autoClose: 6000,
    })
  },
  update: (toastId, text) => toast.update(toastId, { render: createElement(ObjectiveToastContent, { text, link: true }) }),
  dismiss: toastId => toast.dismiss(toastId),
})

/** Story titles are server content: read from the panel already in cache. */
const storyTitle = (code: string): string | undefined => queryClient
  .getQueryData<ObjectiveOverviewDataResponse>(objectiveKeys.overview)
  ?.story.find(objective => objective.code === code)?.story?.title

export function registerObjectiveWsListeners(): void {
  wsClient.on(AppEvent.ObjectiveUpdated, () => {
    queryClient.invalidateQueries({ queryKey: objectiveKeys.all })
    // Achievements and titles show on profiles (slice 054).
    queryClient.invalidateQueries({ queryKey: playerKeys.profiles })
  })

  wsClient.on<ObjectiveCompletedEventPayload>(AppEvent.ObjectiveCompleted, (event) => {
    toaster.push(completionToastText(event, event.kind === 'story' ? storyTitle(event.code) : undefined), {
      link: event.kind === 'guide',
    })
    if (event.kind === 'achievement') {
      queryClient.invalidateQueries({ queryKey: playerKeys.profiles })
    }
  })
}
