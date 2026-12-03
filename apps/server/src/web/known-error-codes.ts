import { RequestError } from '@eoneom/api-client'
import { AdminError } from '#core/admin/error'
import { AllianceError } from '#core/alliance/error'
import { AuthError } from '#core/auth/error'
import { BuildingError } from '#core/building/error'
import { BugReportError } from '#core/bug-report/error'
import { CityError } from '#core/city/error'
import { CombatError } from '#core/combat/error'
import { CommunicationError } from '#core/communication/error'
import { DefenseError } from '#core/defense/error'
import { ExchangeError } from '#core/exchange/error'
import { ExpeditionError } from '#core/expedition/error'
import { FactionError } from '#core/faction/error'
import { GuildError } from '#core/guild/error'
import { IntelError } from '#core/intel/error'
import { JournalError } from '#core/journal/error'
import { ObjectiveError } from '#core/objective/error'
import { OccupationError } from '#core/occupation/error'
import { OnboardingError } from '#core/onboarding/error'
import { OutpostError } from '#core/outpost/error'
import { PlayerError } from '#core/player/error'
import { RelicError } from '#core/relic/error'
import { RequirementError } from '#core/requirement/error'
import { ResourceStockError } from '#core/resources/resource-stock/error'
import { RouteError } from '#core/route/error'
import { SiteError } from '#core/site/error'
import { TechnologyError } from '#core/technology/error'
import { TerraformError } from '#core/terraform/error'
import { TerritoryError } from '#core/territory/error'
import { TroopError } from '#core/troop/error'
import { FieldPostError } from '#core/troop/post/error'
import { InterceptError } from '#core/troop/interception/error'
import { WorldError } from '#core/world/error'
import { WorldEventError } from '#core/world-event/error'
import { WreckageError } from '#core/wreckage/error'

/**
 * Every registered domain error code (slice 062): the error middleware sends these to the client as they are; any other
 * error message becomes `internal:error`. A new error enum must be added here.
 */
const KNOWN_ERROR_ENUMS: Record<string, string>[] = [
  RequestError,
  AdminError,
  AllianceError,
  AuthError,
  BuildingError,
  BugReportError,
  CityError,
  CombatError,
  CommunicationError,
  DefenseError,
  ExchangeError,
  ExpeditionError,
  FactionError,
  GuildError,
  IntelError,
  JournalError,
  ObjectiveError,
  OccupationError,
  OnboardingError,
  OutpostError,
  PlayerError,
  RelicError,
  RequirementError,
  ResourceStockError,
  RouteError,
  SiteError,
  TechnologyError,
  TerraformError,
  TerritoryError,
  TroopError,
  FieldPostError,
  InterceptError,
  WorldError,
  WorldEventError,
  WreckageError,
]

export const KNOWN_ERROR_CODES: ReadonlySet<string> = new Set(KNOWN_ERROR_ENUMS.flatMap(error_enum => Object.values(error_enum)))

export const isKnownErrorCode = (code: unknown): code is string => typeof code === 'string' && KNOWN_ERROR_CODES.has(code)
