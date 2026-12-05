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
import { useListCityTroops } from '#troop/hooks'
import { Troop, TroopItem } from '#types'
import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'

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
  | { cityId: string, troop: Troop, readOnly?: false }
  /** Outposts cannot recruit (slice 043): no requirement, cost or recruit form. */
  | { cityId?: undefined, troop: Troop, readOnly: true }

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
  </>
}
