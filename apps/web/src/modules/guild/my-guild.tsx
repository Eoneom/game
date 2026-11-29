import React, { useState } from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'
import {
  BuildingCode,
  GUILD_BUILDINGS,
  type GuildConvertible,
  type GuildExclusiveView,
  type GuildOverviewDataResponse,
} from '@eoneom/api-client'

import { BuildingTranslations } from '#building/translations'
import { isBuildingKnown, useRelicClue } from '#relic/discovery'
import { useListCities } from '#city/hooks'
import { useLocation } from '#location/context'
import { Button } from '#ui/button'
import {
  useBuyGuildBoost,
  useConvertInHouse,
  useLayRoad,
  useLeaveGuild,
  useMapperReveal,
  useRaiseBuilding,
} from '#guild/hooks'
import {
  CONVERTIBLE_LABELS,
  EXCLUSIVE_KIND_LABELS,
  GUILD_COPY,
  GUILD_GLYPHS,
  formatBoost,
  formatDelay,
  formatWater,
} from '#guild/translations'

const CONVERTIBLES: GuildConvertible[] = [ 'plastic', 'mushroom', 'plasma' ]

/** Own city select in a fixed-width span (`.field-input` is full width). */
export const CitySelect: React.FC<{ value: string, onChange: (city_id: string) => void, label: string }> = ({ value, onChange, label }) => {
  const { data } = useListCities()
  return (
    <span className="inline-block w-48">
      <select aria-label={label} className="field-input" value={value} onChange={event => onChange(event.target.value)}>
        {(data?.cities ?? []).map(city => (
          <option key={city.id} value={city.id}>{city.name} ({city.coordinates.x}, {city.coordinates.y})</option>
        ))}
      </select>
    </span>
  )
}

/** The city actions start from: the current one, else the first. */
export const useDefaultCityId = (): string => {
  const { cityId } = useLocation()
  const { data } = useListCities()
  return cityId ?? data?.cities[0]?.id ?? ''
}

const exclusivePath = (exclusive: GuildExclusiveView): string => {
  switch (exclusive.kind) {
  case 'building': return '/city/$cityId/base/building'
  case 'technology': return '/city/$cityId/base/technology'
  case 'troop': return '/city/$cityId/base/troop'
  case 'defense': return '/city/$cityId/base/defense'
  }
}

/** Ten segments, the reached ones lit. */
const BoostGauge: React.FC<{ steps: number, max: number }> = ({ steps, max }) => (
  <div className="flex gap-1" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={steps} aria-label="Crans d’élan">
    {Array.from({ length: max }, (_, index) => (
      <span key={index} className={classNames('h-3 flex-1 rounded-sm border', index < steps ? 'border-amber bg-amber/70' : 'border-edge bg-chrome')} />
    ))}
  </div>
)

const BoostPanel: React.FC<{ overview: GuildOverviewDataResponse, now: number }> = ({ overview, now }) => {
  const { membership } = overview
  const defaultCity = useDefaultCityId()
  const [ steps, setSteps ] = useState(1)
  const [ cityId, setCityId ] = useState('')
  const buy = useBuyGuildBoost()
  const remaining = membership.boost_max_steps - membership.boost_steps
  const cost = membership.boost_step_costs.slice(0, steps).reduce((sum, value) => sum + value, 0)
  const city = cityId || defaultCity
  return (
    <section aria-labelledby="guild-boost" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="guild-boost" className="m-0 text-heading text-amber">{GUILD_COPY.boost} {formatBoost(membership.boost_multiplier)}</h3>
        <p className="m-0 text-meta text-label">
          {membership.boost_steps}/{membership.boost_max_steps} crans
          {membership.boost_steps > 0 ? ` · ${GUILD_COPY.nextFade} dans ${formatDelay(membership.next_fade_at - now)} (04:00)` : ''}
        </p>
      </div>
      <BoostGauge steps={membership.boost_steps} max={membership.boost_max_steps} />
      {remaining > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-block w-24">
            <select aria-label="Crans à acheter" className="field-input" value={steps} onChange={event => setSteps(Number(event.target.value))}>
              {Array.from({ length: remaining }, (_, index) => <option key={index} value={index + 1}>+{index + 1}</option>)}
            </select>
          </span>
          <CitySelect value={city} onChange={setCityId} label="Ville qui paie" />
          <Button onClick={() => buy.mutate({ steps, city_id: city })} disabled={buy.isPending || !city}>
            {GUILD_COPY.boostBuy} · {formatWater(cost)}
          </Button>
        </div>
      ) : <p className="m-0 text-meta text-label">Élan au maximum.</p>}
      <p className="m-0 text-caption text-muted">
        Cran suivant : {membership.boost_step_costs[0] ? formatWater(membership.boost_step_costs[0]) : '—'} · chaque cran coûte 1 000 × n² eau et l’élan perd un cran chaque jour à 04:00.
      </p>
    </section>
  )
}

const HouseForm: React.FC<{ overview: GuildOverviewDataResponse }> = ({ overview }) => {
  const defaultCity = useDefaultCityId()
  const [ cityId, setCityId ] = useState('')
  const [ from, setFrom ] = useState<GuildConvertible>('plastic')
  const [ to, setTo ] = useState<GuildConvertible>('mushroom')
  const [ amount, setAmount ] = useState(1000)
  const convert = useConvertInHouse()
  const { membership } = overview
  if (membership.house_limit === 0) {
    return <p className="m-0 text-meta text-label">Construisez une Maison de négoce pour convertir vos ressources.</p>
  }
  const value = { plastic: 1, mushroom: 1, plasma: 4 }
  const expected = Math.floor(amount * value[from] * membership.house_rate / value[to])
  const city = cityId || defaultCity
  return (
    <div className="space-y-2">
      <p className="m-0 text-meta text-label">
        Taux {Math.round(membership.house_rate * 100)} % · {membership.house_used.toLocaleString('fr-FR')} / {membership.house_limit.toLocaleString('fr-FR')} unités aujourd’hui
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-block w-28">
          <input aria-label="Quantité" type="number" min={1} className="field-input field-input--number" value={amount} onChange={event => setAmount(Math.max(1, Number(event.target.value)))} />
        </span>
        <span className="inline-block w-36">
          <select aria-label="Ressource donnée" className="field-input" value={from} onChange={event => setFrom(event.target.value as GuildConvertible)}>
            {CONVERTIBLES.map(code => <option key={code} value={code}>{CONVERTIBLE_LABELS[code]}</option>)}
          </select>
        </span>
        <span className="text-label">→</span>
        <span className="inline-block w-36">
          <select aria-label="Ressource reçue" className="field-input" value={to} onChange={event => setTo(event.target.value as GuildConvertible)}>
            {CONVERTIBLES.map(code => <option key={code} value={code}>{CONVERTIBLE_LABELS[code]}</option>)}
          </select>
        </span>
        <CitySelect value={city} onChange={setCityId} label="Ville" />
        <Button onClick={() => convert.mutate({ city_id: city, from, to, amount })} disabled={convert.isPending || from === to || !city}>
          Convertir ({expected.toLocaleString('fr-FR')})
        </Button>
      </div>
    </div>
  )
}

const RaiseForm: React.FC<{ available_at: number | null, now: number }> = ({ available_at, now }) => {
  const defaultCity = useDefaultCityId()
  const [ cityId, setCityId ] = useState('')
  const [ code, setCode ] = useState<BuildingCode>(BuildingCode.RECYCLING_PLANT)
  const raise = useRaiseBuilding()
  const city = cityId || defaultCity
  const relicClue = useRelicClue()
  const codes = Object.values(BuildingCode).filter(entry => !GUILD_BUILDINGS[entry] && isBuildingKnown(entry, relicClue))
  if (available_at && available_at > now) {
    return <p className="m-0 text-meta text-label">Atelier occupé encore {formatDelay(available_at - now)}.</p>
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-block w-56">
        <select aria-label="Bâtiment" className="field-input" value={code} onChange={event => setCode(event.target.value as BuildingCode)}>
          {codes.map(entry => <option key={entry} value={entry}>{BuildingTranslations[entry].name}</option>)}
        </select>
      </span>
      <CitySelect value={city} onChange={setCityId} label="Ville" />
      <Button onClick={() => raise.mutate({ city_id: city, building_code: code })} disabled={raise.isPending || !city}>Surélever</Button>
    </div>
  )
}

const RoadForm: React.FC<{ available_at: number | null, now: number }> = ({ available_at, now }) => {
  const defaultCity = useDefaultCityId()
  const [ cityId, setCityId ] = useState('')
  const [ x, setX ] = useState(0)
  const [ y, setY ] = useState(0)
  const road = useLayRoad()
  const city = cityId || defaultCity
  if (available_at && available_at > now) {
    return <p className="m-0 text-meta text-label">Prochaine route dans {formatDelay(available_at - now)}.</p>
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CitySelect value={city} onChange={setCityId} label="Ville au Relais niveau 3" />
      <span className="inline-block w-24"><input aria-label="x" type="number" className="field-input field-input--number" value={x} onChange={event => setX(Number(event.target.value))} /></span>
      <span className="inline-block w-24"><input aria-label="y" type="number" className="field-input field-input--number" value={y} onChange={event => setY(Number(event.target.value))} /></span>
      <Button onClick={() => road.mutate({ city_id: city, destination: { x, y } })} disabled={road.isPending || !city}>Tracer une route</Button>
      <p className="m-0 w-full text-caption text-muted">La route suit le chemin le plus rapide depuis la ville, 10 cases au plus, une fois par semaine.</p>
    </div>
  )
}

const MapperForm: React.FC<{ available_at: number | null, now: number }> = ({ available_at, now }) => {
  const defaultCity = useDefaultCityId()
  const [ cityId, setCityId ] = useState('')
  const reveal = useMapperReveal()
  const city = cityId || defaultCity
  if (available_at && available_at > now) {
    return <p className="m-0 text-meta text-label">Prochain relevé dans {formatDelay(available_at - now)}.</p>
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CitySelect value={city} onChange={setCityId} label="Ville à la Cartothèque" />
      <Button onClick={() => reveal.mutate({ city_id: city })} disabled={reveal.isPending || !city}>Révéler des sites</Button>
    </div>
  )
}

/** The member's guild (slice 056 §8): name, passive, boost and its purchase, exclusives, record, actions, leave. */
export const MyGuild: React.FC<{ overview: GuildOverviewDataResponse, now: number }> = ({ overview, now }) => {
  const { membership } = overview
  const guild = overview.guilds.find(entry => entry.code === membership.guild_code)
  const leave = useLeaveGuild()
  const defaultCity = useDefaultCityId()
  const [ confirm, setConfirm ] = useState(false)
  if (!guild) return null
  return (
    <article className="space-y-4 rounded-sm border border-amber/50 bg-chrome p-4" data-guild={guild.code}>
      <header className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-sm border border-amber/60 text-title text-amber" aria-hidden>{GUILD_GLYPHS[guild.code]}</span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-title text-amber">{guild.name}</h2>
          <p className="m-0 text-meta italic text-amber-dim">{guild.description}</p>
        </div>
      </header>
      <p className="m-0 text-body"><span className="text-label">{GUILD_COPY.passive} : </span>{guild.passive}</p>
      <BoostPanel overview={overview} now={now} />
      <section aria-labelledby="guild-exclusives" className="space-y-2">
        <h3 id="guild-exclusives" className="m-0 text-heading text-amber">{GUILD_COPY.exclusives}</h3>
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 @[48rem]:grid-cols-2">
          {guild.exclusives.map(exclusive => (
            <li key={exclusive.code} className="rounded-sm border border-rust/40 p-2">
              {defaultCity ? (
                <Link to={exclusivePath(exclusive)} params={{ cityId: defaultCity }} search={{ code: exclusive.code } as never} className="text-body text-amber underline-offset-2 hover:underline">
                  {exclusive.name}
                </Link>
              ) : <span className="text-body text-amber">{exclusive.name}</span>}
              <span className="text-meta text-label"> · {EXCLUSIVE_KIND_LABELS[exclusive.kind]}</span>
              <p className="m-0 text-caption text-muted">{exclusive.effect}</p>
            </li>
          ))}
        </ul>
      </section>
      {guild.code === 'merchants' ? <section className="space-y-1"><h3 className="m-0 text-heading text-amber">Maison de négoce</h3><HouseForm overview={overview} /></section> : null}
      {guild.code === 'builders' ? <section className="space-y-1"><h3 className="m-0 text-heading text-amber">Surélévation</h3><RaiseForm available_at={membership.raise_available_at} now={now} /></section> : null}
      {guild.code === 'haulers' ? <section className="space-y-1"><h3 className="m-0 text-heading text-amber">Tracer une route</h3><RoadForm available_at={membership.road_available_at} now={now} /></section> : null}
      {guild.code === 'diggers' ? <section className="space-y-1"><h3 className="m-0 text-heading text-amber">Cartothèque</h3><MapperForm available_at={membership.mapper_available_at} now={now} /></section> : null}
      <section aria-labelledby="guild-record" className="space-y-1">
        <h3 id="guild-record" className="m-0 text-heading text-amber">{GUILD_COPY.record}</h3>
        <p className="m-0 text-meta text-ink">
          {membership.delivered} livrée(s) · {membership.failed} manquée(s) · {membership.strikes} pénalité(s) sur 30 jours
          {membership.ban_until && membership.ban_until > now ? ` · suspendu encore ${formatDelay(membership.ban_until - now)}` : ''}
        </p>
      </section>
      <footer className="flex flex-wrap items-center gap-2 border-t border-rust/40 pt-3">
        {confirm ? (
          <>
            <p className="m-0 text-meta text-amber-dim">
              Quitter met fin à l’élan, endort vos exclusivités et vous fera attendre {formatDelay(membership.leave_cooldown_ms)} avant une nouvelle guilde.
            </p>
            <Button variant="danger" onClick={() => leave.mutate()} disabled={leave.isPending}>Confirmer</Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Rester</Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => setConfirm(true)}>{GUILD_COPY.leave}</Button>
        )}
      </footer>
    </article>
  )
}
