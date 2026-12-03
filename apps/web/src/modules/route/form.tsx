import React, { useMemo, useState } from 'react'
import {
  OutpostType,
  ROUTE_INTERVAL_MAX_MS,
  ROUTE_INTERVAL_MIN_MS,
  ROUTE_NAME_MAX_LENGTH,
  ROUTE_ORIGIN_FILL_MAX,
  ROUTE_ORIGIN_FILL_MIN,
  ROUTE_RESOURCES,
  TroopCode,
  TroopRole,
  troop_role,
  type Coordinates,
  type RouteAmounts,
  type RouteDefinitionRequest,
  type RouteEndpoint,
  type RouteItem,
  type RouteResource,
  type RouteRule,
} from '@eoneom/api-client'

import { formatDuration } from '#helpers/duration'
import { formatCoordinates } from '#helpers/coordinates'
import { useListCities } from '#city/hooks'
import { useListOutposts } from '#outpost/hooks'
import { useMyAlliance } from '#alliance/hooks'
import { useListCityTroops, useListOutpostTroops } from '#troop/hooks'
import { TroopTranslations } from '#troop/translations'
import { useMovementEstimate } from '#movement/api/estimate'
import { formatRoute } from '#movement/format'
import { Button } from '#ui/button'
import { useCreateRoute, useUpdateRoute } from '#route/hooks'
import { ResourceLabel } from '#ui/resource/resource-label'
import { amountName } from '#ui/resource/resources'
import { RouteResourceLabels, intervalMs, intervalParts, loadOf, tripsPerDay } from '#route/format'
import { formatInteger } from '#helpers/number'

/** One place a route can name, with what the selects show. */
export interface RoutePlace {
  key: string
  endpoint: RouteEndpoint
  label: string
  coordinates: Coordinates
  /** Owner of an ally's city. */
  ally?: { tag: string; name: string }
}

const endpointKey = (endpoint: RouteEndpoint): string => `${endpoint.kind}:${endpoint.id}`

/** `route:new:<kind>:<id>` prefill and edit ids (`detail=route:edit:<id>`). */
export const parseRouteEndpointKey = (value: string | undefined): RouteEndpoint | null => {
  if (!value) return null
  const [ kind, id ] = value.split(':')
  return (kind === 'city' || kind === 'outpost') && id ? { kind, id } : null
}

const distance = (a: Coordinates, b: Coordinates): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/**
 * Allowed destinations of an origin (§1): own cities, own outposts from a city only, allies' cities; never the
 * origin itself.
 */
export const destinationsFor = (origin: RoutePlace | undefined, places: { own: RoutePlace[]; allies: RoutePlace[] }): RoutePlace[] => {
  if (!origin) return []
  return [
    ...places.own.filter(place => place.key !== origin.key && (place.endpoint.kind === 'city' || origin.endpoint.kind === 'city')),
    ...places.allies,
  ]
}

/** An outpost origin goes to the nearest own city by default (§7 shortcut). */
export const defaultDestination = (origin: RoutePlace | undefined, places: { own: RoutePlace[]; allies: RoutePlace[] }): RoutePlace | undefined => {
  if (!origin) return undefined
  const cities = places.own.filter(place => place.endpoint.kind === 'city' && place.key !== origin.key)
  return [ ...cities ].sort((a, b) => distance(a.coordinates, origin.coordinates) - distance(b.coordinates, origin.coordinates))[0]
}

/** Own cities, own permanent outposts and allies' cities, from the shared caches. */
const useRoutePlaces = (): { own: RoutePlace[]; allies: RoutePlace[] } => {
  const { data: cities } = useListCities()
  const { data: outposts } = useListOutposts()
  const { data: myAlliance } = useMyAlliance()
  return useMemo(() => {
    const own: RoutePlace[] = [
      ...(cities?.cities ?? []).map(city => ({
        key: `city:${city.id}`,
        endpoint: { kind: 'city' as const, id: city.id },
        label: `${city.name} ${formatCoordinates(city.coordinates)}`,
        coordinates: city.coordinates,
      })),
      ...(outposts?.outposts ?? []).filter(outpost => outpost.type === OutpostType.PERMANENT).map(outpost => ({
        key: `outpost:${outpost.id}`,
        endpoint: { kind: 'outpost' as const, id: outpost.id },
        label: `Avant-poste ${formatCoordinates(outpost.coordinates)}`,
        coordinates: outpost.coordinates,
      })),
    ]
    const alliance = myAlliance?.alliance
    const allies: RoutePlace[] = alliance
      ? alliance.members
        .filter(member => member.player_id !== myAlliance.viewer_player_id)
        .flatMap(member => member.cities.map(city => ({
          key: `city:${city.id}`,
          endpoint: { kind: 'city' as const, id: city.id },
          label: `[${alliance.tag}] ${member.name} · ${city.name} ${formatCoordinates(city.coordinates)}`,
          coordinates: city.coordinates,
          ally: { tag: alliance.tag, name: member.name },
        })))
      : []
    return { own, allies }
  }, [ cities, outposts, myAlliance ])
}

type CargoInput = Record<RouteResource, { amount: number; reserve: number }>

const EMPTY_CARGO: CargoInput = {
  plastic: { amount: 0, reserve: 0 },
  mushroom: { amount: 0, reserve: 0 },
  plasma: { amount: 0, reserve: 0 },
  water: { amount: 0, reserve: 0 },
}

type RuleKind = RouteRule['kind']

const RULE_LABELS: Record<RuleKind, string> = {
  interval: 'Toutes les…',
  origin_fill: 'Quand le départ est plein à…',
  destination_below: 'Quand la destination a moins de…',
}

const NumberInput: React.FC<{
  label: string
  value: number
  min?: number
  max?: number
  width?: string
  onChange: (value: number) => void
}> = ({ label, value, min = 0, max, width = 'w-28', onChange }) => (
  <span className={`inline-block ${width}`}>
    <input
      aria-label={label}
      type="number"
      className="field-input field-input--number"
      min={min}
      max={max}
      value={value}
      onChange={event => onChange(Math.max(min, Math.floor(Number(event.target.value) || 0)))}
    />
  </span>
)

/** Carriers stationed at the origin and free for this route (count − exchange orders − other routes). */
const useOriginCarriers = (origin: RouteEndpoint | null, route: RouteItem | undefined): { code: TroopCode; available: number }[] => {
  const { data: cityTroops = [] } = useListCityTroops(origin?.kind === 'city' ? origin.id : '')
  const { data: outpostTroops = [] } = useListOutpostTroops(origin?.kind === 'outpost' ? origin.id : '')
  const troops = origin?.kind === 'city' ? cityTroops : origin?.kind === 'outpost' ? outpostTroops : []
  const sameOrigin = Boolean(route && origin && route.origin.kind === origin.kind && route.origin.id === origin.id)
  return troops
    .filter(troop => troop_role[troop.code] === TroopRole.CARRIER)
    .map(troop => {
      const own = sameOrigin ? route?.carriers.find(carrier => carrier.code === troop.code)?.count ?? 0 : 0
      // Home carriers of this route are in `route_reserved`; travelling ones come back to it.
      const reservedHere = troop.route_reserved ?? 0
      const free = troop.count - (troop.exchange_reserved ?? 0) - reservedHere
      const available = Math.max(0, free + (sameOrigin ? (route?.on_trip ? own : Math.min(own, reservedHere)) : 0))
      return { code: troop.code, available }
    })
    .filter(entry => entry.available > 0 || (route?.carriers ?? []).some(carrier => carrier.code === entry.code))
}

interface Props {
  /** The route being edited. */
  route?: RouteItem
  /** Origin prefilled by a dashboard shortcut. */
  defaultOrigin?: RouteEndpoint | null
  onDone: (routeId: string) => void
  onCancel: () => void
}

/**
 * « Nouvelle route » / « Modifier la route » (§7): origin, destination (own places and allies' cities), carriers to
 * assign, amount and reserve per resource, departure rule, and a preview (load against capacity, travel time along
 * the path, trips per day for an interval).
 */
export const RouteForm: React.FC<Props> = ({ route, defaultOrigin, onDone, onCancel }) => {
  const places = useRoutePlaces()
  const create = useCreateRoute()
  const update = useUpdateRoute()
  const pending = create.isPending || update.isPending

  const [ name, setName ] = useState(route?.name ?? '')
  const [ originKey, setOriginKey ] = useState(route ? endpointKey(route.origin) : defaultOrigin ? endpointKey(defaultOrigin) : '')
  const [ destinationKey, setDestinationKey ] = useState(route ? endpointKey(route.destination) : '')
  const [ carriers, setCarriers ] = useState<Partial<Record<TroopCode, number>>>(
    () => Object.fromEntries((route?.carriers ?? []).map(carrier => [ carrier.code, carrier.count ]))
  )
  const [ cargo, setCargo ] = useState<CargoInput>(route?.cargo ?? EMPTY_CARGO)
  const [ ruleKind, setRuleKind ] = useState<RuleKind>(route?.rule.kind ?? 'interval')
  const [ interval, setIntervalParts ] = useState(route?.rule.kind === 'interval' ? intervalParts(route.rule.every_ms) : { hours: 6, minutes: 0 })
  const [ fill, setFill ] = useState(route?.rule.kind === 'origin_fill' ? route.rule.percent : 80)
  const [ below, setBelow ] = useState<{ resource: RouteResource; amount: number }>(
    route?.rule.kind === 'destination_below' ? { resource: route.rule.resource, amount: route.rule.amount } : { resource: 'plastic', amount: 10_000 }
  )

  const origins = places.own
  const origin = origins.find(place => place.key === originKey)
  const destinations = destinationsFor(origin, places)
  const fallbackDestination = !destinationKey ? defaultDestination(origin, places) : undefined
  const destination = destinations.find(place => place.key === (destinationKey || fallbackDestination?.key))
  const toOutpost = destination?.endpoint.kind === 'outpost'

  const available = useOriginCarriers(origin?.endpoint ?? null, route)
  const assigned = available
    .map(entry => ({ code: entry.code, count: carriers[entry.code] ?? 0 }))
    .filter(entry => entry.count > 0)

  const amounts: RouteAmounts = {
    plastic: cargo.plastic.amount,
    mushroom: cargo.mushroom.amount,
    plasma: cargo.plasma.amount,
    water: toOutpost ? 0 : cargo.water.amount,
  }
  const load = loadOf(amounts)
  const estimate = useMovementEstimate(origin && destination && assigned.length > 0
    ? { origin: origin.coordinates, destination: destination.coordinates, troops: assigned }
    : null)
  const capacity = estimate.data?.transport_capacity ?? null

  const every_ms = intervalMs(interval)
  const rule: RouteRule = ruleKind === 'interval'
    ? { kind: 'interval', every_ms }
    : ruleKind === 'origin_fill'
      ? { kind: 'origin_fill', percent: fill }
      : { kind: 'destination_below', resource: below.resource, amount: below.amount }

  const problems = [
    !origin ? 'Choisissez un départ.' : null,
    !destination ? 'Choisissez une destination.' : null,
    assigned.length === 0 ? 'Affectez au moins un transporteur.' : null,
    load === 0 ? 'Indiquez une quantité à transporter.' : null,
    capacity !== null && load > capacity ? 'Le chargement dépasse la capacité des transporteurs.' : null,
    ruleKind === 'interval' && (every_ms < ROUTE_INTERVAL_MIN_MS || every_ms > ROUTE_INTERVAL_MAX_MS)
      ? 'Intervalle entre 15 min et 7 jours.' : null,
    toOutpost && ruleKind === 'destination_below' && below.resource === 'water' ? 'Un avant-poste ne stocke pas d’eau.' : null,
  ].filter((problem): problem is string => problem !== null)

  const submit = () => {
    if (!origin || !destination || problems.length > 0) return
    const body: RouteDefinitionRequest = {
      ...(name.trim() ? { name: name.trim() } : {}),
      origin: origin.endpoint,
      destination: destination.endpoint,
      carriers: assigned,
      cargo: Object.fromEntries(ROUTE_RESOURCES.map(resource => [
        resource,
        { amount: amounts[resource], reserve: resource === 'water' && toOutpost ? 0 : cargo[resource].reserve },
      ])),
      rule,
    }
    const done = (data: { route: RouteItem }) => onDone(data.route.id)
    if (route) {
      update.mutate({ ...body, route_id: route.id }, { onSuccess: done })
    } else {
      create.mutate(body, { onSuccess: done })
    }
  }

  return (
    <form
      className="space-y-4 text-meta"
      aria-label={route ? 'Modifier la route' : 'Nouvelle route'}
      onSubmit={event => {
        event.preventDefault()
        submit()
      }}
    >
      <label className="block space-y-1">
        <span className="text-caption uppercase tracking-wider text-label">Nom (facultatif)</span>
        <input
          className="field-input"
          maxLength={ROUTE_NAME_MAX_LENGTH}
          placeholder={origin && destination ? `${origin.label.replace(/ \(.*/, '')} → ${destination.label.replace(/ \(.*/, '').replace(/^.* · /, '')}` : 'Origine → Destination'}
          value={name}
          onChange={event => setName(event.target.value)}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-caption uppercase tracking-wider text-label">Départ</span>
        <select
          className="field-input"
          value={originKey}
          onChange={event => {
            setOriginKey(event.target.value)
            setDestinationKey('')
            setCarriers({})
          }}
        >
          <option value="">—</option>
          {origins.map(place => <option key={place.key} value={place.key}>{place.label}</option>)}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="text-caption uppercase tracking-wider text-label">Destination</span>
        <select className="field-input" value={destination?.key ?? ''} onChange={event => setDestinationKey(event.target.value)} disabled={!origin}>
          <option value="">—</option>
          {destinations.map(place => <option key={place.key} value={place.key}>{place.label}</option>)}
        </select>
      </label>

      <fieldset className="space-y-2">
        <legend className="text-caption uppercase tracking-wider text-label">Transporteurs affectés</legend>
        {available.length === 0 ? (
          <p className="m-0 text-muted">{origin ? 'Aucun transporteur libre à ce départ.' : 'Choisissez un départ.'}</p>
        ) : available.map(entry => (
          <div key={entry.code} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40 text-ink">{TroopTranslations[entry.code].name}</span>
            <NumberInput
              label={`${TroopTranslations[entry.code].name} affectés`}
              value={carriers[entry.code] ?? 0}
              max={entry.available}
              width="w-24"
              onChange={value => setCarriers(previous => ({ ...previous, [entry.code]: Math.min(value, entry.available) }))}
            />
            <span className="text-label">/ {entry.available} libres</span>
          </div>
        ))}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-caption uppercase tracking-wider text-label">Chargement par convoi</legend>
        <div className="grid grid-cols-[auto_auto_auto] items-center gap-x-3 gap-y-1">
          <span />
          <span className="text-caption text-label">Quantité</span>
          <span className="text-caption text-label">Réserve au départ</span>
          {ROUTE_RESOURCES.filter(resource => !(resource === 'water' && toOutpost)).map(resource => (
            <React.Fragment key={resource}>
              <ResourceLabel resource={resource} className="text-ink" />
              <NumberInput
                label={`Quantité de ${amountName(resource)}`}
                value={cargo[resource].amount}
                onChange={amount => setCargo(previous => ({ ...previous, [resource]: { ...previous[resource], amount } }))}
              />
              <NumberInput
                label={`Réserve de ${amountName(resource)}`}
                value={cargo[resource].reserve}
                onChange={reserve => setCargo(previous => ({ ...previous, [resource]: { ...previous[resource], reserve } }))}
              />
            </React.Fragment>
          ))}
        </div>
        {toOutpost && <p className="m-0 text-caption text-muted">Un avant-poste ne stocke pas d’eau.</p>}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-caption uppercase tracking-wider text-label">Départ du convoi</legend>
        <span className="inline-block w-72">
          <select aria-label="Règle de départ" className="field-input" value={ruleKind} onChange={event => setRuleKind(event.target.value as RuleKind)}>
            {(Object.keys(RULE_LABELS) as RuleKind[]).map(kind => <option key={kind} value={kind}>{RULE_LABELS[kind]}</option>)}
          </select>
        </span>
        {ruleKind === 'interval' && (
          <div className="flex flex-wrap items-center gap-2">
            <NumberInput label="Heures" value={interval.hours} max={168} width="w-20" onChange={hours => setIntervalParts(previous => ({ ...previous, hours }))} />
            <span className="text-label">h</span>
            <NumberInput label="Minutes" value={interval.minutes} max={59} width="w-20" onChange={minutes => setIntervalParts(previous => ({ ...previous, minutes }))} />
            <span className="text-label">min (de 15 min à 7 jours)</span>
          </div>
        )}
        {ruleKind === 'origin_fill' && (
          <div className="flex flex-wrap items-center gap-2">
            <NumberInput label="Remplissage" value={fill} min={ROUTE_ORIGIN_FILL_MIN} max={ROUTE_ORIGIN_FILL_MAX} width="w-20" onChange={setFill} />
            <span className="text-label">% (le plus plein des entrepôts de plastique et de champignon)</span>
          </div>
        )}
        {ruleKind === 'destination_below' && (
          <div className="flex flex-wrap items-center gap-2">
            <NumberInput label="Seuil" value={below.amount} min={1} onChange={amount => setBelow(previous => ({ ...previous, amount }))} />
            <span className="inline-block w-40">
              <select
                aria-label="Ressource du seuil"
                className="field-input"
                value={below.resource}
                onChange={event => setBelow(previous => ({ ...previous, resource: event.target.value as RouteResource }))}
              >
                {ROUTE_RESOURCES.filter(resource => !(resource === 'water' && toOutpost)).map(resource => (
                  <option key={resource} value={resource}>{RouteResourceLabels[resource]}</option>
                ))}
              </select>
            </span>
          </div>
        )}
      </fieldset>

      <section aria-label="Aperçu" className="space-y-1 rounded-sm border border-edge p-2">
        <h3 className="m-0 text-caption uppercase tracking-wider text-label">Aperçu</h3>
        <p className={`m-0 tabular-nums ${capacity !== null && load > capacity ? 'text-danger' : 'text-ink'}`}>
          Chargement : {formatInteger(load)} / {capacity !== null ? formatInteger(capacity) : '—'}
        </p>
        <p className="m-0 text-ink">
          Trajet : {estimate.data ? `${formatDuration(estimate.data.duration)} · ${formatRoute(estimate.data.route)}` : '—'}
        </p>
        {ruleKind === 'interval' && every_ms > 0 && (
          <p className="m-0 text-ink">Environ {tripsPerDay(every_ms).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} convois par jour</p>
        )}
      </section>

      {problems.length > 0 && (
        <ul className="m-0 list-none space-y-0.5 p-0 text-caption text-muted">
          {problems.map(problem => <li key={problem}>{problem}</li>)}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || problems.length > 0}>{route ? 'Enregistrer' : 'Créer la route'}</Button>
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
      </div>
    </form>
  )
}
