import {
  BuildingGetDataResponse,
  BuildingListDataResponse,
  CityGetDataResponse,
  CommunicationGetReportDataResponse,
  CommunicationListReportDataResponse,
  OutpostGetDataResponse,
  TechnologyGetDataResponse,
  TechnologyListDataResponse,
  TroopGetDataResponse,
  TroopGetMovementDataResponse,
  TroopListDataResponse,
  TroopListMovementDataResponse,
} from '@eoneom/api-client'

export type City = CityGetDataResponse

export type Building = BuildingGetDataResponse
export type BuildingItem = BuildingListDataResponse['buildings'][number]
export type BuildingUpgradeQueueItem = BuildingListDataResponse['upgrade_queue'][number]

export type Technology = TechnologyGetDataResponse
export type TechnologyItem = TechnologyListDataResponse['technologies'][number]
export type TechnologyResearchQueueItem = TechnologyListDataResponse['research_queue'][number]

export type Troop = TroopGetDataResponse
export type TroopItem = TroopListDataResponse['troops'][number]

export type Movement = TroopGetMovementDataResponse
export type MovementItem = TroopListMovementDataResponse['movements'][number]

export type Report = CommunicationGetReportDataResponse
export type ReportItem = CommunicationListReportDataResponse['reports'][number]

export type Outpost = OutpostGetDataResponse
