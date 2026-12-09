export enum AppEvent {
  CityResourcesGathered = 'city:resources-gathered',
  BuildingUpgradeFinished = 'building:upgrade-finished',
  BuildingQueueItemDropped = 'building:queue-item-dropped',
  TechnologyResearchFinished = 'technology:research-finished',
  TechnologyQueueItemDropped = 'technology:queue-item-dropped',
  TroopMovementFinished = 'troop:movement-finished',
  TroopRecruitmentUpdated = 'troop:recruitment-updated',
  TroopQueueItemDropped = 'troop:queue-item-dropped',
  /** Slice 078: the last unit of a recruitment batch is done (once per batch). */
  TroopRecruitmentFinished = 'troop:recruitment-finished',
  DefenseBuildUpdated = 'defense:build-updated',
  DefenseQueueItemDropped = 'defense:queue-item-dropped',
  /** Slice 078: the last unit of a fortification batch is done (once per batch). */
  DefenseBuildFinished = 'defense:build-finished',
  OutpostCreated = 'outpost:created',
  OutpostDeleted = 'outpost:deleted',
  OutpostResourcesGathered = 'outpost:resources-gathered',
  SystemPlayerActionCommitted = 'system-player:action-committed',
  SystemPlayerStatsUpdated = 'system-player:stats-updated',
  BattleFinished = 'battle:finished',
  MovementIncoming = 'movement:incoming',
  MailReceived = 'mail:received',
  ChatMessage = 'chat:message',
  AllianceUpdated = 'alliance:updated',
  AllianceInvitationReceived = 'alliance:invitation-received',
  AllianceApplicationReceived = 'alliance:application-received',
  AllianceJoined = 'alliance:joined',
  AllianceLeft = 'alliance:left',
  ReinforcementArrived = 'reinforcement:arrived',
  ReinforcementRecalled = 'reinforcement:recalled',
  ExchangeFilled = 'exchange:filled',
  ExchangeBookUpdated = 'exchange:book-updated',
  /** Internal, never forwarded: counters moved after a commit, the objective evaluation listens (slice 052). */
  ObjectiveProgressed = 'objective:progressed',
  ObjectiveUpdated = 'objective:updated',
  ObjectiveCompleted = 'objective:completed',
  /** Slice 049: an expedition arrived at a site and waits for a choice. */
  ExpeditionEventPending = 'expedition:event-pending',
  ExpeditionEventResolved = 'expedition:event-resolved',
  JournalFragmentAdded = 'journal:fragment-added',
  /** A private site of the player was created, moved or removed. */
  SiteUpdated = 'site:updated',
  /** Public sites changed; throttled to once per 10 s in `ws.ts`. */
  WorldSitesUpdated = 'world:sites-updated',
  /** Slice 050: a player became the holder of a relic copy. */
  RelicAcquired = 'relic:acquired',
  /** The previous holder lost a copy (stolen, evacuated to another of their cities, dispersed). */
  RelicLost = 'relic:lost',
  RelicEffectStarted = 'relic:effect-started',
  RelicEffectEnded = 'relic:effect-ended',
  RelicRebuildFinished = 'relic:rebuild-finished',
  RelicStudyFinished = 'relic:study-finished',
  RelicAwakened = 'relic:awakened',
  /** Broadcast to every connected player, with a flavour line only (never the holder). */
  RelicWorldEffect = 'relic:world-effect',
  /** Slice 053: a world event was announced, started, finished or cancelled (every connected human player). */
  WorldEventUpdated = 'world-event:updated',
  /** A horde wave was spawned (everyone). */
  WorldEventHordeWave = 'world-event:horde-wave',
  /** The horde server ratio moved; throttled to once per 30 s per event in `ws.ts`. */
  WorldEventScoreUpdated = 'world-event:score-updated',
  /** Slice 071: a drifting storm or mist reached or left one of the player's settlements (the owner, for the radio). */
  WorldEventCoverage = 'world-event:coverage',
  /** Slice 076: a Trouée opened in a storm or a mist; every connected player refetches the world events. */
  WorldEventClearing = 'world-event:clearing',
  /** Slice 076: a Trouée opened (launcher, allied target owner) or closed under the cloud (target owner). */
  WorldEventClearingNotice = 'world-event:clearing-notice',
  /** Slice 056: a member's boost changed (purchase, fade, leave). */
  GuildBoostChanged = 'guild:boost-changed',
  /** A guild job changed state: to its requester and its taker. */
  GuildJobUpdated = 'guild:job-updated',
  /** A board changed; throttled per board in `ws.ts`, to that guild's connected members of the faction. */
  GuildBoardUpdated = 'guild:board-updated',
  /** « Tracer une route » laid a road: every connected player refetches the terrain. */
  WorldRoadsUpdated = 'world:roads-updated',
  /** Slice 061: a route of the player changed (state, departure, skip, arrival). */
  RouteUpdated = 'route:updated',
  /** Slice 061: an ally's route trip unloaded in one of the player's cities. */
  RouteDelivered = 'route:delivered',
  /** Slice 060: a city project started, or an outpost work started on the convoy's arrival. */
  TerraformStarted = 'terraform:started',
  /** Slice 060: a city project or an outpost work ended (finished or cancelled by the game). */
  TerraformFinished = 'terraform:finished',
  /** Slice 064: cells became Cartographié for a player; to them and their alliance members, with the new cells. */
  WorldMapRevealed = 'world:map-revealed',
  /** Slice 064: an alliance join or departure changed what these players know. */
  WorldKnowledgeChanged = 'world:knowledge-changed',
  /** Slice 064: a vision source of these players (or an ally) appeared or disappeared. */
  WorldVisionChanged = 'world:vision-changed',
  /** Slice 064: the first time a player sees a settlement of another player. */
  WorldFirstContact = 'world:first-contact',
  /** Slices 064 / 068: a field post of the player arrived, advanced, returned, was extended, expired or was lost. */
  FieldPostUpdated = 'field-post:updated',
  /** Slice 065: a hostile movement entered the player's territory (Détection ≥ 1). */
  TerritoryPassage = 'territory:passage',
  /** Slice 065: claimed cells changed in these bounds; broadcast, clients refetch the territory they show. */
  WorldTerritoryUpdated = 'world:territory-updated',
  /** Slice 068: an own movement was halted, redirected or delayed by a field battle. */
  TroopMovementUpdated = 'troop:movement-updated',
  /** Slice 068: an interception of the player is waiting on its cell or missed its target. */
  InterceptionUpdated = 'interception:updated',
  /** Slice 068: an attack aimed at the player was halted, redirected away or failed; drop it from « Entrants ». */
  MovementIncomingWithdrawn = 'movement:incoming-withdrawn',
  /** Slice 068: another player's post appeared on the player's territory (stationing alert, whatever the Détection). */
  TerritoryPost = 'territory:post',
  /** Slice 070: an occupation started (owner, occupier and their alliances). */
  OccupationStarted = 'occupation:started',
  /** Slice 070: resistance, coverage or tribute of an occupation changed, or a radio alert (owner and occupier). */
  OccupationUpdated = 'occupation:updated',
  /** Slice 070: an occupation ended (owner, occupier and their alliances). */
  OccupationEnded = 'occupation:ended',
  /** Slice 077: the Player's upkeep status changed or units deserted, optionally with a radio line. */
  UpkeepUpdated = 'upkeep:updated',
}
