/**
 * Placeholder art of the sites (slice 047 conventions): existing pictures stand in until the `/sites/<type>.png`
 * briefs of slice 051 are drawn (follow-up of slice 049).
 */
const SITE_PLACEHOLDER_ART: Record<string, string> = {
  bunker: '/buildings/plastic_warehouse.png',
  convoy: '/troops/light_transporter.png',
  tower: '/buildings/solar_panel.png',
  laboratory: '/buildings/research_lab.png',
  grove: '/buildings/mushroom_farm.png',
  depot: '/buildings/mushroom_warehouse.png',
  ash_altar: '/troops/pyre_pilgrim.png',
  spring: '/buildings/central_inductor.png',
  trace: '/technologies/outpost_logistics.png',
  dig: '/technologies/outpost_expansion.png',
}

export const siteArtSrc = (type: string): string => SITE_PLACEHOLDER_ART[type] ?? '/technologies/outpost_logistics.png'
