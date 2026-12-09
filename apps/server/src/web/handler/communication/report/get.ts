import { RequestError } from '@eoneom/api-client'
import {
  NextFunction,
  Request,
  Response
} from 'express'
import {
  CommunicationGetReportDataResponse,
  CommunicationGetReportResponse
} from '@eoneom/api-client/src/endpoints/communication/report/get'
import { getPlayerIdFromContext } from '#web/helpers'
import {
  CommunicationGetReportQuery,
  CommunicationGetReportQueryResponse
} from '#query/communication/report/get'

export const communicationGetReportHandler = async (
  req: Request<{ report_id: string }>,
  res: Response<CommunicationGetReportResponse>,
  next: NextFunction
) => {
  const report_id = req.params.report_id
  if (!report_id) {
    return res.status(400).json({
      status: 'nok',
      error_code: RequestError.REPORT_ID_NOT_FOUND
    })
  }

  try {
    const player_id = getPlayerIdFromContext(res)
    const result = await new CommunicationGetReportQuery().run({
      player_id,
      report_id
    })
    const response = response_mapper(result)

    return res.json({
      status: 'ok',
      data: response
    })
  } catch (err) {
    next(err)
  }
}

const response_mapper = ({
  report,
  battle,
  battle_players,
  reinforcement,
  spy,
  spy_detected,
  trade,
  expedition,
  relic,
  world_event,
  caravan,
  guild,
  delivery,
  terraform,
  map,
  contact,
  territory_passage,
  territory_post,
  interception,
  rebase,
  occupation,
  occupation_sabotage,
  upkeep,
}: CommunicationGetReportQueryResponse): CommunicationGetReportDataResponse => {
  const report_response: CommunicationGetReportDataResponse = {
    id: report.id,
    type: report.type,
    destination: report.destination,
    origin: report.origin,
    recorded_at: report.recorded_at,
    was_read: report.was_read,
    troops: report.troops.map(troop => ({
      code:troop.code,
      count: troop.count
    })),
    resources: {
      plastic: report.resources.plastic,
      mushroom: report.resources.mushroom,
      plasma: report.resources.plasma,
      water: report.resources.water,
    },
    remaining_resources: {
      plastic: report.remaining_resources.plastic,
      mushroom: report.remaining_resources.mushroom,
      plasma: report.remaining_resources.plasma,
      water: report.remaining_resources.water,
    },
    battle,
    battle_players,
    reinforcement,
    spy,
    spy_detected,
    trade,
    expedition: expedition as CommunicationGetReportDataResponse['expedition'],
    ...(relic ? { relic: relic as CommunicationGetReportDataResponse['relic'] } : {}),
    ...(world_event ? { world_event: world_event as CommunicationGetReportDataResponse['world_event'] } : {}),
    ...(caravan ? { caravan: caravan as CommunicationGetReportDataResponse['caravan'] } : {}),
    ...(guild ? { guild } : {}),
    ...(delivery ? { delivery } : {}),
    ...(terraform ? { terraform } : {}),
    ...(map ? { map } : {}),
    ...(contact ? { contact } : {}),
    ...(territory_passage ? { territory_passage } : {}),
    ...(territory_post ? { territory_post } : {}),
    ...(interception ? { interception } : {}),
    ...(rebase ? { rebase } : {}),
    ...(occupation ? { occupation } : {}),
    ...(occupation_sabotage ? { occupation_sabotage } : {}),
    ...(upkeep ? { upkeep } : {}),
  }

  return report_response
}
