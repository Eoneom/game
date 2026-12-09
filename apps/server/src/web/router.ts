import { Router } from 'express'
import { authMiddleware } from '#web/middleware/auth'
import { buildingCancelHandler } from '#web/handler/building/cancel'
import { buildingCancelQueuedHandler } from '#web/handler/building/cancel-queued'
import { buildingReorderQueueHandler } from '#web/handler/building/reorder-queue'
import { buildingGetHandler } from '#web/handler/building/get'
import { buildingListHandler } from '#web/handler/building/list'
import { buildingUpgradeHandler } from '#web/handler/building/upgrade'
import { cityGetHandler } from '#web/handler/city/get'
import { cityListHandler } from '#web/handler/city/list'
import { communicationListReportHandler } from '#web/handler/communication/report/list'
import { loginHandler } from '#web/handler/player/login'
import { signupHandler } from '#web/handler/player/signup'
import { technologyCancelHandler } from '#web/handler/technology/cancel'
import { technologyCancelQueuedHandler } from '#web/handler/technology/cancel-queued'
import { technologyReorderQueueHandler } from '#web/handler/technology/reorder-queue'
import { technologyListHandler } from '#web/handler/technology/list'
import { technologyResearchHandler } from '#web/handler/technology/research'
import { troopCancelHandler } from '#web/handler/troop/cancel'
import { troopListCityHandler } from '#web/handler/troop/list/city'
import { troopListOutpostHandler } from '#web/handler/troop/list/outpost'
import { troopListMovementHandler } from '#web/handler/troop/movement/list'
import { troopRecruitHandler } from '#web/handler/troop/recruit'
import { worldGetCellsHandler } from '#web/handler/world/get-cells'
import { worldTerrainHandler } from '#web/handler/world/terrain'
import { worldExplorationHandler } from '#web/handler/world/exploration'
import { worldMarkersHandler } from '#web/handler/world/markers'
import { worldTargetsHandler } from '#web/handler/world/targets'
import { worldIntelHandler } from '#web/handler/world/intel'
import { worldWreckageHandler } from '#web/handler/world/wreckage'
import { worldSitesHandler } from '#web/handler/world/sites'
import { worldSightingsHandler } from '#web/handler/world/sightings'
import { worldTerritoryHandler } from '#web/handler/world/territory'
import { worldTerritoryPassageHandler } from '#web/handler/world/territory-passage'
import { adminTerritoryRebuildHandler } from '#web/handler/admin/territory'
import {
  troopPostAdvanceHandler,
  troopPostExtendHandler,
  troopPostAmbushHandler,
  troopPostListHandler,
  troopPostResumeHandler,
  troopPostReturnHandler,
} from '#web/handler/troop/post/index'
import {
  troopMovementHaltHandler,
  troopMovementRedirectHandler,
} from '#web/handler/troop/movement/control'
import {
  relicActivateHandler,
  relicCancelRebuildHandler,
  relicCancelStudyHandler,
  relicOverviewHandler,
  relicRebuildHandler,
  relicStudyHandler,
  relicTransferHandler,
} from '#web/handler/relic'
import {
  adminRelicAssignHandler,
  adminRelicAwakenHandler,
  adminRelicReleaseHandler,
  adminRelicResetHandler,
  adminRelicsListHandler,
} from '#web/handler/admin/relics'
import {
  guildAbandonJobHandler,
  guildBoardHandler,
  guildBoostHandler,
  guildCancelJobHandler,
  guildConvertHandler,
  guildDeliverJobHandler,
  guildJoinHandler,
  guildLeaveHandler,
  guildMapperHandler,
  guildOverviewHandler,
  guildPostJobHandler,
  guildRaiseHandler,
  guildRoadHandler,
  guildTakeJobHandler,
} from '#web/handler/guild'
import {
  allianceRouteRefusalsHandler,
  routeCreateHandler,
  routeDeleteHandler,
  routeListHandler,
  routePauseHandler,
  routeResumeHandler,
  routeUpdateHandler,
} from '#web/handler/route'
import {
  occupationGetHandler,
  occupationHaulHandler,
  occupationListHandler,
  occupationPolicyHandler,
  occupationRevoltHandler,
  occupationStrategyHandler,
  occupationWithdrawHandler,
} from '#web/handler/occupation'
import {
  terraformCityCancelHandler,
  terraformCityGetHandler,
  terraformCityStartHandler,
  terraformOutpostCancelHandler,
  terraformOutpostGetHandler,
  terraformOutpostOrderHandler,
  terraformOutpostResumeHandler,
} from '#web/handler/terraform'
import {
  adminGuildClearStrikesHandler,
  adminGuildJobHandler,
  adminGuildResetCooldownHandler,
  adminGuildsListHandler,
} from '#web/handler/admin/guilds'
import {
  worldEventClearingHandler,
  worldEventClearingOptionsHandler,
  worldEventGetHandler,
  worldEventHordeHandler,
  worldEventListHandler,
} from '#web/handler/world-event'
import {
  adminWorldEventCancelHandler,
  adminWorldEventCreateHandler,
  adminWorldEventEndNowHandler,
  adminWorldEventHordePreviewHandler,
  adminWorldEventSchedulerHandler,
  adminWorldEventStartNowHandler,
  adminWorldEventsListHandler,
} from '#web/handler/admin/world-event'
import {
  expeditionEventChooseHandler,
  expeditionEventGetHandler,
  expeditionEventListHandler,
} from '#web/handler/expedition'
import {
  journalFragmentHandler,
  journalOpenedHandler,
  journalOverviewHandler,
} from '#web/handler/journal'
import {
  adminExpeditionResolveHandler,
  adminSiteDeleteHandler,
  adminSiteSpawnHandler,
  adminSitesListHandler,
} from '#web/handler/admin/sites'
import { technologyGetHandler } from '#web/handler/technology/get'
import { outpostListHandler } from '#web/handler/outpost/list'
import { outpostGetHandler } from '#web/handler/outpost/get'
import { outpostSetPermanentHandler } from '#web/handler/outpost/set-permanent'
import { outpostSetCombatStrategyHandler } from '#web/handler/outpost/set-combat-strategy'
import { outpostAbandonHandler } from '#web/handler/outpost/abandon'
import { citySetCombatStrategyHandler } from '#web/handler/city/set-combat-strategy'
import { communicationGetReportHandler } from '#web/handler/communication/report/get'
import { communicationCountUnreadReportHandler } from '#web/handler/communication/report/count-unread'
import { communicationMarkReportHandler } from '#web/handler/communication/report/mark'
import { communicationMarkAllReportsHandler } from '#web/handler/communication/report/mark-all'
import { logoutHandler } from '#web/handler/player/logout'
import { playerSearchHandler } from '#web/handler/player/search'
import { playerProfileHandler } from '#web/handler/player/profile'
import { communicationSendMailHandler } from '#web/handler/communication/mail/send'
import { communicationListMailHandler } from '#web/handler/communication/mail/list'
import { communicationGetMailHandler } from '#web/handler/communication/mail/get'
import { communicationCountUnreadMailHandler } from '#web/handler/communication/mail/count-unread'
import { communicationMarkMailHandler } from '#web/handler/communication/mail/mark'
import { communicationDeleteMailHandler } from '#web/handler/communication/mail/delete'
import { communicationChatHistoryHandler } from '#web/handler/communication/chat/history'
import { communicationPostChatMessageHandler } from '#web/handler/communication/chat/post'
import { communicationBlockPlayerHandler } from '#web/handler/communication/block/create'
import { communicationUnblockPlayerHandler } from '#web/handler/communication/block/delete'
import { communicationListBlockHandler } from '#web/handler/communication/block/list'
import { communicationCreateAbuseReportHandler } from '#web/handler/communication/abuse-report/create'
import { troopGetMovementHandler } from '#web/handler/troop/movement/get'
import { troopEstimateMovementHandler } from '#web/handler/troop/movement/estimate'
import { troopCreateMovementHandler } from '#web/handler/troop/movement/create'
import { troopGetHandler } from '#web/handler/troop/get'
import { troopMovementCapacityHandler } from '#web/handler/troop/movement/capacity'
import { troopListIncomingMovementHandler } from '#web/handler/troop/movement/incoming'
import { troopCancelQueuedHandler } from '#web/handler/troop/cancel-queued'
import { troopReorderQueueHandler } from '#web/handler/troop/reorder-queue'
import {
  troopDisbandHandler,
  troopUpkeepHandler,
} from '#web/handler/troop/upkeep'
import { citySettleHandler } from '#web/handler/city/settle'
import { defenseListHandler } from '#web/handler/defense/list'
import { defenseBuildHandler } from '#web/handler/defense/build'
import { defenseCancelHandler } from '#web/handler/defense/cancel'
import { defenseCancelQueuedHandler } from '#web/handler/defense/cancel-queued'
import { defenseReorderQueueHandler } from '#web/handler/defense/reorder-queue'
import {
  cityActivityHandler, outpostActivityHandler 
} from '#web/handler/location/activity'
import { adminSystemPlayerObservabilityGetHandler } from '#web/handler/admin/system-player-observability/get'
import { adminForceSystemPlayerTickPostHandler } from '#web/handler/admin/system-player-tick/post'
import { adminCombatSimulatorPostHandler } from '#web/handler/admin/combat-simulator/post'
import { adminSystemPlayerStatsGetHandler } from '#web/handler/admin/system-player-stats/get'
import { adminMiddleware } from '#web/middleware/admin'
import { adminWorldHandler } from '#web/handler/admin/world'
import { bugReportCreateHandler } from '#web/handler/bug-report/create'
import {
  onboardingOverviewHandler,
  onboardingSeenHandler,
  onboardingTutorialHandler,
} from '#web/handler/onboarding'
import {
  adminBugReportCloseHandler,
  adminBugReportGetHandler,
  adminBugReportReopenHandler,
  adminBugReportsListHandler,
} from '#web/handler/admin/bug-reports'
import {
  objectiveClaimAllHandler,
  objectiveClaimHandler,
  objectiveOverviewHandler,
  objectiveOwnAchievementsHandler,
  objectiveRerollHandler,
  objectiveSkipHandler,
  playerAchievementsHandler,
  playerSetTitleHandler
} from '#web/handler/objective'
import {
  adminObjectiveGrantAchievementHandler,
  adminObjectivePlayerHandler,
  adminObjectiveRecomputeHandler,
  adminObjectiveResetTasksHandler,
  adminObjectiveStatsHandler
} from '#web/handler/admin/objective'
import {
  allianceCreateHandler,
  allianceDissolveHandler,
  allianceUpdateDescriptionHandler
} from '#web/handler/alliance/create'
import {
  allianceGetHandler,
  allianceMineHandler,
  allianceSearchHandler
} from '#web/handler/alliance/get'
import {
  allianceAcceptInvitationHandler,
  allianceInviteHandler,
  allianceListInvitationHandler,
  allianceRefuseInvitationHandler
} from '#web/handler/alliance/invitation'
import {
  allianceAcceptApplicationHandler,
  allianceApplyHandler,
  allianceListApplicationHandler,
  allianceRefuseApplicationHandler,
  allianceWithdrawApplicationHandler
} from '#web/handler/alliance/application'
import {
  allianceKickHandler,
  allianceLeaveHandler,
  allianceSetRoleHandler,
  allianceTransferLeadershipHandler
} from '#web/handler/alliance/member'
import {
  troopReinforcementAbroadHandler,
  troopReinforcementListHandler
} from '#web/handler/troop/reinforcement/list'

import {
  rankingListHandler,
  rankingMeHandler
} from '#web/handler/ranking/get'

import {
  exchangeCancelOrderHandler,
  exchangeEstimateOrderHandler,
  exchangeMineHandler,
  exchangePlaceOrderHandler
} from '#web/handler/exchange/order'
import {
  exchangeBookHandler,
  exchangeSummaryHandler,
  exchangeTradesHandler
} from '#web/handler/exchange/book'

export const router = (): Router => {
  const r = Router()

  // Mounted under `/api` by `createHttpApp` (slice 062); health routes live there too.
  // Unauthenticated routes (rate limited per IP, login and signup also per player name)
  r.post('/player/login', loginHandler)
  r.post('/player/signup', signupHandler)
  r.post('/player/logout', logoutHandler)

  // Authenticated routes
  r.get('/player/search', authMiddleware, playerSearchHandler)
  r.get('/player/:player_id/profile', authMiddleware, playerProfileHandler)
  r.get('/player/:player_id/achievement', authMiddleware, playerAchievementsHandler)
  r.put('/player/title', authMiddleware, playerSetTitleHandler)

  // First steps (slice 066): revealed dock entries, « Nouveau » tags and the tutorial.
  r.get('/player/onboarding', authMiddleware, onboardingOverviewHandler)
  r.post('/player/onboarding/seen', authMiddleware, onboardingSeenHandler)
  r.post('/player/onboarding/tutorial', authMiddleware, onboardingTutorialHandler)

  // Objectives and achievements (slice 052).
  r.get('/objective', authMiddleware, objectiveOverviewHandler)
  r.get('/objective/achievement', authMiddleware, objectiveOwnAchievementsHandler)
  r.post('/objective/claim', authMiddleware, objectiveClaimHandler)
  r.post('/objective/claim-all', authMiddleware, objectiveClaimAllHandler)
  r.post('/objective/skip', authMiddleware, objectiveSkipHandler)
  r.post('/objective/task/reroll', authMiddleware, objectiveRerollHandler)

  r.get('/city', authMiddleware, cityListHandler)
  r.get('/city/:city_id', authMiddleware, cityGetHandler)
  r.get('/city/:city_id/activity', authMiddleware, cityActivityHandler)
  r.post('/city', authMiddleware, citySettleHandler)
  r.put('/city/:city_id/combat-strategy', authMiddleware, citySetCombatStrategyHandler)

  r.put('/building/cancel', authMiddleware, buildingCancelHandler)
  r.put('/building/queue/cancel', authMiddleware, buildingCancelQueuedHandler)
  r.put('/building/queue/order', authMiddleware, buildingReorderQueueHandler)
  r.put('/building/upgrade', authMiddleware, buildingUpgradeHandler)
  r.get('/city/:city_id/building', authMiddleware, buildingListHandler)
  r.get('/city/:city_id/building/:building_code', authMiddleware, buildingGetHandler)

  r.get('/technology', authMiddleware, technologyListHandler)
  r.put('/technology/cancel', authMiddleware, technologyCancelHandler)
  r.put('/technology/queue/cancel', authMiddleware, technologyCancelQueuedHandler)
  r.put('/technology/queue/order', authMiddleware, technologyReorderQueueHandler)
  r.put('/technology/research', authMiddleware, technologyResearchHandler)
  r.get('/city/:city_id/technology/:technology_code', authMiddleware, technologyGetHandler)

  // Slice 077: troop upkeep and « Démobiliser ».
  r.get('/troop/upkeep', authMiddleware, troopUpkeepHandler)
  r.post('/troop/disband', authMiddleware, troopDisbandHandler)
  r.get('/troop/movement', authMiddleware, troopListMovementHandler)
  r.post('/troop/movement', authMiddleware, troopCreateMovementHandler)
  r.get('/troop/movement/capacity', authMiddleware, troopMovementCapacityHandler)
  r.get('/troop/movement/incoming', authMiddleware, troopListIncomingMovementHandler)
  r.get('/troop/movement/:movement_id', authMiddleware, troopGetMovementHandler)
  r.post('/troop/movement/estimate', authMiddleware, troopEstimateMovementHandler)
  r.post('/troop/movement/:movement_id/halt', authMiddleware, troopMovementHaltHandler)
  r.post('/troop/movement/:movement_id/redirect', authMiddleware, troopMovementRedirectHandler)
  r.get('/troop/post', authMiddleware, troopPostListHandler)
  r.post('/troop/post/:post_id/advance', authMiddleware, troopPostAdvanceHandler)
  r.post('/troop/post/:post_id/return', authMiddleware, troopPostReturnHandler)
  r.post('/troop/post/:post_id/extend', authMiddleware, troopPostExtendHandler)
  r.post('/troop/post/:post_id/resume', authMiddleware, troopPostResumeHandler)
  r.post('/troop/post/:post_id/ambush', authMiddleware, troopPostAmbushHandler)

  r.get('/troop/reinforcement', authMiddleware, troopReinforcementListHandler)
  r.get('/troop/reinforcement/abroad', authMiddleware, troopReinforcementAbroadHandler)

  r.get('/troop/:troop_id', authMiddleware, troopGetHandler)
  r.put('/troop/cancel', authMiddleware, troopCancelHandler)
  r.put('/troop/queue/cancel', authMiddleware, troopCancelQueuedHandler)
  r.put('/troop/queue/order', authMiddleware, troopReorderQueueHandler)
  r.put('/troop/recruit', authMiddleware, troopRecruitHandler)
  r.get('/city/:city_id/troop', authMiddleware, troopListCityHandler)
  r.get('/outpost/:outpost_id/troop', authMiddleware, troopListOutpostHandler)

  r.get('/city/:city_id/defense', authMiddleware, defenseListHandler)
  r.put('/defense/build', authMiddleware, defenseBuildHandler)
  r.put('/defense/cancel', authMiddleware, defenseCancelHandler)
  r.put('/defense/queue/cancel', authMiddleware, defenseCancelQueuedHandler)
  r.put('/defense/queue/order', authMiddleware, defenseReorderQueueHandler)

  r.get('/outpost', authMiddleware, outpostListHandler)
  r.get('/outpost/:outpost_id', authMiddleware, outpostGetHandler)
  r.get('/outpost/:outpost_id/activity', authMiddleware, outpostActivityHandler)
  r.put('/outpost/permanent', authMiddleware, outpostSetPermanentHandler)
  r.put('/outpost/:outpost_id/combat-strategy', authMiddleware, outpostSetCombatStrategyHandler)
  r.post('/outpost/:outpost_id/abandon', authMiddleware, outpostAbandonHandler)

  r.get('/world/cells', authMiddleware, worldGetCellsHandler)
  r.get('/world/terrain', authMiddleware, worldTerrainHandler)
  r.get('/world/exploration', authMiddleware, worldExplorationHandler)
  r.get('/world/markers', authMiddleware, worldMarkersHandler)
  r.get('/world/targets', authMiddleware, worldTargetsHandler)
  r.get('/world/intel', authMiddleware, worldIntelHandler)
  r.get('/world/wreckage', authMiddleware, worldWreckageHandler)
  r.get('/world/sites', authMiddleware, worldSitesHandler)
  r.get('/world/sightings', authMiddleware, worldSightingsHandler)
  r.get('/world/territory', authMiddleware, worldTerritoryHandler)
  r.get('/world/territory/passage/:movement_id', authMiddleware, worldTerritoryPassageHandler)

  // Expeditions and the Journal (slice 049).
  r.get('/expedition/event', authMiddleware, expeditionEventListHandler)
  r.get('/expedition/event/:site_event_id', authMiddleware, expeditionEventGetHandler)
  r.post('/expedition/event/:site_event_id/choose', authMiddleware, expeditionEventChooseHandler)
  r.get('/world-event', authMiddleware, worldEventListHandler)
  r.get('/world-event/:world_event_id', authMiddleware, worldEventGetHandler)
  r.get('/world-event/:world_event_id/horde', authMiddleware, worldEventHordeHandler)
  r.get('/world-event/:world_event_id/clearing-options', authMiddleware, worldEventClearingOptionsHandler)
  r.post('/world-event/:world_event_id/clearing', authMiddleware, worldEventClearingHandler)
  r.get('/journal', authMiddleware, journalOverviewHandler)
  r.get('/journal/fragment/:fragment_id', authMiddleware, journalFragmentHandler)
  r.post('/journal/opened', authMiddleware, journalOpenedHandler)
  r.get('/relic', authMiddleware, relicOverviewHandler)
  r.post('/relic/rebuild', authMiddleware, relicRebuildHandler)
  r.delete('/relic/rebuild/:city_id', authMiddleware, relicCancelRebuildHandler)
  r.post('/relic/:copy_id/activate', authMiddleware, relicActivateHandler)
  r.post('/relic/:copy_id/study', authMiddleware, relicStudyHandler)
  r.delete('/relic/:copy_id/study', authMiddleware, relicCancelStudyHandler)
  r.post('/relic/:copy_id/transfer', authMiddleware, relicTransferHandler)

  // Slice 056: guilds.
  r.get('/guild', authMiddleware, guildOverviewHandler)
  r.post('/guild/join', authMiddleware, guildJoinHandler)
  r.post('/guild/leave', authMiddleware, guildLeaveHandler)
  r.post('/guild/boost', authMiddleware, guildBoostHandler)
  r.get('/guild/board/:guild_code', authMiddleware, guildBoardHandler)
  r.post('/guild/board/:guild_code/job', authMiddleware, guildPostJobHandler)
  r.post('/guild/job/:job_id/take', authMiddleware, guildTakeJobHandler)
  r.post('/guild/job/:job_id/abandon', authMiddleware, guildAbandonJobHandler)
  r.post('/guild/job/:job_id/cancel', authMiddleware, guildCancelJobHandler)
  r.post('/guild/job/:job_id/deliver', authMiddleware, guildDeliverJobHandler)
  r.post('/guild/house/convert', authMiddleware, guildConvertHandler)
  r.post('/guild/raise', authMiddleware, guildRaiseHandler)
  r.post('/guild/road', authMiddleware, guildRoadHandler)
  r.post('/guild/mapper', authMiddleware, guildMapperHandler)

  // Slice 061: resource routes.
  r.get('/route', authMiddleware, routeListHandler)
  r.post('/route', authMiddleware, routeCreateHandler)
  r.put('/route/:route_id', authMiddleware, routeUpdateHandler)
  r.post('/route/:route_id/pause', authMiddleware, routePauseHandler)
  r.post('/route/:route_id/resume', authMiddleware, routeResumeHandler)
  r.delete('/route/:route_id', authMiddleware, routeDeleteHandler)

  // Slice 070: occupations.
  r.get('/occupation', authMiddleware, occupationListHandler)
  r.get('/occupation/:occupation_id', authMiddleware, occupationGetHandler)
  r.post('/occupation/:occupation_id/policy', authMiddleware, occupationPolicyHandler)
  r.post('/occupation/:occupation_id/strategy', authMiddleware, occupationStrategyHandler)
  r.post('/occupation/:occupation_id/haul', authMiddleware, occupationHaulHandler)
  r.post('/occupation/:occupation_id/withdraw', authMiddleware, occupationWithdrawHandler)
  r.post('/occupation/:occupation_id/revolt', authMiddleware, occupationRevoltHandler)

  // Slice 060: terraforming.
  r.get('/city/:city_id/terraform', authMiddleware, terraformCityGetHandler)
  r.post('/city/:city_id/terraform', authMiddleware, terraformCityStartHandler)
  r.delete('/city/:city_id/terraform', authMiddleware, terraformCityCancelHandler)
  r.get('/outpost/:outpost_id/terraform', authMiddleware, terraformOutpostGetHandler)
  r.post('/outpost/:outpost_id/terraform', authMiddleware, terraformOutpostOrderHandler)
  r.delete('/outpost/:outpost_id/terraform', authMiddleware, terraformOutpostCancelHandler)
  r.post('/outpost/:outpost_id/terraform/resume', authMiddleware, terraformOutpostResumeHandler)

  r.get('/communication/report', authMiddleware, communicationListReportHandler)
  r.put('/communication/report/mark', authMiddleware, communicationMarkReportHandler)
  r.put('/communication/report/mark-all', authMiddleware, communicationMarkAllReportsHandler)
  r.get('/communication/report/unread/count', authMiddleware, communicationCountUnreadReportHandler)
  r.get('/communication/report/:report_id', authMiddleware, communicationGetReportHandler)

  r.post('/communication/mail', authMiddleware, communicationSendMailHandler)
  r.get('/communication/mail', authMiddleware, communicationListMailHandler)
  r.get('/communication/mail/unread/count', authMiddleware, communicationCountUnreadMailHandler)
  r.put('/communication/mail/mark', authMiddleware, communicationMarkMailHandler)
  r.get('/communication/mail/:mail_id', authMiddleware, communicationGetMailHandler)
  r.delete('/communication/mail/:mail_id', authMiddleware, communicationDeleteMailHandler)

  r.get('/communication/chat/:channel', authMiddleware, communicationChatHistoryHandler)
  r.post('/communication/chat/:channel', authMiddleware, communicationPostChatMessageHandler)

  r.post('/communication/block', authMiddleware, communicationBlockPlayerHandler)
  r.get('/communication/block', authMiddleware, communicationListBlockHandler)
  r.delete('/communication/block/:player_id', authMiddleware, communicationUnblockPlayerHandler)

  r.post('/communication/abuse-report', authMiddleware, communicationCreateAbuseReportHandler)

  // Bug reports from players (slice 063).
  r.post('/bug-report', authMiddleware, bugReportCreateHandler)

  // Alliances (slice 033): static paths before `/alliance/:alliance_id`.
  r.post('/alliance', authMiddleware, allianceCreateHandler)
  r.get('/alliance', authMiddleware, allianceSearchHandler)
  r.delete('/alliance', authMiddleware, allianceDissolveHandler)
  r.get('/alliance/mine', authMiddleware, allianceMineHandler)
  r.put('/alliance/description', authMiddleware, allianceUpdateDescriptionHandler)
  r.post('/alliance/invitation', authMiddleware, allianceInviteHandler)
  r.get('/alliance/invitation', authMiddleware, allianceListInvitationHandler)
  r.put('/alliance/invitation/:invitation_id/accept', authMiddleware, allianceAcceptInvitationHandler)
  r.put('/alliance/invitation/:invitation_id/refuse', authMiddleware, allianceRefuseInvitationHandler)
  r.get('/alliance/application', authMiddleware, allianceListApplicationHandler)
  r.put('/alliance/application/:application_id/accept', authMiddleware, allianceAcceptApplicationHandler)
  r.put('/alliance/application/:application_id/refuse', authMiddleware, allianceRefuseApplicationHandler)
  r.delete('/alliance/application/:application_id', authMiddleware, allianceWithdrawApplicationHandler)
  r.put('/alliance/member/:player_id/role', authMiddleware, allianceSetRoleHandler)
  r.delete('/alliance/member/:player_id', authMiddleware, allianceKickHandler)
  r.put('/alliance/leader', authMiddleware, allianceTransferLeadershipHandler)
  r.post('/alliance/leave', authMiddleware, allianceLeaveHandler)
  r.put('/alliance/route-refusals', authMiddleware, allianceRouteRefusalsHandler)
  r.get('/alliance/:alliance_id', authMiddleware, allianceGetHandler)
  r.post('/alliance/:alliance_id/application', authMiddleware, allianceApplyHandler)

  // Rankings (slice 034).
  r.get('/ranking', authMiddleware, rankingListHandler)
  r.get('/ranking/me', authMiddleware, rankingMeHandler)

  // Faction exchange (slice 035): static paths before `/exchange/order/:order_id`.
  r.post('/exchange/order', authMiddleware, exchangePlaceOrderHandler)
  r.post('/exchange/order/estimate', authMiddleware, exchangeEstimateOrderHandler)
  r.get('/exchange/order/mine', authMiddleware, exchangeMineHandler)
  r.delete('/exchange/order/:order_id', authMiddleware, exchangeCancelOrderHandler)
  r.get('/exchange/book', authMiddleware, exchangeBookHandler)
  r.get('/exchange/trades', authMiddleware, exchangeTradesHandler)
  r.get('/exchange/summary', authMiddleware, exchangeSummaryHandler)

  r.get('/admin/system-player-observability', authMiddleware, adminSystemPlayerObservabilityGetHandler)
  r.get('/admin/system-player-stats', authMiddleware, adminMiddleware, adminSystemPlayerStatsGetHandler)
  r.post('/admin/system-player-tick', authMiddleware, adminMiddleware, adminForceSystemPlayerTickPostHandler)
  r.post('/admin/combat-simulator', authMiddleware, adminMiddleware, adminCombatSimulatorPostHandler)
  r.get('/admin/objective/player', authMiddleware, adminMiddleware, adminObjectivePlayerHandler)
  r.get('/admin/objective/stats', authMiddleware, adminMiddleware, adminObjectiveStatsHandler)
  r.post('/admin/objective/recompute', authMiddleware, adminMiddleware, adminObjectiveRecomputeHandler)
  r.post('/admin/objective/grant-achievement', authMiddleware, adminMiddleware, adminObjectiveGrantAchievementHandler)
  r.post('/admin/objective/reset-tasks', authMiddleware, adminMiddleware, adminObjectiveResetTasksHandler)
  r.get('/admin/sites', authMiddleware, adminMiddleware, adminSitesListHandler)
  r.get('/admin/world', authMiddleware, adminMiddleware, adminWorldHandler)
  r.post('/admin/territory/rebuild', authMiddleware, adminMiddleware, adminTerritoryRebuildHandler)
  r.post('/admin/sites/spawn', authMiddleware, adminMiddleware, adminSiteSpawnHandler)
  r.delete('/admin/sites/:site_id', authMiddleware, adminMiddleware, adminSiteDeleteHandler)
  r.post('/admin/expedition/event/:site_event_id/resolve', authMiddleware, adminMiddleware, adminExpeditionResolveHandler)
  r.get('/admin/world-event', authMiddleware, adminMiddleware, adminWorldEventsListHandler)
  r.post('/admin/world-event', authMiddleware, adminMiddleware, adminWorldEventCreateHandler)
  r.get('/admin/world-event/horde-preview', authMiddleware, adminMiddleware, adminWorldEventHordePreviewHandler)
  r.put('/admin/world-event/scheduler', authMiddleware, adminMiddleware, adminWorldEventSchedulerHandler)
  r.post('/admin/world-event/:world_event_id/start-now', authMiddleware, adminMiddleware, adminWorldEventStartNowHandler)
  r.post('/admin/world-event/:world_event_id/end-now', authMiddleware, adminMiddleware, adminWorldEventEndNowHandler)
  r.post('/admin/world-event/:world_event_id/cancel', authMiddleware, adminMiddleware, adminWorldEventCancelHandler)
  r.get('/admin/relics', authMiddleware, adminMiddleware, adminRelicsListHandler)
  r.post('/admin/relics/:copy_id/release', authMiddleware, adminMiddleware, adminRelicReleaseHandler)
  r.post('/admin/relics/:copy_id/assign', authMiddleware, adminMiddleware, adminRelicAssignHandler)
  r.post('/admin/relics/:copy_id/reset', authMiddleware, adminMiddleware, adminRelicResetHandler)
  r.post('/admin/relics/:copy_id/awaken', authMiddleware, adminMiddleware, adminRelicAwakenHandler)
  r.get('/admin/guilds', authMiddleware, adminMiddleware, adminGuildsListHandler)
  r.post('/admin/guilds/player/:player_id/reset-cooldown', authMiddleware, adminMiddleware, adminGuildResetCooldownHandler)
  r.post('/admin/guilds/player/:player_id/clear-strikes', authMiddleware, adminMiddleware, adminGuildClearStrikesHandler)
  r.post('/admin/guilds/job/:job_id/fail', authMiddleware, adminMiddleware, adminGuildJobHandler('fail'))
  r.post('/admin/guilds/job/:job_id/refund', authMiddleware, adminMiddleware, adminGuildJobHandler('refund'))
  r.get('/admin/bug-reports', authMiddleware, adminMiddleware, adminBugReportsListHandler)
  r.get('/admin/bug-reports/:report_id', authMiddleware, adminMiddleware, adminBugReportGetHandler)
  r.post('/admin/bug-reports/:report_id/close', authMiddleware, adminMiddleware, adminBugReportCloseHandler)
  r.post('/admin/bug-reports/:report_id/reopen', authMiddleware, adminMiddleware, adminBugReportReopenHandler)

  return r
}
