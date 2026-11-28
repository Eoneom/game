/** Bit flags drawn over the terrain of a cell (slice 055 §2 « Features »), stored in `cell.features`. */
export enum Feature {
  RIVER = 'river',
  DRY_RIVERBED = 'dry_riverbed',
  ROAD = 'road',
  BRIDGE = 'bridge',
  DAM = 'dam',
  UNDERGROUND = 'underground',
}

export const FEATURE_BITS: Record<Feature, number> = {
  [Feature.RIVER]: 1,
  [Feature.DRY_RIVERBED]: 2,
  [Feature.ROAD]: 4,
  [Feature.BRIDGE]: 8,
  [Feature.DAM]: 16,
  [Feature.UNDERGROUND]: 32,
}

/** Bit order of the flags, for decoding. */
export const FEATURE_ORDER: readonly Feature[] = [
  Feature.RIVER,
  Feature.DRY_RIVERBED,
  Feature.ROAD,
  Feature.BRIDGE,
  Feature.DAM,
  Feature.UNDERGROUND,
]

export const hasFeature = (flags: number, feature: Feature): boolean => (flags & FEATURE_BITS[feature]) !== 0

export const featureFlags = (features: readonly Feature[]): number => features.reduce((flags, feature) => flags | FEATURE_BITS[feature], 0)

export const featuresOf = (flags: number): Feature[] => FEATURE_ORDER.filter(feature => hasFeature(flags, feature))
