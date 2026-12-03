import { GenericResponse } from '../../response'

/** `PUT /building/queue/order`: every waiting row of the city, in the new order (the active item never moves). */
export interface BuildingReorderQueueRequest {
  city_id: string
  queue_item_ids: string[]
}

export type BuildingReorderQueueResponse = GenericResponse<undefined>
