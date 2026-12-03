import { GenericResponse } from '../../response'

/** `PUT /defense/queue/order`: every waiting row of the city, in the new order (the active item never moves). */
export interface DefenseReorderQueueRequest {
  city_id: string
  queue_item_ids: string[]
}

export type DefenseReorderQueueResponse = GenericResponse<undefined>
