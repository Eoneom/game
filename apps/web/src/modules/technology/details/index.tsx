import React from 'react'
import { Technology } from '#types'
import { TechnologyTranslations } from '#technology/translations'
import { technologyImageSrc } from '#technology/image'
import { Requirement } from '#requirement/index'
import { LayoutDetailsContent } from '#ui/layout/details/content'
import { LayoutDetailsAction } from '#ui/layout/details/action'
import { Cost } from '#cost/index'
import { TechnologyDetailsResearch } from '#technology/details/research'
import { EntityHero } from '#ui/entity-hero'
import { LoreText } from '#ui/lore-text'
import { TechnologyCode } from '@eoneom/api-client'
import { fieldRationsEffectLine, rationingEffectLine } from '#troop/upkeep/format'

/** Slice 077: the upkeep technologies show their reduction now and at the next level. */
const upkeepEffectLine = (technology: Technology): string | null => {
  if (technology.code === TechnologyCode.RATIONING) return rationingEffectLine(technology.level)
  if (technology.code === TechnologyCode.FIELD_RATIONS) return fieldRationsEffectLine(technology.level)
  return null
}

interface Props {
  cityId: string
  technology: Technology
}

export const TechnologyDetails: React.FC<Props> = ({ cityId, technology }) => {
  const { name, description, effect } = TechnologyTranslations[technology.code]

  return <>
    <LayoutDetailsContent>
      <EntityHero src={technologyImageSrc(technology.code)} alt="" />
      <div className="space-y-2">
        <h2>{name}</h2>
        <p>{effect}</p>
        {upkeepEffectLine(technology) && <p>{upkeepEffectLine(technology)}</p>}
      </div>
    </LayoutDetailsContent>

    <LayoutDetailsAction>
      <Requirement cityId={cityId} requirements={technology.requirement} />
      <Cost cityId={cityId} {...technology.research_cost}/>
      <TechnologyDetailsResearch cityId={cityId} technology={technology}/>
    </LayoutDetailsAction>

    <LayoutDetailsContent>
      <LoreText>{description}</LoreText>
    </LayoutDetailsContent>
  </>
}
