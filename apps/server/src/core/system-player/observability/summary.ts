import type { SystemTickCategory } from '#core/player/system/tick-category'
import type { SystemPlayerTickAttempt } from '#core/system-player/observability/attempt'
import {
  formatMoveTroops,
  formatTransportResources,
  isMovementCategoryWithTroops,
} from '#core/system-player/observability/format-move-troops'

const CATEGORY_LABEL: Record<SystemTickCategory, string> = {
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
  intercept: 'Interception',
  ambush: 'Embuscade',
  redirect: 'Mouvement modifié',
  post_return: 'Retour depuis le terrain',
  occupation_policy: 'Politique d\'occupation',
  occupation_haul: 'Tribut rapatrié',
  occupation_withdraw: 'Occupation levée',
  revolt: 'Révolte',
  disband: 'Démobilisation',
}

function formatCoordinates(payload: Record<string, unknown>): string | null {
  const origin = payload.origin as { x?: number, y?: number } | undefined
  const destination = payload.destination as { x?: number, y?: number } | undefined
  if (origin?.x != null && origin?.y != null && destination?.x != null && destination?.y != null) {
    return `(${origin.x},${origin.y}) → (${destination.x},${destination.y})`
  }
  return null
}

function formatSingleActionDetails(
  category: SystemTickCategory,
  payload: Record<string, unknown>,
): string {
  const details: string[] = []

  if (typeof payload.building_code === 'string') {
    const level_suffix = category === 'upgrade' && typeof payload.building_level === 'number'
      ? ` → niv. ${payload.building_level}`
      : ''
    details.push(`${payload.building_code}${level_suffix}`)
  }
  if (typeof payload.technology_code === 'string') {
    details.push(payload.technology_code)
  }
  if (typeof payload.troop_code === 'string' && !isMovementCategoryWithTroops(category)) {
    details.push(payload.troop_code)
  }
  if (typeof payload.city_name === 'string') {
    details.push(`colonie ${payload.city_name}`)
  } else if (typeof payload.city_id === 'string') {
    details.push(`colonie ${payload.city_id}`)
  }
  if (typeof payload.outpost_id === 'string' && (category === 'make_permanent' || category === 'abandon')) {
    details.push(`avant-poste ${payload.outpost_id}`)
  }
  if (isMovementCategoryWithTroops(category)) {
    const troops_line = formatMoveTroops(payload.move_troops)
    if (troops_line) {
      details.push(troops_line)
    }
  }
  if (category === 'transport') {
    const resources_line = formatTransportResources(payload.resources)
    if (resources_line) {
      details.push(resources_line)
    }
  }

  const coordinates = formatCoordinates(payload)
  if (coordinates) {
    details.push(coordinates)
  }

  const head = CATEGORY_LABEL[category]
  if (details.length === 0) {
    return head
  }
  return `${head} (${details.join(', ')})`
}

export function formatSystemPlayerActionSummary({
  player_name,
  category,
  payload,
}: {
  player_name: string
  category: SystemTickCategory
  payload: Record<string, unknown>
}): string {
  const head = `Joueur système ${player_name} — ${formatSingleActionDetails(category, payload)}`
  return head
}

export function formatSystemPlayerMultiActionSummary({
  player_name,
  committed_actions,
}: {
  player_name: string
  committed_actions: { category: SystemTickCategory, payload: Record<string, unknown> }[]
}): string {
  if (committed_actions.length === 1) {
    return formatSystemPlayerActionSummary({
      player_name,
      category: committed_actions[0].category,
      payload: committed_actions[0].payload,
    })
  }

  const lines = committed_actions.map(
    action => `• ${formatSingleActionDetails(action.category, action.payload)}`,
  )
  return `Joueur système ${player_name} — ${committed_actions.length} actions :\n${lines.join('\n')}`
}

export function formatSystemPlayerIdleSummary({
  player_name,
  attempts,
}: {
  player_name: string
  attempts: SystemPlayerTickAttempt[]
}): string {
  const tried = attempts.map(attempt => CATEGORY_LABEL[attempt.category]).join(' → ')
  return `Joueur système ${player_name} — Aucune action réussie (essais : ${tried})`
}

export function formatSystemPlayerErrorSummary({
  player_name,
  message,
}: {
  player_name: string
  message: string
}): string {
  return `Joueur système ${player_name} — Erreur : ${message}`
}
