import {
  BuildingCode,
  DefenseCode,
  OutpostType,
  TechnologyCode,
  TroopCode,
} from '@eoneom/api-client'

import { DefenseTranslations } from '#defense/translations'

import { BuildingTranslations } from '#building/translations'
import { TechnologyTranslations } from '#technology/translations'
import { TroopTranslations } from '#troop/translations'

export const TICK_CATEGORY_LABEL = {
  upgrade: 'Amélioration de bâtiment',
  research: 'Recherche technologique',
  recruit: 'Recrutement de troupes',
  defense: 'Construction de défenses',
  explore: 'Mouvement de troupes (exploration)',
  base: 'Mouvement de troupes (installation)',
  make_permanent: 'Avant-poste rendu permanent',
  settle: 'Fondation de ville',
  abandon: 'Avant-poste abandonné',
  transport: 'Transport de ressources',
  spy: 'Espionnage',
  attack: 'Attaque',
  collect: 'Récupération d\'épave',
  order: 'Ordre de Bourse',
  cancel_order: 'Ordre de Bourse annulé',
  caravan: 'Vente à la caravane',
} as const

export type ObservabilityTickCategory = keyof typeof TICK_CATEGORY_LABEL

/** Label of a tick category as the server sends it (a plain string); an unknown category is shown as is. */
export function tickCategoryLabel(category: string): string {
  return Object.hasOwn(TICK_CATEGORY_LABEL, category)
    ? TICK_CATEGORY_LABEL[category as ObservabilityTickCategory]
    : category
}

export function translateBuildingCode(code: BuildingCode): string {
  return BuildingTranslations[code]?.name ?? code
}

export function translateTechnologyCode(code: TechnologyCode): string {
  return TechnologyTranslations[code]?.name ?? code
}

export function translateTroopCode(code: TroopCode): string {
  return TroopTranslations[code]?.name ?? code
}

export function translateOutpostType(type: OutpostType): string {
  if (type === OutpostType.PERMANENT) {
    return 'Permanent'
  }
  if (type === OutpostType.TEMPORARY) {
    return 'Temporaire'
  }
  return type
}

export const RESOURCE_LABEL = {
  plastic: 'Plastique',
  mushroom: 'Champignon',
  plasma: 'Plasma',
} as const

/** French names of the AI goals (slice 058). */
export const AI_GOAL_LABEL: Record<string, string> = {
  defend: 'Défendre',
  core_economy: 'Économie de base',
  unlock_gatherers: 'Débloquer les collecteurs',
  staff_outposts: 'Équiper les avant-postes',
  expand_outposts: 'Étendre les avant-postes',
  prune_outposts: 'Abandonner les mauvais avant-postes',
  found_city: 'Fonder une ville',
  grow_city: 'Développer les nouvelles villes',
  plasma_and_water: 'Plasma et eau',
  fortify: 'Fortifier',
  army: 'Armée',
  raid: 'Raids',
  strike_back: 'Riposte',
  collect_wreckage: 'Récupérer les épaves',
  trade: 'Commerce',
}

export const AI_GOAL_STATUS_LABEL: Record<string, string> = {
  active: 'Actif',
  saving: 'Épargne',
  blocked: 'Bloqué',
  done: 'Atteint',
}

/**
 * Replaces the code tokens of an AI label (`[b:building]`, `[t:technology]`, `[u:unit]`, `[d:defense]`,
 * `[r:resource]`) with their French names.
 */
export function formatAiLabel(label: string): string {
  return label.replace(/\[([btudr]):([a-z_.]+)\]/g, (token, kind: string, code: string) => {
    switch (kind) {
    case 'b':
      return translateBuildingCode(code as BuildingCode)
    case 't':
      return translateTechnologyCode(code as TechnologyCode)
    case 'u':
      return translateTroopCode(code as TroopCode)
    case 'd':
      return DefenseTranslations[code as DefenseCode]?.name ?? code
    case 'r':
      return RESOURCE_LABEL[code as keyof typeof RESOURCE_LABEL] ?? code
    default:
      return token
    }
  })
}
