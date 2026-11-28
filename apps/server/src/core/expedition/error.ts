/** Relative imports only: shared with the API client. */
export enum ExpeditionError {
  EVENT_NOT_FOUND = 'expedition:event-not-found',
  EVENT_NOT_OWNER = 'expedition:event-not-owner',
  EVENT_ALREADY_RESOLVED = 'expedition:event-already-resolved',
  INVALID_CHOICE = 'expedition:invalid-choice',
  CHOICE_UNAVAILABLE = 'expedition:choice-unavailable',
  INVALID_CONTENT = 'expedition:invalid-content',
}
