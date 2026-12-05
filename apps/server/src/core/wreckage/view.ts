/** What the wreckage reads send (slice 048). Relative imports only: re-exported by the API client (slice 073). */

/** One cell where the viewer knows of wreckage (slice 048). */
export interface WorldWreckageKnowledge {
  x: number
  y: number
  wreckage: { plastic: number, mushroom: number, plasma: number }
  /** Ms; `null` for visible event wreckage (live amounts). */
  seen_at: number | null
  /** `null` for visible event wreckage. */
  source: 'battle' | 'spy' | 'exploration' | 'collect' | null
  /** World event wreckage (slice 053), shown live to every player who explored the cell. */
  visible: boolean
  world_event_id: string | null
}

/** `GET /world/wreckage`: the viewer's knowledge records plus visible event wreckage on cells they explored. */
export interface WorldWreckageView {
  cells: WorldWreckageKnowledge[]
}
