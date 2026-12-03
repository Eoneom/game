import React, { useState } from 'react'
import {
  BuildingCode,
  DefenseCode,
  GUILD_BUILDINGS,
  GUILD_DEFENSES,
  GUILD_TECHNOLOGIES,
  GuildServiceCode,
  TechnologyCode,
  type GuildCatalogueEntry,
  type GuildConvertible,
} from '@eoneom/api-client'

import { BuildingTranslations } from '#building/translations'
import { isBuildingKnown, useRelicClue } from '#relic/discovery'
import { DefenseTranslations } from '#defense/translations'
import { TechnologyTranslations } from '#technology/translations'
import { Button } from '#ui/button'
import { CitySelect, useDefaultCityId } from '#guild/my-guild'
import { usePostGuildJob } from '#guild/hooks'
import { CONVERTIBLE_LABELS, GUILD_COPY } from '#guild/translations'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { ResourceLabel } from '#ui/resource/resource-label'

type Field =
  | 'city' | 'origin' | 'destination' | 'target' | 'source' | 'cell' | 'coordinates'
  | 'hours' | 'days' | 'engineers' | 'min_power' | 'radius' | 'count' | 'amount'
  | 'resources' | 'conversion' | 'building' | 'technology' | 'defense'

/** Parameters each service asks for (server validation in `GuildParams`). */
const SERVICE_FIELDS: Record<GuildServiceCode, Field[]> = {
  [GuildServiceCode.ASSISTED_BUILD]: [ 'city', 'hours', 'engineers' ],
  [GuildServiceCode.RAISE]: [ 'city', 'building' ],
  [GuildServiceCode.KNOWLEDGE_TRANSFER]: [ 'technology' ],
  [GuildServiceCode.RESEARCH_AGREEMENT]: [ 'days' ],
  [GuildServiceCode.ORDER]: [ 'city', 'resources' ],
  [GuildServiceCode.CONVERSION]: [ 'city', 'conversion' ],
  [GuildServiceCode.TRANSPORT]: [ 'origin', 'destination', 'resources' ],
  [GuildServiceCode.REPATRIATION]: [ 'source', 'city' ],
  [GuildServiceCode.PAID_REINFORCEMENT]: [ 'city', 'min_power', 'hours' ],
  [GuildServiceCode.COMMISSIONED_RAID]: [ 'target' ],
  [GuildServiceCode.REPAIR]: [ 'city' ],
  [GuildServiceCode.FORTIFICATION]: [ 'city', 'defense', 'count' ],
  [GuildServiceCode.COMMISSIONED_EXPEDITION]: [ 'coordinates' ],
  [GuildServiceCode.SCOUTING]: [ 'coordinates', 'radius' ],
  [GuildServiceCode.COMMISSIONED_SPY]: [ 'target' ],
  [GuildServiceCode.SALVAGE]: [ 'cell', 'city' ],
}

const COORDINATE_LABELS: Partial<Record<Field, string>> = {
  destination: 'Ville de destination',
  target: 'Cible',
  source: 'Avant-poste ou case d’épaves',
  cell: 'Case d’épaves',
  coordinates: 'Case',
}

const NumberField: React.FC<{ label: React.ReactNode, value: number, min: number, max?: number, onChange: (value: number) => void }> = ({ label, value, min, max, onChange }) => (
  <label className="flex items-center gap-2 text-meta text-label">
    {label}
    <span className="inline-block w-28">
      <input type="number" className="field-input field-input--number" min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} />
    </span>
  </label>
)

const CoordinatesField: React.FC<{ label: string, value: { x: number, y: number }, onChange: (value: { x: number, y: number }) => void }> = ({ label, value, onChange }) => (
  <span className="flex items-center gap-2 text-meta text-label">
    {label}
    <span className="inline-block w-24"><input aria-label={`${label} x`} type="number" className="field-input field-input--number" value={value.x} onChange={event => onChange({ ...value, x: Number(event.target.value) })} /></span>
    <span className="inline-block w-24"><input aria-label={`${label} y`} type="number" className="field-input field-input--number" value={value.y} onChange={event => onChange({ ...value, y: Number(event.target.value) })} /></span>
  </span>
)

/** « Publier une commande » (§8): parameters of the chosen service, reward, paying city and the escrow preview. */
export const GuildJobForm: React.FC<{ guild: GuildCatalogueEntry }> = ({ guild }) => {
  const post = usePostGuildJob()
  const defaultCity = useDefaultCityId()
  const [ service, setService ] = useState<GuildServiceCode>(guild.services[0].code)
  const [ city, setCity ] = useState('')
  const [ origin, setOrigin ] = useState('')
  const [ payer, setPayer ] = useState('')
  const [ point, setPoint ] = useState({ x: 0, y: 0 })
  const [ hours, setHours ] = useState(6)
  const [ days, setDays ] = useState(3)
  const [ engineers, setEngineers ] = useState(2)
  const [ minPower, setMinPower ] = useState(1000)
  const [ radius, setRadius ] = useState(3)
  const [ count, setCount ] = useState(10)
  const [ amount, setAmount ] = useState(1000)
  const [ from, setFrom ] = useState<GuildConvertible>('plastic')
  const [ to, setTo ] = useState<GuildConvertible>('mushroom')
  const [ resources, setResources ] = useState({ plastic: 0, mushroom: 0, plasma: 0 })
  const [ building, setBuilding ] = useState<BuildingCode>(BuildingCode.RECYCLING_PLANT)
  const relicClue = useRelicClue()
  const [ technology, setTechnology ] = useState<TechnologyCode>(TechnologyCode.ARCHITECTURE)
  const [ defense, setDefense ] = useState<DefenseCode>(DefenseCode.RAMPART)
  const definition = guild.services.find(entry => entry.code === service) ?? guild.services[0]
  const [ reward, setReward ] = useState(definition.min_reward)
  const fields = SERVICE_FIELDS[service]
  const cityId = city || defaultCity
  const payerId = payer || defaultCity

  const params = (): Record<string, unknown> => {
    const result: Record<string, unknown> = {}
    if (fields.includes('city')) result.city_id = cityId
    if (fields.includes('origin')) result.origin_city_id = origin || defaultCity
    if (fields.includes('destination')) result.destination = point
    if (fields.includes('target')) result.target = point
    if (fields.includes('source')) result.source = point
    if (fields.includes('cell')) result.cell = point
    if (fields.includes('coordinates')) result.coordinates = point
    if (fields.includes('hours')) result.hours = hours
    if (fields.includes('days')) result.days = days
    if (fields.includes('engineers')) result.engineers = engineers
    if (fields.includes('min_power')) result.min_power = minPower
    if (fields.includes('radius')) result.radius = radius
    if (fields.includes('count')) result.count = count
    if (fields.includes('resources')) result.resources = resources
    if (fields.includes('conversion')) Object.assign(result, { from, to, amount })
    if (fields.includes('building')) result.building_code = building
    if (fields.includes('technology')) result.technology_code = technology
    if (fields.includes('defense')) result.defense_code = defense
    return result
  }
  const coordinateField = fields.find(field => COORDINATE_LABELS[field])
  const held = fields.includes('conversion') ? <ResourceAmount resource={from} amount={amount} />
    : service === GuildServiceCode.TRANSPORT ? 'les ressources à transporter (ville de départ)'
      : service === GuildServiceCode.FORTIFICATION ? 'le coût des défenses'
        : service === GuildServiceCode.RAISE ? '3 × le coût du dernier niveau'
          : null

  return (
    <form
      className="space-y-3 rounded-sm border border-rust/40 p-3"
      onSubmit={event => {
        event.preventDefault()
        post.mutate({ guild_code: guild.code, service_code: service, params: params(), reward, city_id: payerId })
      }}
    >
      <h3 className="m-0 text-heading text-amber">{GUILD_COPY.post}</h3>
      <span className="inline-block w-64">
        <select aria-label="Service" className="field-input" value={service} onChange={event => {
          const next = event.target.value as GuildServiceCode
          setService(next)
          setReward(guild.services.find(entry => entry.code === next)?.min_reward ?? 0)
        }}>
          {guild.services.map(entry => <option key={entry.code} value={entry.code}>{entry.name}</option>)}
        </select>
      </span>
      <p className="m-0 text-caption text-muted">{definition.description}</p>
      <div className="flex flex-wrap items-center gap-3">
        {fields.includes('city') ? <CitySelect value={cityId} onChange={setCity} label="Votre ville" /> : null}
        {fields.includes('origin') ? <CitySelect value={origin || defaultCity} onChange={setOrigin} label="Ville de départ" /> : null}
        {coordinateField ? <CoordinatesField label={COORDINATE_LABELS[coordinateField] ?? 'Case'} value={point} onChange={setPoint} /> : null}
        {fields.includes('hours') ? <NumberField label="Heures" value={hours} min={6} max={48} onChange={setHours} /> : null}
        {fields.includes('days') ? <NumberField label="Jours" value={days} min={3} max={14} onChange={setDays} /> : null}
        {fields.includes('engineers') ? <NumberField label="Ingénieurs" value={engineers} min={2} max={10} onChange={setEngineers} /> : null}
        {fields.includes('min_power') ? <NumberField label="Puissance" value={minPower} min={1} onChange={setMinPower} /> : null}
        {fields.includes('radius') ? <NumberField label="Rayon" value={radius} min={1} max={10} onChange={setRadius} /> : null}
        {fields.includes('count') ? <NumberField label="Nombre" value={count} min={1} onChange={setCount} /> : null}
        {fields.includes('resources') ? (
          <>
            <NumberField label={<ResourceLabel resource="plastic" />} value={resources.plastic} min={0} onChange={value => setResources({ ...resources, plastic: value })} />
            <NumberField label={<ResourceLabel resource="mushroom" />} value={resources.mushroom} min={0} onChange={value => setResources({ ...resources, mushroom: value })} />
            <NumberField label={<ResourceLabel resource="plasma" />} value={resources.plasma} min={0} onChange={value => setResources({ ...resources, plasma: value })} />
          </>
        ) : null}
        {fields.includes('conversion') ? (
          <>
            <NumberField label="Quantité" value={amount} min={1} onChange={setAmount} />
            <span className="inline-block w-36">
              <select aria-label="Donné" className="field-input" value={from} onChange={event => setFrom(event.target.value as GuildConvertible)}>
                {Object.entries(CONVERTIBLE_LABELS).map(([ code, label ]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </span>
            <span className="inline-block w-36">
              <select aria-label="Reçu" className="field-input" value={to} onChange={event => setTo(event.target.value as GuildConvertible)}>
                {Object.entries(CONVERTIBLE_LABELS).map(([ code, label ]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </span>
          </>
        ) : null}
        {fields.includes('building') ? (
          <span className="inline-block w-56">
            <select aria-label="Bâtiment" className="field-input" value={building} onChange={event => setBuilding(event.target.value as BuildingCode)}>
              {Object.values(BuildingCode).filter(code => !GUILD_BUILDINGS[code] && isBuildingKnown(code, relicClue)).map(code => <option key={code} value={code}>{BuildingTranslations[code].name}</option>)}
            </select>
          </span>
        ) : null}
        {fields.includes('technology') ? (
          <span className="inline-block w-56">
            <select aria-label="Technologie" className="field-input" value={technology} onChange={event => setTechnology(event.target.value as TechnologyCode)}>
              {Object.values(TechnologyCode).filter(code => !GUILD_TECHNOLOGIES[code]).map(code => <option key={code} value={code}>{TechnologyTranslations[code].name}</option>)}
            </select>
          </span>
        ) : null}
        {fields.includes('defense') ? (
          <span className="inline-block w-56">
            <select aria-label="Défense" className="field-input" value={defense} onChange={event => setDefense(event.target.value as DefenseCode)}>
              {Object.values(DefenseCode).filter(code => !GUILD_DEFENSES[code]).map(code => <option key={code} value={code}>{DefenseTranslations[code].name}</option>)}
            </select>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <NumberField label="Récompense (eau pure)" value={reward} min={definition.min_reward} onChange={setReward} />
        <CitySelect value={payerId} onChange={setPayer} label="Ville qui paie" />
      </div>
      <p className="m-0 text-meta text-label">
        Mis en dépôt : <ResourceAmount resource="water" amount={reward} className="text-amber" />{held ? <> et {held}</> : null} · minimum <ResourceAmount resource="water" amount={definition.min_reward} /> · le membre reçoit <ResourceAmount resource="water" amount={reward - Math.ceil(reward * 0.05)} />.
      </p>
      <Button type="submit" disabled={post.isPending}>{GUILD_COPY.post}</Button>
    </form>
  )
}
