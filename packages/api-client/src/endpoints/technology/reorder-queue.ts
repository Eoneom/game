import { GenericResponse } from '../../response'

/** `PUT /technology/queue/order`: every waiting research of the player (player-wide queue), in the new order. */
export interface TechnologyReorderQueueRequest {
  queue_item_ids: string[]
}

export type TechnologyReorderQueueResponse = GenericResponse<undefined>
