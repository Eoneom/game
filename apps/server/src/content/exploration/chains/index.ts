import type {
  ChainDefinition,
  FragmentDefinition,
} from '#content/exploration/schema'

/**
 * Story chains (slice 051 §6), one module per relic once written: `chains/<chain_id>.ts`. Empty until slice 051's
 * chain pack lands; `chain_start` outcomes then fall back to a loose `before` fragment (slice 049).
 */
export const CHAINS: ChainDefinition[] = []

/** The fragments of every chain (`frag.<chain_id>.<n>`), kept with their chains. */
export const CHAIN_FRAGMENTS: FragmentDefinition[] = []
