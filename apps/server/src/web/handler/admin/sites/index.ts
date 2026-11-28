import {
  NextFunction, Request, Response
} from 'express'
import {
  AdminExpeditionResolveResponse,
  AdminSiteDeleteResponse,
  AdminSiteSpawnResponse,
  AdminSitesResponse,
} from '@eoneom/api-client/src/endpoints/admin/sites'
import { adminDeleteSite } from '#app/command/site/admin'
import { spawnSite } from '#app/command/site/spawn'
import { resolveSiteEvent } from '#app/command/expedition/resolve'
import { listAdminSites } from '#app/query/expedition/admin'
import { ExpeditionError } from '#core/expedition/error'
import type { SiteTier } from '#core/site/constant/rules'
import { isSiteTypeCode } from '#core/site/constant/type'
import { SiteError } from '#core/site/error'
import { isId } from '#shared/identification'
import { now } from '#shared/time'

/** `GET /admin/sites` (slice 049). */
export const adminSitesListHandler = async (
  _req: Request,
  res: Response<AdminSitesResponse>,
  next: NextFunction
) => {
  try {
    return res.json({
      status: 'ok',
      data: await listAdminSites(),
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/sites/spawn` `{ type?, x?, y?, tier? }` (slice 049): one public site, random when omitted. */
export const adminSiteSpawnHandler = async (
  req: Request,
  res: Response<AdminSiteSpawnResponse>,
  next: NextFunction
) => {
  try {
    const {
      type, x, y, tier 
    } = req.body ?? {}
    if (type !== undefined && !isSiteTypeCode(type)) {
      throw new Error(SiteError.INVALID_TYPE)
    }
    const has_coordinates = Number.isInteger(x) && Number.isInteger(y)
    const sites = await spawnSite({
      type,
      count: 1,
      tier: [
        1,
        2,
        3,
      ].includes(tier) ? tier as SiteTier : undefined,
      coordinates: has_coordinates
        ? {
          x,
          y,
        }
        : undefined,
      at: now(),
    })
    if (sites.length === 0) {
      throw new Error(SiteError.NO_FREE_CELL)
    }
    return res.json({
      status: 'ok',
      data: { site_ids: sites.map(site => site.id) },
    })
  } catch (err) {
    next(err)
  }
}

/** `DELETE /admin/sites/:site_id` (slice 049). */
export const adminSiteDeleteHandler = async (
  req: Request,
  res: Response<AdminSiteDeleteResponse>,
  next: NextFunction
) => {
  try {
    const site_id = String(req.params.site_id ?? '')
    if (!isId(site_id)) {
      throw new Error(SiteError.NOT_FOUND)
    }
    return res.json({
      status: 'ok',
      data: {
        resolved_events: await adminDeleteSite({
          site_id,
          at: now(),
        }),
      },
    })
  } catch (err) {
    next(err)
  }
}

/** `POST /admin/expedition/event/:site_event_id/resolve` `{ choice_id? }` (slice 049): resolves now, for support. */
export const adminExpeditionResolveHandler = async (
  req: Request,
  res: Response<AdminExpeditionResolveResponse>,
  next: NextFunction
) => {
  try {
    const site_event_id = String(req.params.site_event_id ?? '')
    if (!isId(site_event_id)) {
      throw new Error(ExpeditionError.EVENT_NOT_FOUND)
    }
    const choice_id = typeof req.body?.choice_id === 'string' ? req.body.choice_id : null
    const { report_id } = await resolveSiteEvent({
      site_event_id,
      choice_id,
      by: choice_id ? 'player' : 'timeout',
      at: now(),
    })
    return res.json({
      status: 'ok',
      data: { report_id },
    })
  } catch (err) {
    next(err)
  }
}
