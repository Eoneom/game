import { GenericResponse } from '../../response'

/** `PUT /troop/queue/order`: every waiting row of the city, in the new order (the active item never moves). */
export interface TroopReorderQueueRequest {
  city_id: string
  queue_item_ids: string[]
}

export type TroopReorderQueueResponse = GenericResponse<undefined>
