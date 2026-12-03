import { CombatStrategy, MovementAction } from '@eoneom/api-client'

export const MovementActionLabels: Record<MovementAction, string> = {
  [MovementAction.EXPLORE]: 'Explorer',
  [MovementAction.BASE]: 'Baser',
  [MovementAction.TRANSPORT]: 'Transporter',
  [MovementAction.ATTACK]: 'Attaquer',
  [MovementAction.SPY]: 'Espionner',
  [MovementAction.REINFORCE]: 'Renforcer',
  [MovementAction.EXCHANGE]: 'Convoi de bourse',
  [MovementAction.COLLECT]: 'Récupérer',
  [MovementAction.CARAVAN]: 'Vendre à la caravane',
  [MovementAction.SUPPORT]: 'Soutenir',
  [MovementAction.TERRAFORM]: 'Aménagement',
  [MovementAction.INTERCEPT]: 'Intercepter',
  [MovementAction.AMBUSH]: 'Embuscade',
}

export const CombatStrategyLabels: Record<CombatStrategy, string> = {
  [CombatStrategy.BALANCED]: 'Équilibrée',
  [CombatStrategy.OPENING_STRIKE]: 'Frappe d\'ouverture',
  [CombatStrategy.HOLD_THE_LINE]: 'Tenir la ligne',
  [CombatStrategy.SIEGE_ASSAULT]: 'Assaut de siège',
}
