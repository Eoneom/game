import { TechnologyCode } from '@eoneom/api-client'

/**
 * Slice 027 / 029 / 030 technologies have no dedicated artwork yet: reuse a related existing picture
 * until it lands (follow-ups tracked in specs/027-military-economy-technologies/spec.md,
 * specs/029-city-defenses/spec.md and specs/030-intelligence/spec.md).
 */
const placeholder_image_src: Partial<Record<TechnologyCode, string>> = {
  // Guild technologies (slice 056): placeholders until the guild art lands (047 follow-up).
  [TechnologyCode.BUILDERS_PREFAB]: '/technologies/architecture.png',
  [TechnologyCode.SCHOLARS_REVERSE]: '/technologies/replication_catalyst.png',
  [TechnologyCode.SCHOLARS_METHOD]: '/technologies/architecture.png',
  [TechnologyCode.DIGGERS_STRATIGRAPHY]: '/technologies/outpost_expansion.png',
  [TechnologyCode.BALLISTIC_ALLOYS]: '/troops/war_machine.png',
  [TechnologyCode.ORGANIC_PLATING]: '/troops/legionnaire.png',
  [TechnologyCode.TACTICAL_PROPULSION]: '/troops/interceptor.png',
  [TechnologyCode.ADVANCED_RECYCLING]: '/buildings/recycling_plant.png',
  [TechnologyCode.AGRONOMY]: '/buildings/mushroom_farm.png',
  [TechnologyCode.STORAGE_COMPRESSION]: '/buildings/plastic_warehouse.png',
  [TechnologyCode.PLASMA_CONTAINMENT]: '/buildings/central_inductor.png',
  [TechnologyCode.FORTIFICATION]: '/troops/assault_behemoth.png',
  [TechnologyCode.ESPIONAGE]: '/troops/explorer.png',
  [TechnologyCode.DETECTION]: '/buildings/research_lab.png',
}

export const technologyImageSrc = (code: TechnologyCode): string => {
  return placeholder_image_src[code] ?? `/technologies/${code}.png`
}
