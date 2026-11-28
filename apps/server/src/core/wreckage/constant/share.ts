import { DefenseCode } from '../../defense/constant/code'

/** Share of each destroyed unit's resource cost left on the cell as wreckage (slice 048). Water is never wreckage. */
export const WRECKAGE_SHARE = {
  plastic: 0.30,
  mushroom: 0.15,
  plasma: 0.20,
} as const

/** Defenses consumed by their own use: nothing is left of them (minefields, holo decoys). */
export const WRECKAGE_EXCLUDED_DEFENSES: readonly DefenseCode[] = [
  DefenseCode.MINEFIELD,
  DefenseCode.HOLO_DECOY,
]

/** Haul and pickup order: scarcest first. */
export const WRECKAGE_HAUL_ORDER = [
  'plasma',
  'plastic',
  'mushroom',
] as const

/** Duration of a « Récupérer » on the origin's own cell (local pickup), in seconds before the game time scale. */
export const WRECKAGE_LOCAL_COLLECT_SECONDS = 300
