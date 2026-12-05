import React, { useState } from 'react'
import { DefenseListEntry } from '@eoneom/api-client'

import { DefenseTranslations, formatAttackByRound } from '#defense/translations'
import { defenseImageSrc } from '#defense/image'
import { maxBuildableCount } from '#defense/capacity'
import { useBuildDefense, useCityDefenses } from '#defense/hooks'
import { Requirement } from '#requirement/index'
import { useRequirement } from '#requirement/hook'
import { Cost } from '#cost/index'
import { hasEnoughResources } from '#city/helper'
import { useGetCity } from '#city/hooks'
import { Button } from '#ui/button'
import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { LayoutDetailsAction } from '#ui/layout/details/action'

interface Props {
  cityId: string
  defense: DefenseListEntry
}

export const DefenseDetails: React.FC<Props> = ({ cityId, defense }) => {
  const { data: city } = useGetCity(cityId)
  const { data } = useCityDefenses(cityId)
  const build = useBuildDefense(cityId)
  const [ count, setCount ] = useState(1)
  const { isRequirementMet } = useRequirement({ cityId, requirement: defense.requirement })

  const { name, description, effect } = DefenseTranslations[defense.code]
  const attackByRound = formatAttackByRound(defense.attack_by_round)
  const capacity = data?.capacity ?? { total: 0, used: 0, queued: 0 }
  const maxCount = maxBuildableCount({ capacity, points: defense.points })
  const ongoing = data?.ongoing_build ?? null
  const queueLimit = data?.build_queue_limit ?? 0
  const canEnqueue = Boolean(ongoing) && (data?.build_queue.length ?? 0) < queueLimit
  const cost = {
    plastic: count * defense.cost.plastic,
    mushroom: count * defense.cost.mushroom,
    plasma: count * defense.cost.plasma,
  }
  const fits = count >= 1 && count <= maxCount
  const canStart = !ongoing && fits && isRequirementMet && hasEnoughResources({ city: city ?? null, cost })
  // Slice 070 §3.3: an occupied city builds no defense and its queue is frozen until the occupation ends.
  const occupied = Boolean(city?.occupation)
  const canBuild = !occupied && (ongoing ? canEnqueue && fits : canStart)

  return <>
    <LayoutDetailsContent>
      <EntityHero src={defenseImageSrc(defense.code)} alt={name} />
      <div className="space-y-2">
        <h2>{name}</h2>
        <p>{effect}</p>
      </div>
    </LayoutDetailsContent>

    <LayoutDetailsAction>
      <Requirement cityId={cityId} requirements={defense.requirement} />
      <Cost
        cityId={cityId}
        plastic={cost.plastic}
        mushroom={cost.mushroom}
        plasma={cost.plasma}
        duration={count * defense.cost.duration}
      />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[7rem] flex-col gap-1">
          <span className="field-label">Quantité (max {maxCount})</span>
          <input
            type="number"
            className="field-input field-input--number w-28"
            value={count}
            min={1}
            max={Math.max(1, maxCount)}
            onChange={event => {
              const value = Number.parseInt(event.target.value, 10)
              setCount(Number.isNaN(value) || value <= 0 ? 1 : value)
            }}
          />
        </label>
        <Button
          disabled={!canBuild}
          onClick={() => {
            build.mutate({ code: defense.code, count })
            setCount(1)
          }}
        >
          {ongoing ? 'Ajouter à la file' : 'Construire'}
        </Button>
      </div>
      {occupied ? (
        <p className="m-0 text-meta text-danger" role="status">Ville occupée : construction des défenses bloquée et file gelée jusqu&apos;à la fin de l&apos;occupation.</p>
      ) : null}
      {maxCount === 0 ? (
        <p className="m-0 text-meta text-amber-dim">Capacité de l&apos;enceinte atteinte : améliorez l&apos;enceinte.</p>
      ) : null}
    </LayoutDetailsAction>

    <LayoutDetailsContent>
      <ul className="m-0 grid list-none grid-cols-2 gap-1 p-0 text-body text-amber-dim sm:grid-cols-4">
        <li>Attaque <span className="font-mono text-amber">{defense.attack}</span></li>
        <li>Vie <span className="font-mono text-amber">{defense.life || '—'}</span></li>
        <li>Points <span className="font-mono text-amber">{defense.points}</span></li>
        <li>{defense.armed ? 'Armée' : 'Non armée'}</li>
      </ul>
      {attackByRound && (
        <p className="m-0 text-body text-amber-dim">
          Attaque par tour (1 → 5) : <span className="font-mono text-amber">{attackByRound}</span>
        </p>
      )}
      <p className="m-0 text-body text-amber-dim">
        Dans la ville : <span className="font-mono text-amber">{defense.count}</span>
      </p>
      <LoreText>{description}</LoreText>
    </LayoutDetailsContent>
  </>
}
