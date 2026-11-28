import { Factory } from '#adapter/factory'
import type {
  RelicCatalogueEntry,
  RelicCityView,
  RelicCopyView,
  RelicDataResponse,
} from '@eoneom/api-client/src/endpoints/relic/shared'
import {
  buildCopyView,
  buildPowerViews,
  knownPowers,
} from '#app/query/relic/view'
import { BuildingCode } from '#core/building/constant/code'
import type { RelicCode } from '#core/journal/constant/arc'
import {
  RELIC_AWAKEN_COST,
  RELIC_AWAKEN_SECONDS,
  RELIC_COPIES_PER_WORLD,
  RELIC_HOLD_LIMIT,
  RELIC_STUDY_COST,
  RELIC_TRANSFER_COOLDOWN_S,
  RELIQUARY_AWAKEN_LEVEL,
  RELIQUARY_MAX_LEVEL,
  RELIQUARY_REBUILD_LEVEL,
  RELIQUARY_STUDY_LEVEL,
} from '#core/relic/constant/rules'
import { RelicError } from '#core/relic/error'
import { RelicService } from '#core/relic/service'
import type { Coordinates } from '#core/world/value/coordinates'

const loadCities = async (player_id: string): Promise<RelicCityView[]> => {
  const repository = Factory.getRepository()
  const cities = await repository.city.list({ player_id })
  return Promise.all(cities.map(async city => {
    const [
      cell,
      reliquary_level,
    ] = await Promise.all([
      repository.cell.getById(city.cell_id),
      repository.building.getLevel({
        city_id: city.id,
        code: BuildingCode.RELIQUARY,
      }),
    ])
    return {
      id: city.id,
      name: city.name,
      coordinates: cell.coordinates,
      reliquary_level,
      theft_protection: RelicService.theftProtection(reliquary_level),
    }
  }))
}

/** City names for copies in transit or in cities the viewer no longer owns. */
const cityLookup = async (ids: string[], known: RelicCityView[]): Promise<Map<string, { id: string, name: string, coordinates: Coordinates }>> => {
  const repository = Factory.getRepository()
  const map = new Map(known.map(city => [
    city.id,
    {
      id: city.id,
      name: city.name,
      coordinates: city.coordinates,
    },
  ]))
  for (const city_id of ids) {
    if (map.has(city_id)) {
      continue
    }
    try {
      const city = await repository.city.get(city_id)
      const cell = await repository.cell.getById(city.cell_id)
      map.set(city_id, {
        id: city.id,
        name: city.name,
        coordinates: cell.coordinates,
      })
    } catch {
      // The city is gone: the copy is listed without it.
    }
  }
  return map
}

/**
 * `GET /relic` (slice 050): the viewer's copies (any state but unclaimed), the catalogue of relics they know of (chain
 * started, held now or before, seen in a spy report) with the powers they know, their limits and their cities.
 */
export async function getRelicOverview({
  player_id,
  at,
}: {
  player_id: string
  at: number
}): Promise<RelicDataResponse> {
  const repository = Factory.getRepository()
  const content = Factory.getRelicContent()
  const exploration = Factory.getExplorationContent()
  const [
    copies,
    all_copies,
    knowledge,
    seen,
    chains,
    live_effects,
    studies,
    cities,
  ] = await Promise.all([
    repository.relic.listByPlayer({ player_id }),
    repository.relic.listCopies(),
    repository.relic.listKnowledge({ player_id }),
    repository.relic.listSeen({ player_id }),
    repository.journal.listChainProgress({ player_id }),
    repository.relic.listLiveEffects({
      player_id,
      at,
    }),
    repository.relic.listStudies(),
    loadCities(player_id),
  ])
  const lookup = await cityLookup(copies.flatMap(copy => [
    copy.city_id,
    copy.transit_to_city_id,
  ]).filter((city_id): city_id is string => Boolean(city_id)), cities)

  const copy_views = copies
    .map(copy => buildCopyView(copy, {
      knowledge,
      live_effects,
      studies: studies.filter(study => study.player_id === player_id),
      cities: lookup,
      at,
    }))
    .filter((view): view is RelicCopyView => view !== null)

  const seen_set = new Set<RelicCode>(seen)
  const catalogue: RelicCatalogueEntry[] = content.relics
    .filter(relic => seen_set.has(relic.code) || chains.some(row => row.chain_id === relic.chain) || copies.some(copy => copy.relic_code === relic.code))
    .map(relic => {
      const progress = chains.find(row => row.chain_id === relic.chain)
      const chain = exploration.chains.get(relic.chain)
      const total = chain?.steps.length ?? 0
      const copies_available = all_copies.filter(copy => copy.relic_code === relic.code && copy.state === 'unclaimed').length
      const hold = RelicService.canHold(copies, relic.code)
      const blocked_reason = progress?.status !== 'completed'
        ? RelicError.CHAIN_NOT_COMPLETED
        : hold === 'already_held'
          ? RelicError.ALREADY_HELD
          : hold === 'limit_reached'
            ? RelicError.HOLD_LIMIT_REACHED
            : copies_available === 0
              ? RelicError.NO_COPY_LEFT
              : null
      return {
        code: relic.code,
        name: relic.name,
        flavour: relic.flavour,
        faction_flavour: relic.faction_flavour,
        acquisition: relic.acquisition,
        chain: {
          id: relic.chain,
          title: chain?.title ?? relic.name,
          status: progress?.status ?? 'not_started',
          step: progress?.step ?? 0,
          total,
        },
        copies_available,
        copies_total: RELIC_COPIES_PER_WORLD,
        starts_dormant: relic.starts_dormant,
        powers: buildPowerViews(relic, knownPowers(knowledge, relic.code)),
        rebuild: relic.acquisition === 'rebuild' && relic.rebuild
          ? {
            cost: { ...relic.rebuild.cost },
            duration_s: relic.rebuild.duration_s,
            available: blocked_reason === null,
            blocked_reason,
          }
          : null,
      }
    })

  return {
    copies: copy_views,
    catalogue,
    limits: {
      held: copies.length,
      max: RELIC_HOLD_LIMIT,
    },
    cities,
    rules: {
      study_cost: { ...RELIC_STUDY_COST },
      awaken_cost: { ...RELIC_AWAKEN_COST },
      study_level: RELIQUARY_STUDY_LEVEL,
      rebuild_level: RELIQUARY_REBUILD_LEVEL,
      awaken_level: RELIQUARY_AWAKEN_LEVEL,
      awaken_duration_ms: RelicService.scaledMs(RELIC_AWAKEN_SECONDS),
      study_duration_ms: Array.from({ length: RELIQUARY_MAX_LEVEL + 1 }, (_, level) => RelicService.studyDurationMs(Math.max(level, RELIQUARY_STUDY_LEVEL))),
      transfer_cooldown_ms: RelicService.scaledMs(RELIC_TRANSFER_COOLDOWN_S),
    },
  }
}

/** The updated view of one copy after a command; `null` once it left the viewer (cancelled rebuild). */
export async function getRelicCopyView({
  player_id,
  copy_id,
  at,
}: {
  player_id: string
  copy_id: string
  at: number
}): Promise<RelicCopyView | null> {
  const overview = await getRelicOverview({
    player_id,
    at,
  })
  return overview.copies.find(copy => copy.id === copy_id) ?? null
}
