import type {
  SystemPlayerTickObservabilityMessage,
  SystemPlayerTickObservabilityOutcome,
} from '@eoneom/api-client'

export type { SystemPlayerTickObservabilityOutcome }

export type SystemPlayerObservabilityEvent = Omit<
  SystemPlayerTickObservabilityMessage,
  'type'
>
