export enum ReportType {
  EXPLORATION = 'exploration',
  BASE = 'base',
  REBASE = 'rebase',
  TRANSPORT = 'transport',
  BATTLE = 'battle',
  SPY = 'spy',
  SPY_DETECTED = 'spy_detected',
  /** Arrival notice to the host when allied troops are stationed in their city (slice 033). */
  REINFORCEMENT = 'reinforcement',
  /** One per party on each faction exchange fill (slice 035). */
  TRADE = 'trade',
  /** « Récupérer » arrival: wreckage picked up and left on the cell (slice 048). */
  COLLECT = 'collect',
  /** A resolved site event or trouvaille (slice 049). */
  EXPEDITION = 'expedition',
  /** A relic acquired, lost, moved, awakened or one of its powers revealed or fired (slice 050). */
  RELIC = 'relic',
}
