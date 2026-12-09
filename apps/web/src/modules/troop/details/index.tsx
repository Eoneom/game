import React, { useState } from 'react'
import { CombatRole, OCCUPIED_RECRUIT_COST_MULTIPLIER } from '@eoneom/api-client'
import { troop_characteristics } from '@server-core/troop/constant/characteristic'

import { TroopTranslations } from '#troop/translations'
import { troopImageSrc } from '#troop/image'
import { TroopDetailsRecruit } from '#troop/details/recruit'
import { Requirement } from '#requirement/index'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { LayoutDetailsAction } from '#ui/layout/details/action'
import { Cost } from '#cost/index'
import { hasEnoughResources } from '#city/helper'
import { useRequirement } from '#requirement/hook'
import { useGetCity } from '#city/hooks'
import { useListCityTroops, useListOutpostTroops } from '#troop/hooks'
import { Troop, TroopItem } from '#types'
import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'
import { ResourceAmount } from '#ui/resource/resource-amount'
import { TroopDisband } from '#troop/upkeep/disband'

type TroopWithRecruitment = TroopItem & { ongoing_recruitment: NonNullable<TroopItem['ongoing_recruitment']> }

/** Requirement, cost and recruit form of a city troop, right under the details header (slice 043). */
const TroopDetailsAction: React.FC<{ cityId: string, troop: Troop }> = ({ cityId, troop }) => {
  const { data: city } = useGetCity(cityId)
  const { data: troops = [] } = useListCityTroops(cityId)
  const [ count, setCount ] = useState(1)

  const numberCount = Number.isNaN(count) ? 1 : count
  // Slice 070 §3.3: combat units cost double in an occupied city; they stay hidden from the occupier.
  const multiplier = city?.occupation && troop_characteristics[troop.code].combat_role === CombatRole.COMBAT ? OCCUPIED_RECRUIT_COST_MULTIPLIER : 1
  const plasticCost = numberCount * troop.cost.plastic * multiplier
  const mushroomCost = numberCount * troop.cost.mushroom * multiplier
  const plasmaCost = numberCount * troop.cost.plasma * multiplier

  const { isRequirementMet } = useRequirement({ cityId, requirement: troop.requirement })

  const inProgress = troops.find(
    (t): t is TroopWithRecruitment => Boolean(t.ongoing_recruitment)
  )
  // Slice 077: the effective upkeep of one unit recruited here (Rationnement and this city's Réfectoire).
  const upkeepPerUnit = troops.find(item => item.code === troop.code)?.upkeep_per_hour ?? 0

  const canRecruit = !inProgress &&
    hasEnoughResources({
      city: city ?? null,
      cost: {
        plastic: plasticCost,
        mushroom: mushroomCost,
        plasma: plasmaCost
      }
    }) &&
    isRequirementMet

  return (
    <LayoutDetailsAction>
      <Requirement cityId={cityId} requirements={troop.requirement} />
      <Cost
        cityId={cityId}
        plastic={plasticCost}
        mushroom={mushroomCost}
        plasma={plasmaCost}
        duration={numberCount * troop.cost.duration}
      />
      {upkeepPerUnit > 0 ? (
        <p className="m-0 text-meta text-amber-dim">
          Entretien : {Math.round(upkeepPerUnit * 10) / 10}/h par unité
          {numberCount > 1 ? <> · <ResourceAmount resource="mushroom" amount={Math.round(upkeepPerUnit * numberCount)} sign="+" />/h d&apos;entretien</> : null}
        </p>
      ) : null}
      {multiplier > 1 ? (
        <p className="m-0 text-meta text-amber-dim">Ville occupée : coût doublé pour les unités de combat. Elles restent cachées à l&apos;occupant, sauf espionnage.</p>
      ) : null}
      <TroopDetailsRecruit
        cityId={cityId}
        troop={troop}
        canRecruit={canRecruit}
        count={count}
        onChange={value => setCount(value)}
      />
    </LayoutDetailsAction>
  )
}

type Props =
  | { cityId: string, troop: Troop, readOnly?: false, outpostId?: undefined }
  /** Outposts cannot recruit (slice 043): no requirement, cost or recruit form; units can still be disbanded (077). */
  | { cityId?: undefined, troop: Troop, readOnly: true, outpostId?: string }

/** Slice 077 « Démobiliser » for the city or outpost garrison stack shown. */
const GarrisonDisband: React.FC<{ location: { kind: 'city' | 'outpost', id: string }, troop: Troop, free: number, upkeepPerUnit?: number }> = props => (
  <LayoutDetailsContent>
    <TroopDisband location={props.location} code={props.troop.code} free={props.free} upkeepPerUnit={props.upkeepPerUnit} />
  </LayoutDetailsContent>
)

/** Units neither reserved by an Order nor assigned to a route. */
const freeUnits = (troop: { count: number, exchange_reserved?: number, route_reserved?: number }): number =>
  Math.max(0, troop.count - (troop.exchange_reserved ?? 0) - (troop.route_reserved ?? 0))

export const TroopDetails: React.FC<Props> = (props) => {
  const { troop } = props
  const { name, description, effect } = TroopTranslations[troop.code]

  return <>
    <LayoutDetailsContent>
      <EntityHero src={troopImageSrc(troop.code)} alt={name} />
      <div className="space-y-2">
        <h2>{name}</h2>
        <p>{effect}</p>
      </div>
    </LayoutDetailsContent>

    {props.readOnly ? null : <TroopDetailsAction cityId={props.cityId} troop={troop} />}

    <LayoutDetailsContent>
      {props.readOnly ? (
        <p>
          Stationnées ici : <span className="font-mono text-amber">{troop.count}</span>
        </p>
      ) : null}
      <LoreText>{description}</LoreText>
    </LayoutDetailsContent>

    {props.cityId ? (
      <CityDisband cityId={props.cityId} troop={troop} />
    ) : props.outpostId ? (
      <OutpostDisband outpostId={props.outpostId} troop={troop} />
    ) : null}
  </>
}

const OutpostDisband: React.FC<{ outpostId: string, troop: Troop }> = ({ outpostId, troop }) => {
  const { data: troops = [] } = useListOutpostTroops(outpostId)
  const row = troops.find(item => item.code === troop.code)
  if (!row) return null
  return <GarrisonDisband location={{ kind: 'outpost', id: outpostId }} troop={troop} free={freeUnits(row)} upkeepPerUnit={row.upkeep_per_hour} />
}

const CityDisband: React.FC<{ cityId: string, troop: Troop }> = ({ cityId, troop }) => {
  const { data: troops = [] } = useListCityTroops(cityId)
  const row = troops.find(item => item.code === troop.code)
  if (!row) return null
  return <GarrisonDisband location={{ kind: 'city', id: cityId }} troop={troop} free={freeUnits(row)} upkeepPerUnit={row.upkeep_per_hour} />
}
