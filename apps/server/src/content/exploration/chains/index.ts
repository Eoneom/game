import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'
import {
  FIRST_ASH_CENSER_CHAIN,
  FIRST_ASH_CENSER_FRAGMENTS,
} from '#content/exploration/chains/first_ash_censer'
import {
  MOTHER_COMPASS_CHAIN,
  MOTHER_COMPASS_FRAGMENTS,
} from '#content/exploration/chains/mother_compass'
import {
  OSTREL_PRISM_CHAIN,
  OSTREL_PRISM_FRAGMENTS,
} from '#content/exploration/chains/ostrel_prism'
import {
  RAMPART_KEY_CHAIN,
  RAMPART_KEY_FRAGMENTS,
} from '#content/exploration/chains/rampart_key'
import {
  STRAIN_HEART_CHAIN,
  STRAIN_HEART_FRAGMENTS,
} from '#content/exploration/chains/strain_heart'
import {
  VARGA_EYE_CHAIN,
  VARGA_EYE_FRAGMENTS,
} from '#content/exploration/chains/varga_eye'

/** Story chains (slice 051 §6), one module per relic: `chains/<chain_id>.ts`. */
export const CHAINS: ChainDefinition[] = [
  MOTHER_COMPASS_CHAIN,
  STRAIN_HEART_CHAIN,
  RAMPART_KEY_CHAIN,
  FIRST_ASH_CENSER_CHAIN,
  OSTREL_PRISM_CHAIN,
  VARGA_EYE_CHAIN,
]

/** The fragments of every chain (`frag.<chain_id>.<n>`), kept with their chains. */
export const CHAIN_FRAGMENTS: FragmentDefinition[] = [
  ...MOTHER_COMPASS_FRAGMENTS,
  ...STRAIN_HEART_FRAGMENTS,
  ...RAMPART_KEY_FRAGMENTS,
  ...FIRST_ASH_CENSER_FRAGMENTS,
  ...OSTREL_PRISM_FRAGMENTS,
  ...VARGA_EYE_FRAGMENTS,
]
