import React, { useMemo } from 'react'
import classNames from 'classnames'
import { useSearch } from '@tanstack/react-router'
import { MovementAction, type WorldEventView } from '@eoneom/api-client'

import { useListCities } from '#city/hooks'
import { useListOutposts } from '#outpost/hooks'
import { useLocation } from '#location/context'
import { useNow } from '#hook/now'
import { cellKey, useWorldExploration } from '#map/hooks'
import { movementSendPath, usePathNavigate, type MovementOrigin } from '#movement/navigation'
import { Button } from '#ui/button'
import { CoordinatesLink, useShowOnMap } from '#ui/coordinates-link'
import { GameTime } from '#ui/game-time'
import { LinkifiedText } from '#ui/linkified-text'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceList } from '#ui/resource/resource-list'
import { useClearingOptions, useHordeDetail, useMeteorologyLevel, useWorldEvents } from '#world-event/hooks'
import { driftLine, formatWindow, settlementWindows } from '#world-event/drift'
import { ClearingDialog } from '#world-event/clearing-dialog'
import { parseSeedSearch, seedLink } from '#world-event/seed-search'
import {
  CARAVAN_RESOURCE_NAMES,
  HORDE_TIER_LABELS,
  WORLD_EVENT_COPY,
  WORLD_EVENT_STATUS_LABELS,
  WAVE_RESULT_LABELS,
  effectLines,
  formatClockCountdown,
  formatCountdown,
  formatPercent,
  isSeedableEvent,
  untilText,
  worldEventName,
} from '#world-event/translations'
import { formatInteger } from '#helpers/number'

const KIND_GLYPHS: Record<WorldEventView['kind'], string> = {
  horde: '🜂',
  environment: '☢',
  opportunity: '◆',
  story: '✦',
}

/** The Embellies have their own glyph (slice 076). */
const CODE_GLYPHS: Record<string, string> = {
  fertile_rain: '☂',
  clear_sky: '☀',
  tailwind: '≋',
}

/** The city links act from: the current one, else the first city. */
const useEventOrigin = (): MovementOrigin | null => {
  const { cityId } = useLocation()
  const { data } = useListCities()
  const id = cityId ?? data?.cities[0]?.id
  return id ? { kind: 'city', id } : null
}

const StatusChip: React.FC<{ status: WorldEventView['status'] }> = ({ status }) => (
  <span className={classNames(
    'rounded-sm border px-1.5 py-0.5 text-caption uppercase tracking-wider',
    status === 'active' ? 'border-danger text-danger' : 'border-edge text-label'
  )}>
    {WORLD_EVENT_STATUS_LABELS[status]}
  </span>
)

/** Server ratio bar with the tier marks at 40 / 60 / 80 %. */
const HordeRatioBar: React.FC<{ ratio: number, tier: number }> = ({ ratio, tier }) => (
  <div className="space-y-1">
    <div className="flex items-baseline justify-between text-meta">
      <span className="text-label">{WORLD_EVENT_COPY.ratio}</span>
      <span className="text-amber">{formatPercent(ratio)} · palier {HORDE_TIER_LABELS[tier as 0 | 1 | 2 | 3]}</span>
    </div>
    <div
      role="progressbar"
      aria-label={WORLD_EVENT_COPY.ratio}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      className="relative h-2 overflow-hidden rounded-sm border border-rust/50 bg-chrome-2"
    >
      <div className="h-full bg-copper" style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
      {[ 40, 60, 80 ].map(mark => (
        <span key={mark} aria-hidden className="absolute top-0 h-full w-px bg-amber/70" style={{ left: `${mark}%` }} />
      ))}
    </div>
  </div>
)

const WAVE_GLYPH: Record<'held' | 'lost' | 'pending', string> = { held: '✓', lost: '✗', pending: '…' }
const WAVE_CLASS: Record<'held' | 'lost' | 'pending', string> = { held: 'text-terminal', lost: 'text-danger', pending: 'text-label' }

const HordeSection: React.FC<{ event: WorldEventView, origin: MovementOrigin | null, now: number }> = ({ event, origin, now }) => {
  const navigate = usePathNavigate()
  const { data: detail } = useHordeDetail(event.id)
  const horde = event.horde
  return (
    <div className="space-y-3">
      {horde?.next_wave_at ? (
        <p className="m-0 text-body text-ink">
          Prochaine vague ({Math.min(horde.wave + 1, horde.wave_count)}/{horde.wave_count}) dans{' '}
          <span className="font-semibold text-amber" aria-live="off">{formatClockCountdown(horde.next_wave_at - now)}</span>
        </p>
      ) : null}
      {horde ? <HordeRatioBar ratio={horde.destroyed_ratio} tier={horde.tier} /> : null}
      {detail ? (
        <>
          <p className="m-0 text-meta text-ink">
            Score : <span className="text-amber">{formatInteger(detail.me.score)}</span>
            {detail.me.rank ? ` · rang ${detail.me.rank}` : ''} · vagues tenues {detail.me.waves_held}, perdues {detail.me.waves_lost}
          </p>
          <section aria-label={WORLD_EVENT_COPY.myCities} className="space-y-1">
            <h4 className="m-0 text-body font-semibold text-amber">{WORLD_EVENT_COPY.myCities}</h4>
            <table className="w-full text-meta">
              <thead>
                <tr className="text-left text-label">
                  <th className="font-normal">Ville</th>
                  <th className="font-normal">Puissance</th>
                  <th className="font-normal">Prochaine vague</th>
                  <th className="font-normal">Vagues</th>
                </tr>
              </thead>
              <tbody>
                {detail.my_cities.map(city => (
                  <tr key={city.city_id} className="text-ink">
                    <td>{city.name} <CoordinatesLink coordinates={city.coordinates} /></td>
                    <td>{formatInteger(city.city_power)}</td>
                    <td>{city.next_wave_power ? formatInteger(city.next_wave_power) : '—'}</td>
                    <td className="space-x-1">
                      {city.waves.map(wave => wave.result === null ? (
                        <span key={wave.wave} role="img" className="text-muted" aria-label={`Vague ${wave.wave} à venir`}>·</span>
                      ) : wave.report_id ? (
                        <button
                          key={wave.wave}
                          type="button"
                          className={classNames('cursor-pointer', WAVE_CLASS[wave.result])}
                          aria-label={`Vague ${wave.wave} : ${WAVE_RESULT_LABELS[wave.result]}, voir le rapport`}
                          onClick={() => navigate({ to: '/inbox/report', search: { report_id: wave.report_id } })}
                        >
                          {WAVE_GLYPH[wave.result]}
                        </button>
                      ) : (
                        <span key={wave.wave} role="img" className={WAVE_CLASS[wave.result]} aria-label={`Vague ${wave.wave} ${WAVE_RESULT_LABELS[wave.result]}`}>{WAVE_GLYPH[wave.result]}</span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {detail.alliance_cities.length > 0 ? (
            <section aria-label={WORLD_EVENT_COPY.alliance} className="space-y-1">
              <h4 className="m-0 text-body font-semibold text-amber">{WORLD_EVENT_COPY.alliance}</h4>
              <ul className="m-0 list-none space-y-1 p-0 text-meta">
                {detail.alliance_cities.map(city => (
                  <li key={city.city_id} className="flex flex-wrap items-center justify-between gap-2 text-ink">
                    <span>
                      {city.player_name} — {city.name} <CoordinatesLink coordinates={city.coordinates} />
                      {' · '}
                      <span className={city.next_wave_power > city.city_power ? 'text-danger' : 'text-label'}>
                        vague {formatInteger(city.next_wave_power)} / défense {formatInteger(city.city_power)}
                      </span>
                    </span>
                    {origin ? (
                      <Button
                        variant="ghost"
                        onClick={() => navigate({ to: movementSendPath(origin), search: { step: 'ordre', x: city.coordinates.x, y: city.coordinates.y, action: MovementAction.REINFORCE } })}
                      >
                        {WORLD_EVENT_COPY.reinforce}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="grid grid-cols-1 gap-3 @[48rem]:grid-cols-2">
            <section aria-label={WORLD_EVENT_COPY.topPlayers}>
              <h4 className="m-0 text-body font-semibold text-amber">{WORLD_EVENT_COPY.topPlayers}</h4>
              <ol className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
                {detail.top.map(entry => (
                  <li key={entry.rank}>
                    {entry.rank}. {entry.alliance_tag ? `[${entry.alliance_tag}] ` : ''}{entry.player_name} — {formatInteger(entry.score)}
                  </li>
                ))}
              </ol>
            </section>
            <section aria-label={WORLD_EVENT_COPY.topAlliances}>
              <h4 className="m-0 text-body font-semibold text-amber">{WORLD_EVENT_COPY.topAlliances}</h4>
              <ol className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
                {detail.alliances.map(entry => (
                  <li key={entry.rank}>{entry.rank}. [{entry.tag}] {entry.name} — {formatInteger(entry.score)}</li>
                ))}
              </ol>
            </section>
          </div>
        </>
      ) : null}
    </div>
  )
}

const CaravanSection: React.FC<{ event: WorldEventView, origin: MovementOrigin | null }> = ({ event, origin }) => {
  const navigate = usePathNavigate()
  const caravan = event.caravan
  if (!caravan) return null
  return (
    <div className="space-y-2 text-meta text-ink">
      <p className="m-0">
        Achète {CARAVAN_RESOURCE_NAMES[caravan.resource]} à <ResourceAmount resource="water" amount={caravan.price} className="text-amber" /> le lot pour votre faction.
      </p>
      <p className="m-0">
        Lots restants : {formatInteger(caravan.remaining_lots)} / {formatInteger(caravan.total_lots)} · votre part : {formatInteger(caravan.player_remaining_lots)}
      </p>
      <p className="m-0 text-label">{WORLD_EVENT_COPY.firstComeFirstServed}</p>
      {origin && event.point && event.status === 'active' ? (
        <Button onClick={() => navigate({ to: movementSendPath(origin), search: { step: 'ordre', x: event.point?.x, y: event.point?.y, action: MovementAction.CARAVAN } })}>
          {WORLD_EVENT_COPY.sendCarriers}
        </Button>
      ) : null}
    </div>
  )
}

const ConvoySection: React.FC<{ event: WorldEventView, origin: MovementOrigin | null }> = ({ event, origin }) => {
  const navigate = usePathNavigate()
  const { data: exploration } = useWorldExploration()
  const point = event.point
  if (!point) return null
  const explored = Boolean(exploration?.has(cellKey(point)))
  const remaining = event.convoy?.remaining ?? {}
  return (
    <div className="space-y-2 text-meta text-ink">
      <p className="m-0">
        Restant : <ResourceList amounts={{ plastic: remaining.plastic ?? 0, mushroom: remaining.mushroom ?? 0, plasma: remaining.plasma ?? 0 }} zeros />
      </p>
      <p className="m-0 text-label">{WORLD_EVENT_COPY.firstComeFirstServed}</p>
      {origin && event.status === 'active' ? (
        <Button onClick={() => navigate({ to: movementSendPath(origin), search: { step: 'ordre', x: point.x, y: point.y, action: explored ? MovementAction.COLLECT : MovementAction.EXPLORE } })}>
          {explored ? WORLD_EVENT_COPY.collect : WORLD_EVENT_COPY.explore}
        </Button>
      ) : null}
    </div>
  )
}

/** The viewer's cities and outposts, named, for the drift windows (slice 071). */
const useOwnSettlements = (): { name: string, coordinates: { x: number, y: number } }[] => {
  const { data: cities } = useListCities()
  const { data: outposts } = useListOutposts()
  return useMemo(() => [
    ...(cities?.cities ?? []).map(city => ({ name: city.name, coordinates: city.coordinates })),
    ...(outposts?.outposts ?? []).map(outpost => ({ name: 'Avant-poste', coordinates: outpost.coordinates })),
  ], [ cities, outposts ])
}

/** « Passe sur vos emplacements » (slice 071): each settlement on the track with its window. */
const DriftSection: React.FC<{ event: WorldEventView, now: number }> = ({ event, now }) => {
  const settlements = useOwnSettlements()
  // The windows depend on the event and the settlements only: recomputed when either changes, not every second.
  const windows = useMemo(() => settlementWindows(event, settlements, event.starts_at), [ event, settlements ])
  const upcoming = windows.filter(entry => entry.window.to > now)
  if (upcoming.length === 0) return null
  return (
    <section aria-label="Passe sur vos emplacements" className="space-y-1">
      <h4 className="m-0 text-body font-semibold text-amber">Passe sur vos emplacements</h4>
      <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
        {upcoming.map(entry => (
          <li key={`${entry.coordinates.x}:${entry.coordinates.y}`}>
            {entry.name} <CoordinatesLink coordinates={entry.coordinates} /> {formatWindow(entry.window, now)}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** « Aube (12, 40) · rayon 2 · jusqu'à 16:40 · par Joueur [TAG] »: the open Trouées of a storm or a mist (slice 076). */
const ClearingsSection: React.FC<{ event: WorldEventView, now: number }> = ({ event, now }) => {
  const open = (event.clearings ?? []).filter(clearing => clearing.ends_at > now)
  if (open.length === 0) return null
  return (
    <section aria-label={WORLD_EVENT_COPY.clearings} className="space-y-1">
      <h4 className="m-0 text-body font-semibold text-amber">{WORLD_EVENT_COPY.clearings}</h4>
      <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
        {open.map(clearing => (
          <li key={clearing.id}>
            <CoordinatesLink coordinates={clearing.center} /> · rayon {clearing.radius} · {untilText(clearing.ends_at, now)} · par{' '}
            {clearing.mine ? 'vous' : `${clearing.player_name}${clearing.alliance_tag ? ` [${clearing.alliance_tag}]` : ''}`}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** « Ensemencer »: shown with Météorologie and at least one place to protect from the current city (slice 076). */
const SeedButton: React.FC<{ event: WorldEventView, origin: MovementOrigin | null }> = ({ event, origin }) => {
  const navigate = usePathNavigate()
  const meteorology = useMeteorologyLevel()
  const open = isSeedableEvent(event) && (event.status === 'announced' || event.status === 'active')
  const { data: options } = useClearingOptions(open && meteorology >= 1 ? event.id : null, origin?.kind === 'city' ? origin.id : null)
  if (!open || meteorology < 1 || !options?.targets.length) return null
  return (
    <div>
      <Button variant="ghost" onClick={() => navigate(seedLink(event.id))}>{WORLD_EVENT_COPY.seed}</Button>
    </div>
  )
}

/** One event card of « En cours et à venir » or « Chroniques ». */
const WorldEventCard: React.FC<{ event: WorldEventView, now: number, expanded?: boolean }> = ({ event, now, expanded = true }) => {
  const origin = useEventOrigin()
  const showOnMap = useShowOnMap()
  // A drifting cloud is shown where it stands now (slice 071).
  const where = event.region?.current_center ?? event.region?.center ?? event.point
  const timing: React.ReactNode = event.status === 'announced'
    ? `Début dans ${formatCountdown(event.starts_at - now)}`
    : event.status === 'active'
      ? `Fin dans ${formatCountdown(event.ends_at - now)}`
      : event.finished_at ? <>Terminé <GameTime at={event.finished_at} /></> : ''
  return (
    <li className="surface-panel flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 flex items-center gap-2 text-heading text-amber">
          <span aria-hidden>{CODE_GLYPHS[event.code] ?? KIND_GLYPHS[event.kind]}</span>
          {worldEventName(event)}
        </h3>
        <StatusChip status={event.status} />
      </div>
      {timing ? <p className="m-0 text-meta text-label">{timing}</p> : null}
      {where ? (
        <div className="flex flex-wrap items-center gap-2 text-meta text-ink">
          <span>
            {event.region
              ? <>Région de <CoordinatesLink coordinates={event.region.current_center} />, rayon {event.region.radius}</>
              : <>Lieu : <CoordinatesLink coordinates={where} /></>}
          </span>
          <Button
            variant="ghost"
            onClick={() => showOnMap(where)}
          >
            {WORLD_EVENT_COPY.viewOnMap}
          </Button>
        </div>
      ) : null}
      {driftLine(event) && event.status !== 'finished' && event.status !== 'cancelled' ? <p className="m-0 text-meta text-ink">{driftLine(event)}</p> : null}
      {expanded && event.kind === 'environment' ? <DriftSection event={event} now={now} /> : null}
      {effectLines(event).length > 0 ? (
        <ul className="m-0 list-disc space-y-0.5 pl-5 text-meta text-ink">
          {effectLines(event).map(line => <li key={line}>{line}</li>)}
        </ul>
      ) : null}
      {expanded && isSeedableEvent(event) ? <ClearingsSection event={event} now={now} /> : null}
      {expanded && isSeedableEvent(event) ? <SeedButton event={event} origin={origin} /> : null}
      {event.story ? <p className="m-0 whitespace-pre-line text-body text-ink"><LinkifiedText text={event.story.body} /></p> : null}
      {expanded && event.kind === 'horde' && event.status !== 'cancelled' ? <HordeSection event={event} origin={origin} now={now} /> : null}
      {!expanded && event.kind === 'horde' && event.horde ? <HordeRatioBar ratio={event.horde.destroyed_ratio} tier={event.horde.tier} /> : null}
      {expanded && event.code === 'merchant_caravan' ? <CaravanSection event={event} origin={origin} /> : null}
      {expanded && event.code === 'crashed_convoy' ? <ConvoySection event={event} origin={origin} /> : null}
    </li>
  )
}

/** `/events` (slice 053): current and upcoming events, then « Chroniques ». */
export const WorldEventsPage: React.FC = () => {
  const { data, isError, refetch } = useWorldEvents()
  const now = useNow(1000)
  const navigate = usePathNavigate()
  // Slice 076: `?seed=` opens the seeding dialog of a storm or a mist.
  const search = parseSeedSearch(useSearch({ strict: false }) as Record<string, unknown>)
  const seeded = search.seed ? data?.current.find(event => event.id === search.seed && isSeedableEvent(event)) : undefined
  if (seeded) {
    return (
      <ClearingDialog
        event={seeded}
        initialTarget={search.target_kind && search.target_id ? { kind: search.target_kind, id: search.target_id } : undefined}
        onClose={() => navigate({ to: '/events', search: {} })}
      />
    )
  }
  return (
    <section className="space-y-5">
      <header className="border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">{WORLD_EVENT_COPY.pageTitle}</h1>
      </header>
      {!data ? (
        isError ? (
          <p className="m-0 text-meta text-amber-dim">
            Données indisponibles.{' '}
            <button type="button" className="cursor-pointer text-amber underline" onClick={() => void refetch()}>Réessayer</button>
          </p>
        ) : <p className="m-0 text-meta text-label">Chargement…</p>
      ) : (
        <>
          <section aria-labelledby="events-current" className="space-y-2">
            <h2 id="events-current" className="m-0 text-title text-amber">{WORLD_EVENT_COPY.current}</h2>
            {data.current.length === 0 ? (
              <p className="m-0 text-meta text-label">{WORLD_EVENT_COPY.empty}</p>
            ) : (
              <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0">
                {data.current.map(event => <WorldEventCard key={event.id} event={event} now={now} />)}
              </ul>
            )}
          </section>
          <section aria-labelledby="events-chronicles" className="space-y-2">
            <h2 id="events-chronicles" className="m-0 text-title text-amber">{WORLD_EVENT_COPY.chronicles}</h2>
            {data.recent.length === 0 ? (
              <p className="m-0 text-meta text-label">{WORLD_EVENT_COPY.noChronicles}</p>
            ) : (
              <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @[48rem]:grid-cols-2">
                {data.recent.map(event => <WorldEventCard key={event.id} event={event} now={now} expanded={false} />)}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  )
}
