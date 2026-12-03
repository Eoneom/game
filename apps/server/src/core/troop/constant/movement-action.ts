export enum MovementAction {
  EXPLORE = 'explore',
  BASE = 'base',
  TRANSPORT = 'transport',
  ATTACK = 'attack',
  SPY = 'spy',
  /** Station combat troops in an allied city (slice 033). */
  REINFORCE = 'reinforce',
  /** Faction exchange convoy, created by the system on each fill (slice 035); never counts toward the cap. */
  EXCHANGE = 'exchange',
  /** « Récupérer »: carriers and salvagers pick up a cell's wreckage and bring it home (slice 048). */
  COLLECT = 'collect',
  /** « Vendre à la caravane »: carriers sell lots to a merchant caravan world event for water (slice 053). */
  CARAVAN = 'caravan',
  /**
   * « Soutenir » (slice 056): non-combat troops (engineers, support teams) stationed in an own or same-faction city
   * until recalled, like a reinforcement without the alliance.
   */
  SUPPORT = 'support',
  /**
   * « Aménagement » (slice 060): carriers bring an outpost improvement's materials from a city; created by the
   * improvement order only. The work starts on arrival and the carriers come home empty.
   */
  TERRAFORM = 'terraform',
  /**
   * « Intercepter » (slice 068): an army sent to wait on a cell of a visible hostile movement's path (the meeting
   * cell, computed by the server) and fight it there. `movement.target_movement_id` names the target.
   */
  INTERCEPT = 'intercept',
  /** « Embuscade » (slice 068): an army sent to a cell where it attacks every hostile movement crossing it. */
  AMBUSH = 'ambush',
}
