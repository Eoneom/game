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
  /** A world event result or notice: horde summary, environment notice, story text (slice 053). */
  WORLD_EVENT = 'world_event',
  /** A sale to a merchant caravan (slice 053). */
  CARAVAN = 'caravan',
  /** A guild job taken, delivered, failed, cancelled or expired, or a boost faded to zero (slice 056). */
  GUILD = 'guild',
  /** An ally's resource route trip unloaded in one of the player's cities (slice 061). */
  DELIVERY = 'delivery',
  /** A terraforming run finished, an outpost convoy intercepted, or a work cancelled (slice 060). */
  TERRAFORM = 'terraform',
  /** « Premier contact »: the first settlement of another player seen (slice 064). */
  CONTACT = 'contact',
  /** A hostile movement of another player entered the player's territory (slice 065). */
  TERRITORY_PASSAGE = 'territory_passage',
}
