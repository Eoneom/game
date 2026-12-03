import type { Rect } from '#onboarding/tutorial/placement'

/** What a step's copy may read: the title of the current Guide step (slice 052), `null` without one. */
export interface StepContext {
  guideTitle: string | null
}

export interface TutorialStep {
  /** `data-tutorial` anchor, or any selector. */
  anchor: string
  /** Tried when the anchor is missing (the Guide strip falls back to the « Objectifs » dock entry). */
  fallback?: string
  /** The world step: the part of the map the panels leave visible (`occludedLeft` cut from the left). */
  world?: boolean
  title: string
  text: (context: StepContext) => string
}

/**
 * « Premiers pas » (slice 066 §5.2): six bubbles on the real interface. They describe where things are, never a game
 * rule beyond the current Guide step's title, which hands over to the Guide.
 */
export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    anchor: '[data-tutorial="resources"]',
    title: 'Vos ressources',
    text: () => 'Bienvenue dans votre colonie. Plastique, champignons, plasma et eau montent en direct, la production par heure inscrite dessous ; l\'énergie compare ce que la ville consomme à ce qu\'elle produit. Un entrepôt plein passe au rouge et ne stocke plus rien : cliquez sur un compteur pour le détail.',
  },
  {
    anchor: '[data-tutorial="world"]',
    world: true,
    title: 'Le monde',
    text: () => 'Autour de votre ville s\'étend la carte. Survolez une case pour un aperçu, cliquez dessus pour ses actions et ses détails : terrain, ressources, occupants. Glissez pour vous déplacer, la molette zoome. Au-delà de ce que vos éclaireurs ont vu, tout dort sous le brouillard : envoyez-les cartographier les environs.',
  },
  {
    anchor: '[data-tutorial="dock"]',
    title: 'Le dock',
    text: () => 'Chaque icône ouvre un panneau. De nouvelles icônes apparaîtront à mesure que la colonie grandit : elles portent la mention « Nouveau » jusqu\'à votre première visite.',
  },
  {
    anchor: '[data-tutorial="main-panel"]',
    title: 'Votre ville',
    text: () => 'Le tableau de bord résume la ville : production, énergie, chantiers, recherches et déplacements en cours. La croix referme le panneau et rend la carte ; le dock le rouvre.',
  },
  {
    anchor: '[data-dock-entry="buildings"]',
    title: 'Bâtiments',
    text: () => 'Tout commence ici. Choisissez un bâtiment : il s\'ouvre dans le panneau de détail avec son coût, sa durée et le bouton « Construire ». Les chantiers lancés s\'affichent sur le tableau de bord.',
  },
  {
    anchor: '[data-tutorial="guide"]',
    fallback: '[data-dock-entry="objectives"]',
    title: 'Le guide prend le relais',
    text: ({ guideTitle }) => [
      'Le guide vous propose une étape à la fois, avec une récompense à la clé.',
      guideTitle ? `Première étape : « ${guideTitle} ».` : 'Ses étapes vous attendent dans Objectifs.',
      'Vous pourrez revoir ces premiers pas depuis le menu du joueur, en haut à droite.',
    ].join(' '),
  },
]

/** The step's anchor element and its rectangle, `null` when missing; the world step loses the panels' width. */
export const readAnchor = (step: TutorialStep, occludedLeft: number): { element: Element, rect: Rect } | null => {
  const element = document.querySelector(step.anchor) ?? (step.fallback ? document.querySelector(step.fallback) : null)
  if (!element) return null
  const box = element.getBoundingClientRect()
  const cut = step.world ? Math.min(occludedLeft, box.width) : 0
  return { element, rect: { left: box.left + cut, top: box.top, width: box.width - cut, height: box.height } }
}
