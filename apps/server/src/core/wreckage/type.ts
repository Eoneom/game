/** Resources left on a cell by destroyed units (slice 048). */
export type Wreckage = {
  plastic: number
  mushroom: number
  plasma: number
}

/** How a player last saw the wreckage of a cell. */
export enum WreckageSource {
  BATTLE = 'battle',
  SPY = 'spy',
  EXPLORATION = 'exploration',
  COLLECT = 'collect',
}

/** One `cell_wreckage` row: the storage of one cell. */
export type CellWreckage = Wreckage & {
  cell_id: string
  /** World event wreckage (slice 053): shown live to every player who explored the cell. */
  visible: boolean
  world_event_id: string | null
}

/** One `wreckage_knowledge` row: what a player last saw on a cell, and when. */
export type WreckageKnowledge = Wreckage & {
  player_id: string
  cell_id: string
  seen_at: number
  source: WreckageSource
}
