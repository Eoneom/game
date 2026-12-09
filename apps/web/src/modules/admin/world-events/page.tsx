import React, { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { radioError, radioInfo } from '#ui/radio/store'
import { SCHEDULED_WORLD_EVENT_CODES, type AdminWorldEvent, type AdminWorldEventCreateRequest, type GenericResponse } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { translateError } from '#helpers/error-translations'
import { formatDate } from '#admin/format'
import { formatCoordinates } from '#helpers/coordinates'
import { Button } from '#ui/button'
import { WORLD_EVENT_NAMES, formatPercent } from '#world-event/translations'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const STATUS_LABELS: Record<AdminWorldEvent['status'], string> = {
  scheduled: 'Planifié',
  announced: 'Annoncé',
  active: 'En cours',
  finished: 'Terminé',
  cancelled: 'Annulé',
}

const STORY_CODES = [ 'story_first_ruins', 'story_emergency_broadcast', 'story_ash_bells', 'story_resonance', 'story_gaze' ]

const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta align-top'
const adminWorldEventKeys = [ 'admin', 'world-events' ] as const
const DAY_MS = 24 * 60 * 60 * 1000

const toNumber = (value: string): number | undefined => value.trim() === '' ? undefined : Number(value)

/** Create form (slice 053): any code, start, duration, lead, region or point, difficulty, resource; `force` skips the overlap rules. */
const CreateForm: React.FC<{ onCreate: (body: AdminWorldEventCreateRequest) => void, pending: boolean }> = ({ onCreate, pending }) => {
  const [ code, setCode ] = useState<string>('ash_night')
  const [ startsIn, setStartsIn ] = useState('')
  const [ duration, setDuration ] = useState('')
  const [ lead, setLead ] = useState('')
  const [ x, setX ] = useState('')
  const [ y, setY ] = useState('')
  const [ radius, setRadius ] = useState('')
  const [ difficulty, setDifficulty ] = useState('')
  const [ resource, setResource ] = useState('')
  const [ heading, setHeading ] = useState('')
  const [ speed, setSpeed ] = useState('')
  const [ force, setForce ] = useState(false)
  const field = 'space-y-1'

  const submit = () => {
    const cx = toNumber(x)
    const cy = toNumber(y)
    const r = toNumber(radius)
    const starts = toNumber(startsIn)
    const driftHeading = toNumber(heading)
    const driftSpeed = toNumber(speed)
    const body: AdminWorldEventCreateRequest = {
      code,
      ...(starts !== undefined ? { starts_at: Date.now() + starts * 60_000 } : {}),
      ...(toNumber(duration) !== undefined ? { duration_minutes: toNumber(duration) } : {}),
      ...(toNumber(lead) !== undefined ? { announce_lead_minutes: toNumber(lead) } : {}),
      ...(cx !== undefined && cy !== undefined && r !== undefined ? { region: { center: { x: cx, y: cy }, radius: r } } : {}),
      ...(cx !== undefined && cy !== undefined && r === undefined ? { point: { x: cx, y: cy } } : {}),
      params: {
        ...(toNumber(difficulty) !== undefined ? { difficulty: toNumber(difficulty) } : {}),
        ...(resource ? { resource } : {}),
      },
      ...(driftHeading !== undefined || driftSpeed !== undefined
        ? { drift: { ...(driftHeading !== undefined ? { heading: driftHeading } : {}), ...(driftSpeed !== undefined ? { speed: driftSpeed } : {}) } }
        : {}),
      ...(force ? { force: true } : {}),
    }
    if (window.confirm(`Créer l'événement « ${WORLD_EVENT_NAMES[code] ?? code} » ?`)) onCreate(body)
  }

  return (
    <form className="grid grid-cols-2 gap-3 md:grid-cols-4" onSubmit={event => { event.preventDefault(); submit() }}>
      <div className={field}>
        <label htmlFor="we-code" className="field-label">Événement</label>
        <span className="block w-56">
          <select id="we-code" className="field-input" value={code} onChange={event => setCode(event.target.value)}>
            {SCHEDULED_WORLD_EVENT_CODES.map(entry => <option key={entry} value={entry}>{WORLD_EVENT_NAMES[entry]}</option>)}
            {STORY_CODES.map(entry => <option key={entry} value={entry}>Chroniques — {entry}</option>)}
          </select>
        </span>
      </div>
      <div className={field}>
        <label htmlFor="we-starts" className="field-label">Début dans (min)</label>
        <input id="we-starts" className="field-input" inputMode="numeric" value={startsIn} onChange={event => setStartsIn(event.target.value)} placeholder="annonce par défaut" />
      </div>
      <div className={field}>
        <label htmlFor="we-duration" className="field-label">Durée (min, temps réel)</label>
        <input id="we-duration" className="field-input" inputMode="numeric" value={duration} onChange={event => setDuration(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-lead" className="field-label">Annonce (min avant)</label>
        <input id="we-lead" className="field-input" inputMode="numeric" value={lead} onChange={event => setLead(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-x" className="field-label">X</label>
        <input id="we-x" className="field-input" inputMode="numeric" value={x} onChange={event => setX(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-y" className="field-label">Y</label>
        <input id="we-y" className="field-input" inputMode="numeric" value={y} onChange={event => setY(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-radius" className="field-label">Rayon (région, 2–15)</label>
        <input id="we-radius" className="field-input" inputMode="numeric" value={radius} onChange={event => setRadius(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-heading" className="field-label">Cap (°, tempête ou brume)</label>
        <input id="we-heading" className="field-input" inputMode="decimal" value={heading} onChange={event => setHeading(event.target.value)} placeholder="meilleur cap" />
      </div>
      <div className={field}>
        <label htmlFor="we-speed" className="field-label">Vitesse (cases/h, 0–20)</label>
        <input id="we-speed" className="field-input" inputMode="decimal" value={speed} onChange={event => setSpeed(event.target.value)} placeholder="0 = immobile" />
      </div>
      <div className={field}>
        <label htmlFor="we-difficulty" className="field-label">Difficulté (0,25–3)</label>
        <input id="we-difficulty" className="field-input" inputMode="decimal" value={difficulty} onChange={event => setDifficulty(event.target.value)} />
      </div>
      <div className={field}>
        <label htmlFor="we-resource" className="field-label">Ressource (caravane)</label>
        <span className="block w-48">
          <select id="we-resource" className="field-input" value={resource} onChange={event => setResource(event.target.value)}>
            <option value="">Au hasard</option>
            <option value="plastic">Plastique</option>
            <option value="mushroom">Champignons</option>
            <option value="plasma">Plasma</option>
          </select>
        </span>
      </div>
      <label className="flex items-center gap-2 text-meta text-ink">
        <input type="checkbox" checked={force} onChange={event => setForce(event.target.checked)} /> Ignorer les chevauchements
      </label>
      <div className="col-span-full">
        <Button type="submit" disabled={pending}>Créer</Button>
      </div>
    </form>
  )
}

/** « Événements mondiaux » on the operator console (slice 053): calendar, live horde stats, create and controls. */
export const AdminWorldEventsPage: React.FC = () => {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const [ difficulty, setDifficulty ] = useState('1')
  const { data, isPending } = useQuery({
    queryKey: adminWorldEventKeys,
    queryFn: async () => unwrap(await client.admin.getWorldEvents(token ?? '')),
    enabled: !!token,
    refetchInterval: 15_000,
  })
  const preview = useQuery({
    queryKey: [ ...adminWorldEventKeys, 'preview', difficulty ],
    queryFn: async () => unwrap(await client.admin.getHordePreview(token ?? '', { difficulty: Number(difficulty) || 1 })),
    enabled: !!token,
  })
  const onSuccess = (message: string) => () => {
    void queryClient.invalidateQueries({ queryKey: adminWorldEventKeys })
    void queryClient.invalidateQueries({ queryKey: [ 'world-event' ] })
    radioInfo(message)
  }
  const onError = (error: Error) => {
    radioError(translateError(error.message))
  }
  const create = useMutation({
    mutationFn: async (body: AdminWorldEventCreateRequest) => unwrap(await client.admin.createWorldEvent(token ?? '', body)),
    onSuccess: onSuccess('Événement créé'),
    onError,
  })
  const control = useMutation({
    mutationFn: async ({ world_event_id, kind }: { world_event_id: string, kind: 'start' | 'end' | 'cancel' }) => unwrap(kind === 'start'
      ? await client.admin.startWorldEventNow(token ?? '', { world_event_id })
      : kind === 'end'
        ? await client.admin.endWorldEventNow(token ?? '', { world_event_id })
        : await client.admin.cancelWorldEvent(token ?? '', { world_event_id })),
    onSuccess: onSuccess('Événement mis à jour'),
    onError,
  })
  const scheduler = useMutation({
    mutationFn: async (enabled: boolean) => unwrap(await client.admin.setWorldEventScheduler(token ?? '', { enabled })),
    onSuccess: onSuccess('Planificateur mis à jour'),
    onError,
  })

  const confirmThen = (message: string, run: () => void) => () => {
    if (window.confirm(message)) run()
  }
  const now = Date.now()
  const upcoming = (data?.events ?? []).filter(event => event.status !== 'finished' && event.status !== 'cancelled' && event.starts_at <= now + 30 * DAY_MS)

  return (
    <section className="surface-panel space-y-4 overflow-auto p-4">
      <h2 className="m-0 text-heading text-amber">Événements mondiaux</h2>
      {isPending && <p className="m-0 text-meta text-label">Chargement…</p>}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-meta text-ink">
            <span>Planificateur : <span className={data.scheduler.enabled ? 'text-terminal' : 'text-danger'}>{data.scheduler.enabled ? 'actif' : 'en pause'}</span></span>
            <span>Ancre : {formatDate(data.scheduler.anchor_at)}</span>
            <Button
              variant="ghost"
              onClick={confirmThen(data.scheduler.enabled ? 'Mettre le planificateur en pause ?' : 'Relancer le planificateur ?', () => scheduler.mutate(!data.scheduler.enabled))}
            >
              {data.scheduler.enabled ? 'Mettre en pause' : 'Relancer'}
            </Button>
          </div>
          <section aria-label="Calendrier" className="space-y-1">
            <h3 className="m-0 text-body font-semibold text-amber">Calendrier (30 jours)</h3>
            <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
              {upcoming.length === 0 ? <li className="text-label">Rien de prévu.</li> : upcoming.map(event => (
                <li key={event.id}>
                  {formatDate(event.starts_at)} → {formatDate(event.ends_at)} · {WORLD_EVENT_NAMES[event.code] ?? event.code} · {STATUS_LABELS[event.status]}
                </li>
              ))}
            </ul>
          </section>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={cellClass}>Événement</th>
                <th className={cellClass}>État</th>
                <th className={cellClass}>Annonce / début / fin</th>
                <th className={cellClass}>Lieu</th>
                <th className={cellClass}>Suivi</th>
                <th className={cellClass}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.events.map(event => (
                <tr key={event.id}>
                  <td className={cellClass}>{WORLD_EVENT_NAMES[event.code] ?? event.code}<div className="text-label">{event.source}</div></td>
                  <td className={cellClass}>{STATUS_LABELS[event.status]}</td>
                  <td className={cellClass}>
                    <div>{formatDate(event.announce_at)}</div>
                    <div>{formatDate(event.starts_at)}</div>
                    <div>{formatDate(event.ends_at)}</div>
                  </td>
                  <td className={cellClass}>
                    {event.region ? `(${event.region.center.x}, ${event.region.center.y}) r${event.region.radius}` : event.point ? `(${event.point.x}, ${event.point.y})` : '—'}
                  </td>
                  <td className={cellClass}>
                    {event.destroyed_ratio !== null ? <div>Repoussées : {formatPercent(event.destroyed_ratio)}</div> : null}
                    {Array.isArray(event.state.waves) ? <div>Vagues : {(event.state.waves as unknown[]).length}</div> : null}
                    <div>Participants : {event.participant_count}</div>
                    {event.pending_movement_count > 0 ? <div>Hordes en marche : {event.pending_movement_count}</div> : null}
                    {event.clearings.length > 0 ? (
                      <div>
                        Trouées : {event.clearings.length}
                        <ul className="m-0 list-none p-0 text-label">
                          {event.clearings.map(clearing => (
                            <li key={clearing.id}>
                              {clearing.player_name} → {clearing.target_kind === 'city' ? 'ville' : 'avant-poste'} {formatCoordinates(clearing.center)} r{clearing.radius}
                              {' · '}{formatDate(clearing.starts_at)} → {formatDate(clearing.ends_at)}
                              {' · '}{clearing.cost.plastic} / {clearing.cost.mushroom} / {clearing.cost.plasma}
                              {clearing.refunded_at !== null ? ' · remboursée' : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </td>
                  <td className={cellClass}>
                    <span className="flex flex-wrap gap-1">
                      {(event.status === 'scheduled' || event.status === 'announced') && (
                        <Button variant="ghost" onClick={confirmThen('Démarrer maintenant ?', () => control.mutate({ world_event_id: event.id, kind: 'start' }))}>Démarrer</Button>
                      )}
                      {event.status === 'active' && (
                        <Button variant="ghost" onClick={confirmThen('Terminer maintenant ? Les récompenses seront calculées sur les scores actuels.', () => control.mutate({ world_event_id: event.id, kind: 'end' }))}>Terminer</Button>
                      )}
                      {event.status !== 'finished' && event.status !== 'cancelled' && (
                        <Button variant="danger" onClick={confirmThen('Annuler cet événement ?', () => control.mutate({ world_event_id: event.id, kind: 'cancel' }))}>Annuler</Button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <section aria-label="Créer un événement" className="space-y-2">
        <h3 className="m-0 text-body font-semibold text-amber">Créer un événement</h3>
        <CreateForm onCreate={body => create.mutate(body)} pending={create.isPending} />
      </section>
      <section aria-label="Aperçu de horde" className="space-y-2">
        <h3 className="m-0 text-body font-semibold text-amber">Aperçu d&apos;une Nuit des cendres (vague 1)</h3>
        <div className="space-y-1">
          <label htmlFor="we-preview" className="field-label">Difficulté</label>
          <span className="block w-32">
            <input id="we-preview" className="field-input" inputMode="decimal" value={difficulty} onChange={event => setDifficulty(event.target.value)} />
          </span>
        </div>
        {preview.data && (
          <>
            <p className="m-0 text-meta text-ink">{preview.data.cities.length} villes ciblées · puissance totale {preview.data.total_power.toLocaleString('fr-FR')}</p>
            <ul className="m-0 list-none space-y-0.5 p-0 text-meta text-ink">
              {preview.data.cities.map(city => (
                <li key={city.city_id}>{city.player_name} — {city.name} ({city.coordinates.x}, {city.coordinates.y}) : ville {city.city_power.toLocaleString('fr-FR')}, horde {city.horde_power.toLocaleString('fr-FR')}</li>
              ))}
            </ul>
          </>
        )}
      </section>
    </section>
  )
}
