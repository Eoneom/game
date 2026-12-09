/**
 * Art briefs of every catalogue picture still drawn with a placeholder, written to anchor each picture in the
 * game's world rather than in the reference pictures alone.
 * Sources: specs/051-lore-and-story-content/spec.md §1 (lore bible: the Collapse, the two layers of ruins,
 * factions), specs/036, 037, 039, 025 (faction identities), specs/047-original-artwork/spec.md (art direction,
 * asset checklist), specs/040 (rusty-bunker UI palette).
 * Asset ids are the picture path under `apps/web/public/`, without `.webp` (spec 047 « Optimisation »).
 * Prompts never contain in-game names (they could end up painted as text).
 */
import { GUILD_ASSETS } from './guilds.mts'

/** Rendering shared by every picture of the game. */
export const HOUSE_STYLE = 'Dark, moody digital oil painting for a card of a post-apocalyptic strategy game: painterly brushwork, rich detail and gritty textures (rust, dust, cracked concrete, worn canvas), low-key lighting with deep shadows and strong chiaroscuro, warm sepia, amber and rust tones glowing out of the darkness, smoky atmospheric haze. Grounded and believable like a dark concept-art painting. Not a comic book and not a cartoon: no bold black outlines, no cel shading, no flat colour fills; not glossy 3D, not photographic.'

/** The world every picture belongs to (051 §1). */
export const WORLD = 'The world: about sixty years after the Collapse, which people caused themselves through decades of global warming and runaway artificial intelligence. The summers never cooled: the land is dry, dusty and scorched, with heat haze, dust storms and smoky, burning dusks. Survivors live in the ruins of our own era (glass office towers, data-centre campuses, highways, solar farms, server racks, air-conditioning units, shipping containers) and of the Collapse years (burned halls, scorched craters, evacuation barricades). Everything they own is salvaged, patched and repurposed; the only advanced energy is the plasma cell, rebuilt from the old world, glowing violet-blue. A world rebuilt by hand, not a futuristic one.'

export const RULES = 'Square 1:1 picture. One clear subject in the centre with a strong silhouette and clear value contrast, readable as a 56-pixel thumbnail; keep everything important inside the central 80 % because the picture is cropped to a square card. Dark, low-key background: a dusk, storm or smoke-filled sky or a dim interior, never a pale or bright sky, never pure black or pure white. Full-bleed painting: no frame, no border, no rounded corners. No text, letters, numbers, logos, insignia, flags, brand names or watermarks anywhere, and no stencils or markings that look like letters: signs, screens, plates and labels stay blank. Original designs only. No outer space, no starfields, no spaceships, no magic.'

export const REFERENCE_NOTE = 'The attached pictures come from the same game: match their rendering, line work and level of detail, never their subjects. Where they disagree with this description (palette, setting, technology), follow the description.'

export interface Kind {
  composition: string
  /** Paths under `apps/web/public/`, sent to the model as style references. */
  references: string[]
}

const RUSTY_BUNKER = 'Rusty-bunker palette: rust, amber, weathered chrome, sodium light, a dark smoky dusk sky.'

export const KINDS = {
  technology: {
    composition: `Technology card: the picture shows a technology at work (a device, a bench, a process) inside a survivors' workshop, laboratory or test yard built in the ruins, lit by work lamps. Not a portrait: a worker may appear, small, seen from the side or from behind, for scale. ${RUSTY_BUNKER} A few cyan screen glows at most.`,
    references: ['technologies/architecture.webp', 'technologies/outpost_logistics.webp', 'technologies/photovoltaic_optimization.webp'],
  },
  building: {
    composition: `Building card: the exterior of one building of a survivors' city, seen in three-quarter view from slightly above like a diorama, the whole structure inside the frame, standing on cracked ground among the ruins of our era. Its function must be obvious at a glance, even as a small thumbnail: wide-open doors, large windows, an open side or a busy yard plainly show what it produces, stores or does (its goods, machines and workers), so it could never be mistaken for another building. Built from salvaged concrete, steel sheets, shipping containers and pipes; signs of life: lit windows, workers, smoke, cables. ${RUSTY_BUNKER}`,
    references: ['buildings/central_inductor.webp', 'buildings/research_lab.webp', 'buildings/solar_panel.webp'],
  },
  defense: {
    composition: `Defense card: one defensive work on the edge of a survivors' city, seen in three-quarter view from slightly above, the patched rooftops of the city and the ruined skyline of old glass towers behind it. ${RUSTY_BUNKER}`,
    references: ['buildings/central_inductor.webp', 'buildings/solar_panel.webp', 'buildings/research_lab.webp'],
  },
  portrait: {
    composition: 'Unit card: a person shown from the waist up or three-quarter length, turned slightly to the side, in the setting of their faction; a creature, vehicle or swarm is shown whole and in action, filling the frame.',
    references: ['troops/explorer.webp', 'troops/legionnaire.webp', 'troops/settler.webp'],
  },
  site: {
    composition: `Exploration site card: one abandoned place in the wasteland outside the cities, seen in three-quarter view from slightly above, the whole place inside the frame; ruins of our era, dust, heat haze, nobody around (at most one tiny scout for scale). ${RUSTY_BUNKER}`,
    references: ['buildings/central_inductor.webp', 'technologies/outpost_logistics.webp', 'buildings/solar_panel.webp'],
  },
  faction: {
    composition: 'Faction picture of the signup screen: a wide establishing scene that sets the mood of one faction, its people at home in their own setting at dusk: a few figures (never a close portrait; faces small, in shadow or turned away) before their settlement, convoy or fortifications, the place itself telling who they are. The picture is shown both as a square and cropped to a wide 2:1 banner: keep the figures and every key shape inside the middle half of the height; the top quarter (sky) and the bottom quarter (ground) may be cut away.',
    references: ['sites/convoy.webp', 'buildings/mushroom_farm.webp', 'technologies/outpost_logistics.webp'],
  },
  relic: {
    composition: 'Relic card: a single legendary object from the old world resting on dark cloth or stone, dramatic side light, still-life composition, the object filling the centre of the frame, a warm dark-brown background.',
    references: ['technologies/replication_catalyst.webp', 'technologies/architecture.webp', 'technologies/photovoltaic_optimization.webp'],
  },
} satisfies Record<string, Kind>

export type KindCode = keyof typeof KINDS

export interface Faction {
  look: string
  /** Style references used for portraits; the first one is added to the kind's references otherwise. */
  references: string[]
}

export const FACTIONS = {
  confederation: {
    look: 'Faction: heirs of a civilian cooperative that ran the evacuation convoys of the Collapse years. Their technology is grown from living polymer: smooth sand-white composite shells, organic-looking biopolymer joints, thin teal bioluminescent veins, warm desert-orange accents. Tidy, maintained, clean lines, far less rust than anyone else. Setting: wind-swept sand and ruins under a dark burnt-orange dusk.',
    references: ['troops/explorer.webp', 'troops/legionnaire.webp', 'troops/settler.webp'],
  },
  symbiosis: {
    look: 'Faction: descendants of the field workers of a soil-restoration programme and of the refugees who learned to live with an engineered fungus made to capture carbon and digest plastic, which escaped its fields during the heat years. Bodies, clothes and gear are fused with mycelium: white filaments, caps, gills, shelf fungi, drifting spores; old agronomist coveralls and respirators half-swallowed by growth; plastic waste dissolving into white threads. Palette: damp ochre, bone white, moss green, faint bioluminescent cyan-green. Setting: shaded, humid ruins overgrown with fungus, spore haze in shafts of light. Patient, calm and alive: strange, but never horror or rot.',
    references: ['troops/farmer.webp', 'troops/settler.webp', 'troops/explorer.webp'],
  },
  bastion: {
    look: 'Faction: heirs of the army regiment that guarded the data-centre campuses under an emergency lockdown doctrine during the Collapse years. Restored military hardware of our own decades, nothing from the world wars (modern rounded ballistic helmets, plate carriers, armoured trucks, modern main battle tanks, artillery) patched with riveted plates and kept running for sixty years; olive drab, gunmetal, khaki canvas, sandbags, concrete barriers; no markings, numbers or insignia at all. Disciplined, heavy, slow and unyielding. Setting: fortified ruins and old campus perimeter fences under a dark, smoky sky, fires on the horizon.',
    references: ['troops/legionnaire.webp', 'troops/light_transporter.webp', 'troops/explorer.webp'],
  },
  ash: {
    look: 'Faction: a cult born from the survivors of the great fires of the Collapse, who hold ash sacred and call plasma "cold fire". Ritual objects cut from scrap and plasma-cell casings, bells, censers, ash-grey cloth, bone; charcoal and ember-red palette, smoke. Solemn, unsettling and violent; blood and ritual wounds are allowed.',
    references: ['troops/ash_emissary.webp', 'troops/pyre_pilgrim.webp', 'troops/penitent_horde.webp'],
  },
  singularity: {
    look: 'Faction: machine minds descended from the artificial intelligence that ran the power grid and the cooling during the Collapse years, and from its copies; survivors call them the Echoes. Their bodies are assembled from the hardware of the old data-centre campuses: server blades, cooling fans, fibre-optic cables, rack frames, armour plates of cold grey and gunmetal, thin cyan optics as the only light. Clean, dark, well-kept metal with almost no rust. Unlike the rest of the world, this faction is cold: blue-grey light and steel tones replace the warm sepia and amber. Precise, silent, inhuman, never cute. Setting: dark ruined towers and dead data-centre halls under a stormy blue-grey sky, ash in the wind.',
    references: ['troops/seeker.webp', 'troops/war_machine.webp', 'troops/prime_unit.webp'],
  },
} satisfies Record<string, Faction>

export type FactionCode = keyof typeof FACTIONS

export interface ArtAsset {
  id: string
  kind: KindCode
  faction?: FactionCode
  brief: string
}

/** Two style references; a picture being redrawn is never its own reference (the model would copy it). */
/**
 * Named selections. `base`: one picture per faction plus one building, technology and relic, drawn first to set
 * the new look; once picked and pushed, they become the references of their families.
 */
export const BATCHES: Record<string, string[]> = {
  base: [
    'troops/legionnaire',
    'troops/root_warden',
    'troops/grenadier',
    'troops/ash_emissary',
    'troops/war_machine',
    'buildings/mushroom_farm',
    'technologies/plasma_containment',
    'relics/varga_eye',
  ],
}

export const assetReferences =(asset: ArtAsset): string[] => {
  const notSelf = (path: string): boolean => path !== `${asset.id}.webp`
  const kindReferences = KINDS[asset.kind].references.filter(notSelf)
  if (!asset.faction) {
    return kindReferences.slice(0, 2)
  }
  const factionReferences = FACTIONS[asset.faction].references.filter(notSelf)
  return asset.kind === 'portrait' ? factionReferences.slice(0, 2) : [kindReferences[0], factionReferences[0]]
}

export const buildPrompt = (asset: ArtAsset, extra?: string, withReferences = true): string =>
  [
    HOUSE_STYLE,
    WORLD,
    KINDS[asset.kind].composition,
    asset.faction ? FACTIONS[asset.faction].look : '',
    `Subject: ${asset.brief}`,
    extra ? `Additional direction: ${extra}` : '',
    RULES,
    withReferences ? REFERENCE_NOTE : '',
  ]
    .filter(Boolean)
    .join('\n\n')

export const ASSETS: ArtAsset[] = [
  // ── Pictures already on main, redrawn for consistency ────────────────────

  // Buildings
  { id: 'buildings/central_inductor', kind: 'building', brief: "The city's central inductor: a colossal electromagnetic core inside a reinforced concrete ring, forcing matter apart into plasma; heavy cables running out to the city, violet-blue plasma light pulsing through vents, warning lamps. Unstable and hungry for power." },
  { id: 'buildings/cloning_factory', kind: 'building', brief: 'A cloning factory: a long armoured hall built from shipping containers and old hospital modules; through its tall glass front, rows of growth vats glowing pale green, each holding the dim silhouette of a floating human body; tubes and pumps on the roof, attendants in aprons at the door.' },
  { id: 'buildings/mushroom_farm', kind: 'building', brief: 'A mushroom farm: open-sided terraces of humid grow beds under patched tarps and old greenhouse frames, covered in huge, plainly visible clusters of pale mushrooms; misting pipes, warm grow lamps, farmers carrying baskets overflowing with mushrooms.' },
  { id: 'buildings/mushroom_warehouse', kind: 'building', brief: 'A mushroom warehouse: a cool storehouse dug half into the ground, insulated with salvaged panels and old air-conditioning units; its wide-open loading doors reveal shelves packed with crates of mushrooms, and workers carry more full crates down the ramp.' },
  { id: 'buildings/plastic_warehouse', kind: 'building', brief: 'A plastic warehouse: a fenced depot of corrugated steel whose open front and yard reveal towering stacks of compressed bales of brightly coloured plastic; a forklift and a gantry crane moving bales.' },
  { id: 'buildings/recycling_plant', kind: 'building', brief: 'A recycling plant: conveyors climbing into a rusty shredding tower, mountains of old-world plastic waste (bottles, phone casings, packaging) fed in on one side, clean coloured plastic flakes pouring out into bins on the other, smoke and work lights.' },
  { id: 'buildings/research_lab', kind: 'building', brief: 'A research laboratory: a patched-up building of salvaged glass panels and concrete whose large lit windows reveal lab benches, glowing flasks, microscopes and screens; antennas and a small dish on the roof, researchers in lab coats at the door.' },
  { id: 'buildings/solar_panel', kind: 'building', brief: 'A solar field: rows of salvaged solar panels of mismatched sizes on welded racks across a dusty plain at the edge of the city, cables gathered into a junction box, a worker wiping dust off the panels as a red sun sinks into the haze.' },

  // Technologies
  { id: 'technologies/architecture', kind: 'technology', brief: "An architect's drafting table in a workshop: hand-drawn plans of a fortified city district pinned down with tools, a small scale model of patched buildings made from scrap, a desk lamp; the architect leaning over it, seen from the side." },
  { id: 'technologies/outpost_expansion', kind: 'technology', brief: 'A campaign map table seen from above: a hand-drawn map of the wasteland with small model outposts linked to the city by taut strings, pins, a compass and a ruler, lamp light.' },
  { id: 'technologies/outpost_logistics', kind: 'technology', brief: 'A busy outpost supply depot under a salvaged awning: crates, barrels and sacks sorted on shelves and pallets, a pulley lifting a net of supplies, a logistician checking a ledger.' },
  { id: 'technologies/photovoltaic_optimization', kind: 'technology', brief: "A technician's bench: a cracked solar cell being re-soldered under a magnifying lamp, a measuring instrument with a needle dial, spare cells sorted in trays, sunlight through a dusty window." },
  { id: 'technologies/replication_catalyst', kind: 'technology', brief: 'A laboratory bench of the cloning factory: glass flasks and a large vial of glowing green catalyst being dosed drop by drop into a nutrient bath through copper tubing, gauges and valves.' },

  // Troops — La Confédération
  { id: 'troops/explorer', kind: 'portrait', faction: 'confederation', brief: 'Scout: a lightly equipped woman with binoculars and a headset, a scarf over her shoulders, crouched on a ridge above the ruins, ready to move fast and unseen.' },
  { id: 'troops/settler', kind: 'portrait', faction: 'confederation', brief: 'Founder: a cheerful colonist carrying an enormous backpack of tools, seed pouches, bedroll and supplies to found a new city, walking towards the horizon.' },
  { id: 'troops/light_transporter', kind: 'portrait', faction: 'confederation', brief: 'Carrier vehicle: a light cargo buggy with a sand-white polymer shell and teal veins, crates strapped on its back, a driver in desert gear at the wheel, dust behind.' },
  { id: 'troops/farmer', kind: 'portrait', faction: 'confederation', brief: 'Cultivator: a weathered farmer in a wide-brimmed hat holding a crate of freshly picked mushrooms in the warm grow tunnel of an outpost.' },
  { id: 'troops/recycler', kind: 'portrait', faction: 'confederation', brief: 'Salvager: a worker in orange coveralls and goggles sorting plastic scraps on a conveyor at an outpost, gloved hands full of clean flakes.' },
  { id: 'troops/legionnaire', kind: 'portrait', faction: 'confederation', brief: 'Line infantry: an organo-synthetic soldier in armour of sand-white living polymer with teal veins and orange accents, helmet and rifle, standing firm at the head of a garrison.' },
  { id: 'troops/interceptor', kind: 'portrait', faction: 'confederation', brief: 'Fast attacker: a light fighter with a back-mounted thruster pack and a short carbine, launching forward in a burst of speed, built to strike first.' },
  { id: 'troops/shock_trooper', kind: 'portrait', faction: 'confederation', brief: 'Shock unit: an elite breacher in heavy polymer armour, gauntlets crackling with electric arcs, charging through a breach in a wall.' },
  { id: 'troops/assault_behemoth', kind: 'portrait', faction: 'confederation', brief: 'Siege unit: an organo-mechanical colossus on legs, sand-white polymer plates over a heavy frame, teal veins, a siege cannon on its shoulder, advancing heavily under fire.' },

  // Troops — La Singularité
  { id: 'troops/seeker', kind: 'portrait', faction: 'singularity', brief: 'Scout: a slim hooded reconnaissance machine with a cloak of cable mesh and binocular optics, slipping between the ruins unseen.' },
  { id: 'troops/assembler', kind: 'portrait', faction: 'singularity', brief: 'Founder: a heavy builder machine with many arms carrying rack frames, cable drums and machine parts to raise a new machine city.' },
  { id: 'troops/hauler', kind: 'portrait', faction: 'singularity', brief: 'Carrier: a squat cargo machine on treads, its body a stack of old server racks used as cargo bays.' },
  { id: 'troops/harvester', kind: 'portrait', faction: 'singularity', brief: 'Cultivator: a spindly machine with delicate manipulator arms extracting mushrooms from grow beds and sealing them into containers.' },
  { id: 'troops/reclaimer', kind: 'portrait', faction: 'singularity', brief: 'Salvager: a machine with grinding jaws and magnetic arms tearing plastic and metal from a heap of dead electronics.' },
  { id: 'troops/war_machine', kind: 'portrait', faction: 'singularity', brief: 'Siege unit: an autonomous assault platform, heavy, slow and armoured, gun arms and a single cyan optic slit, striding over rubble.' },
  { id: 'troops/disruptor', kind: 'portrait', faction: 'singularity', brief: 'Shock unit: a light, agile harassment machine emitting jamming pulses of cyan light from its antennae.' },
  { id: 'troops/prime_unit', kind: 'portrait', faction: 'singularity', brief: 'Line infantry: an elite humanoid synthetic soldier, tireless, armour of grey plates over bundles of fibre-optic cable, identical units in formation fading into the haze behind it.' },
  { id: 'troops/striker_drone', kind: 'portrait', faction: 'singularity', brief: 'Fast attacker: a swarm of fast flying drones with energy blades, cooling-fan rotors and cyan optics, diving to strike then breaking away.' },

  // Troops — La Liturgie des cendres
  { id: 'troops/ash_emissary', kind: 'portrait', faction: 'ash', brief: 'Scout: a messenger masked with wax and soot, hooded in ash-grey rags, listening to the ruins at dusk.' },
  { id: 'troops/pyre_pilgrim', kind: 'portrait', faction: 'ash', brief: 'Founder: a pilgrim carrying charred relics bound to a staff and a smoking censer, walking to found an altar-city.' },
  { id: 'troops/bone_cart', kind: 'portrait', faction: 'ash', brief: 'Carrier: a creaking cart built from ribs and blessed scrap metal, loaded with bundles, pulled by hooded penitents.' },
  { id: 'troops/spore_acolyte', kind: 'portrait', faction: 'ash', brief: 'Cultivator: an acolyte in a beaked ash mask tending mushrooms incubated as living offerings in ash bowls.' },
  { id: 'troops/scrap_lector', kind: 'portrait', faction: 'ash', brief: 'Salvager: a hooded reader of scrap with a headband of braided copper cables and small circuit boards, deciphering the plastic of a dead machine carcass with ritual tools.' },
  { id: 'troops/penitent_horde', kind: 'portrait', faction: 'ash', brief: 'Line infantry: a dense horde of hooded penitents with barbed-wire whips and banners of ash cloth, chanting hoarsely, holding the line.' },
  { id: 'troops/wraith_lancer', kind: 'portrait', faction: 'ash', brief: 'Fast attacker: a pale lancer striking silently out of the ash mist, a long lance tipped with a glowing ember, the body half dissolving into the mist.' },
  { id: 'troops/hemorrhage_cultist', kind: 'portrait', faction: 'ash', brief: 'Shock unit: a frenzied cultist with ritual blades in both hands, robes and arms covered in crimson ritual markings and fresh cuts, blood dripping from the blades, wild eyes.' },
  { id: 'troops/cinder_titan', kind: 'portrait', faction: 'ash', brief: 'Siege unit: a colossus of dead embers and fused scrap, dull red glowing cracks in a charcoal body, advancing like a slow fall.' },

  // ── Pictures still drawn with a placeholder ──────────────────────────────

  // Technologies (047)
  { id: 'technologies/ballistic_alloys', kind: 'technology', brief: 'A forge bench in a bunker workshop: salvaged steel from old guardrails and car frames being re-tempered, glowing armour-piercing slugs cooling in a quench tray, a shower of orange sparks, hammer and tongs.' },
  { id: 'technologies/organic_plating', kind: 'technology', brief: 'Armour plates grown on mycelium in glass culture vats lined along a laboratory wall; a finished plate, pale, ribbed and chitin-like, hangs drying on a rack; lab lamps and tubing.' },
  { id: 'technologies/tactical_propulsion', kind: 'technology', brief: 'A back-mounted plasma thruster pack clamped to a test stand in a scorched yard, a jet of violet-blue plasma exhaust, scorch marks on the concrete; an engineer in welding goggles watches from behind a shield plate, small, for scale.' },
  { id: 'technologies/fortification', kind: 'technology', brief: 'A cut-away section of a city wall on a building site: scrap concrete laced with rebar, layered armour plates, redundant firing cables running inside the wall like veins; tools and a crane hook nearby.' },
  { id: 'technologies/advanced_recycling', kind: 'technology', brief: 'A fine sorting line in a recycling hall: a conveyor of shredded plastic waste from the old world (bottle caps, phone casings, packaging), magnetic drums and optical sorters with small cyan lamps splitting clean plastic flakes into separate bins.' },
  { id: 'technologies/agronomy', kind: 'technology', brief: 'Humidity-controlled grow racks of mushrooms in an old underground car park, misting nozzles, substrate gauges, warm grow lights glowing through the mist.' },
  { id: 'technologies/storage_compression', kind: 'technology', brief: 'A hydraulic press compacting loose plastic into dense cubes, neat stacks of compressed bales strapped with steel bands, a large brass pressure dial.' },
  { id: 'technologies/plasma_containment', kind: 'technology', brief: 'A magnetic containment ring holding a stable sphere of plasma in a reinforced chamber, field emitters around it, a calm violet-blue glow reflecting on wet concrete.' },
  { id: 'technologies/espionage', kind: 'technology', brief: 'A hidden observer lying in the ruins of a glass office tower at dusk, binoculars raised, beside an improvised listening relay: a wire antenna strung between broken window frames, a headset and a salvaged radio. Dusk light and instrument glow.' },
  { id: 'technologies/detection', kind: 'technology', brief: 'A perimeter watch post at night: vibration sensors staked in the ground, proximity beacons blinking on poles, a round scope screen showing faint blips inside a sandbagged hut. Night blues with amber and cyan instrument glow.' },
  // Slice 076: placeholder derived from the photovoltaic optimisation picture until generated.
  { id: 'technologies/meteorology', kind: 'technology', brief: 'A rooftop weather station in the ruins at dusk: a wind vane and cup anemometer on a salvaged mast, a rack of small rockets on a launch rail aimed at a low cloud, a technician reading a barometer and a paper chart pinned to a board; cloud edges lit amber.' },

  // Buildings (047, 051 §9)
  { id: 'buildings/command_center', kind: 'building', brief: 'A command centre: a fortified command bunker half-sunk into the ruins of an office block, radio masts and salvaged satellite dishes on its roof, warm light leaking from firing slits over a map table inside, couriers running in and out of the armoured door.' },
  { id: 'buildings/underground_shelter', kind: 'building', brief: 'An underground shelter: a reinforced hatch and a concrete ramp leading under the ruins to sealed vault doors, survivors carrying crates of supplies down by lamplight.' },
  { id: 'buildings/city_wall', kind: 'building', brief: 'The city wall, the limit of the city: a dry ditch, an earth embankment and a long wall of welded scrap (car doors, container panels, blank road signs) with a guarded gate and a walkway, stretching off frame on both sides.' },
  // Slice 074: placeholder derived from the city wall picture until generated.
  { id: 'buildings/city_extension', kind: 'building', brief: 'A city pushing back its edges: a new district rising beyond an old scrap wall that is being taken down, scaffolding of salvaged pipes, cranes lifting container modules into place, freshly cleared ground staked out with cords, workers carrying wall panels outward to a new line further on.' },
  { id: 'buildings/water_purifier', kind: 'building', brief: 'A water purifier: charcoal filter towers built from old water tanks, salvaged membranes stretched on frames and glass solar stills, water trickling visibly from stage to stage into a large tank of clear water, the only clean blue in the scene; people filling canisters at a tap.' },
  { id: 'buildings/trading_post', kind: 'building', brief: 'A trading post: an armoured counter behind a steel grille where a trader and a customer exchange goods, ledgers and brass scales on the sill, stacks of water canisters and resource crates, carriers loading goods onto carts outside.' },
  { id: 'buildings/terraforming_station', kind: 'building', brief: 'A terraforming station: drilling rigs and water pumps beside a patch of ruins being reclaimed, terraced seed beds under shade nets, rows of salvaged mirrors angled to the sun, workers spreading compost; the only green and wet ground in a grey cityscape.' },
  { id: 'buildings/reliquary', kind: 'building', brief: 'A reliquary: a reinforced vault built into the ruins of a laboratory; through its half-open heavy door, a single strange relic rests on a pedestal in a soft glow; salvaged lab equipment and two guards outside.' },
  // Slice 076: placeholder derived from the research lab picture until generated.
  { id: 'buildings/radiation_dome', kind: 'building', brief: 'An anti-radiation dome over a city block: a wide lattice of salvaged steel ribs covered with overlapping lead-lined panels and old mirror sheets, ventilation fans and filters at its base, a faint shimmer of heat on its skin, workers patching a panel from a cherry picker.' },

  // Troops — La Symbiose (047)
  { id: 'troops/drifting_spore', kind: 'portrait', faction: 'symbiosis', brief: 'Scout creature: a drifting spore pod the size of a person floating on the wind over the ruins, sensory filaments trailing beneath it, eye-like gills along its cap watching the ground.' },
  { id: 'troops/seed_bearer', kind: 'portrait', faction: 'symbiosis', brief: 'Founder: a hooded colonist in faded field coveralls carrying a glowing mycelium seed bulb in a harness on their back, roots and filaments trailing to the ground behind them.' },
  { id: 'troops/mycelial_porter', kind: 'portrait', faction: 'symbiosis', brief: 'Carrier creature: a slow, gentle fungal beast of burden with broad padded feet, bundles and crates grown into the mycelium of its back.' },
  { id: 'troops/symbiont_grower', kind: 'portrait', faction: 'symbiosis', brief: 'Cultivator: a calm person with small mushrooms growing from their shoulders and forearms, carefully harvesting caps from their own skin into a woven basket.' },
  { id: 'troops/decomposer', kind: 'portrait', faction: 'symbiosis', brief: 'Salvager creature: a squat creature digesting plastic debris, its translucent belly full of coloured plastic flakes dissolving into white threads, mandibles chewing an old plastic crate.' },
  { id: 'troops/root_warden', kind: 'portrait', faction: 'symbiosis', brief: 'Line infantry: a warrior fused with roots that anchor into the ground at their feet, bark-like armour, holding a large shield of woven roots and mycelium.' },
  { id: 'troops/spore_swarm', kind: 'portrait', faction: 'symbiosis', brief: 'Fast attacker: a hunting cloud of spores shaped like a striking predator, its head lunging forward, motion streaks behind it over the ruins.' },
  { id: 'troops/fungal_colossus', kind: 'portrait', faction: 'symbiosis', brief: 'Siege creature: a towering mass of mycelium crushing a scrap-metal city wall under its weight, caps and fruiting bodies along its spine, debris falling.' },
  { id: 'troops/toxic_howler', kind: 'portrait', faction: 'symbiosis', brief: 'Shock creature: swollen translucent vocal sacs on its throat, spitting a yellow-green paralytic mist from its open mouth.' },

  // Troops — L'Ordre du Bastion (047)
  { id: 'troops/sentinel', kind: 'portrait', faction: 'bastion', brief: 'Scout: a lookout perched on top of a ruined tower, modern ballistic helmet and binoculars raised, a backpack radio with a whip antenna, a long desert poncho flapping in the hot wind.' },
  { id: 'troops/field_engineer', kind: 'portrait', faction: 'bastion', brief: 'Founder: a surveyor with a theodolite on a tripod and a bundle of stakes, tracing the foundations of a new bastion on cracked ground, rolled plans under the arm.' },
  { id: 'troops/supply_truck', kind: 'portrait', faction: 'bastion', brief: 'Carrier vehicle: an old armoured military truck patched with riveted plates, canvas cover over its cargo bed, jerrycans strapped along its sides, driving through dust.' },
  { id: 'troops/quartermaster', kind: 'portrait', faction: 'bastion', brief: 'Cultivator: a quartermaster with a clipboard checking stacked ration crates and mushroom beds in a bunker storeroom, reading glasses, rolled-up sleeves.' },
  { id: 'troops/scrapper', kind: 'portrait', faction: 'bastion', brief: 'Salvager: a soldier in a welding mask cutting up the carcass of an old-world car with a cutting torch, sparks flying, salvage piled behind.' },
  { id: 'troops/grenadier', kind: 'portrait', faction: 'bastion', brief: 'Line infantry: heavily armoured soldier, modern rounded ballistic helmet of our era, thick plate vest, grenade bandolier across the chest, rifle held at the ready, an immovable stance.' },
  { id: 'troops/dragoon', kind: 'portrait', faction: 'bastion', brief: 'Fast attacker: a modern armoured all-terrain quad bike with a mounted machine gun racing across the wasteland, rider in a modern helmet and goggles, a long dust trail.' },
  { id: 'troops/siege_tank', kind: 'portrait', faction: 'bastion', brief: 'Siege vehicle: a modern main battle tank of our decades with an angular welded turret, restored piece by piece, mismatched armour plates and slat armour, long gun, treads grinding over rubble.' },
  { id: 'troops/mobile_mortar', kind: 'portrait', faction: 'bastion', brief: 'Shock unit: a towed heavy mortar and its crew in action, one soldier loading a shell, muzzle flash, crates of shells beside them.' },

  // Defenses (047)
  { id: 'defenses/rampart', kind: 'defense', brief: 'Salvaged concrete blocks stacked and welded together with steel straps into a thick, ugly wall.' },
  { id: 'defenses/turret', kind: 'defense', brief: 'A heavy gun on a pivot mount behind a shield plate on top of the wall, its ammunition belt fed from below.' },
  { id: 'defenses/minefield', kind: 'defense', brief: 'The approach strip outside the wall: half-buried charges, warning stakes and a tripwire glinting at dusk.' },
  { id: 'defenses/plasma_battery', kind: 'defense', brief: "A heavy cannon cabled to the city's central inductor, its coils charging with a violet-blue plasma glow." },
  { id: 'defenses/shield_generator', kind: 'defense', brief: "Tall emitter pylons projecting a faint shimmering dome over the city's rooftops, an incoming shell deflected in a burst of light." },
  { id: 'defenses/mycelium_wall', kind: 'defense', faction: 'symbiosis', brief: 'A living wall of intertwined fungal filaments at the edge of the city, a cut section visibly regrowing white threads, caps along the top.' },
  { id: 'defenses/spore_cloud', kind: 'defense', faction: 'symbiosis', brief: 'A toxic spore haze rising from fungal vents along the city walls, the blurred silhouettes of attackers lost inside it.' },
  { id: 'defenses/field_artillery', kind: 'defense', faction: 'bastion', brief: 'Restored old-world heavy guns dug in behind sandbags and concrete barriers on the city edge, range stakes in front, crew at the breech.' },
  { id: 'defenses/barbed_wire', kind: 'defense', faction: 'bastion', brief: 'Coils of barbed wire on iron stakes in front of a city wall, snagged debris and torn cloth, long shadows from a low sun.' },
  { id: 'defenses/railgun', kind: 'defense', faction: 'confederation', brief: "A long electromagnetic acceleration rail in a smooth sand-white composite housing on the city rampart, teal bioluminescent conduits running back to the city's inductor." },
  { id: 'defenses/holo_decoy', kind: 'defense', faction: 'confederation', brief: 'Sleek sand-white projectors along a rampart walkway casting translucent teal silhouettes of soldiers.' },

  // Exploration sites (051 §2)
  { id: 'sites/bunker', kind: 'site', brief: 'A collapsed concrete shelter from the heat years, half-buried in a ruined slope, a sealed blast door with rust streaks, faint light through a crack.' },
  { id: 'sites/convoy', kind: 'site', brief: 'Three trucks jack-knifed on a broken highway, shipping containers spilled, tarps flapping in the hot wind, no readable logo.' },
  { id: 'sites/tower', kind: 'site', brief: 'A tilted concrete tower leaning over the ruins, a broken antenna still on top, dust haze, sodium-orange dusk.' },
  { id: 'sites/laboratory', kind: 'site', brief: 'A clean white laboratory and data-centre wing of the old world, half-swallowed by ruins and sand, rows of dark server racks behind cracked glass, a decontamination airlock still glowing teal, faded warning stripes.' },
  { id: 'sites/grove', kind: 'site', faction: 'symbiosis', brief: 'Twisted trees fused with shelf fungi, bioluminescent spores floating in the air of a shaded hollow.' },
  { id: 'sites/depot', kind: 'site', faction: 'bastion', brief: 'A fenced army cache: olive hangars behind barbed wire, sandbags, a mined approach, no markings at all.' },
  { id: 'sites/ash_altar', kind: 'site', faction: 'ash', brief: 'A stone altar of fused scrap and bone, ash bowls, hanging bells, red ember light at dusk.' },
  { id: 'sites/spring', kind: 'site', brief: 'A rocky basin of clear water rising from below, a soft violet-blue plasma glow under the surface where a cracked plasma-cell casing lies half-buried in the silt.' },
  { id: 'sites/trace', kind: 'site', brief: 'A marked path winding through ruins, a chalk symbol drawn on a broken wall to guide scouts (a symbol only, no letters).' },
  { id: 'sites/dig', kind: 'site', brief: 'An excavation trench in the ruins, shovels and picks, cut cables sticking out of the earth, a cracked concrete slab being lifted.' },

  // Relics (051 §5, §9)
  { id: 'relics/mother_compass', kind: 'relic', faction: 'confederation', brief: 'A compass with a shell of sand-white living polymer and thin teal veins, its needle set on a small old circuit chip; it steered the evacuation convoys through the storms of the Collapse.' },
  { id: 'relics/strain_heart', kind: 'relic', faction: 'symbiosis', brief: 'A glass laboratory capsule with a faded blank label, holding the mother culture of the fungus: a pale mass that glows slowly, like a heartbeat.' },
  { id: 'relics/rampart_key', kind: 'relic', faction: 'bastion', brief: 'A heavy olive-drab military command module the size of a book, a glass memory-lattice core visible through a small window; it could lock down any vital site.' },
  { id: 'relics/first_ash_censer', kind: 'relic', faction: 'ash', brief: 'A blackened censer cut from the casing of a plasma cell, ember glow inside, a trail of ash and smoke; it never cools.' },
  { id: 'relics/ostrel_prism', kind: 'relic', brief: 'A clear crystal lens grown for months in a plasma furnace, held in a precise laboratory mount, a faint violet-blue plasma halo around it.' },
  { id: 'relics/varga_eye', kind: 'relic', brief: 'The sealed core of an old artificial intelligence: a fist-sized sphere of polished black glass and clean brushed steel, no rust, with a closed shutter ring like an eyelid and a blank serial plate, no light at all; dormant and ominous.' },

  // Factions (signup screen, slices 002 and 062): `public/factions/<faction_code>.webp`, one per playable faction.
  { id: 'factions/the_confederation', kind: 'faction', faction: 'confederation', brief: 'Heirs of the evacuation convoys, always on the move: at dusk a column of sand-white polymer cargo buggies and walkers, drivers with scarves over their faces, leaves a tidy rebuilt town of patched towers and salvaged solar panels; a founder carrying an enormous backpack and a scout on a ridge with binoculars lead the way across the sand towards the site of a new city. Orderly, hopeful, rebuilding city after city with what the ruins leave.' },
  { id: 'factions/the_symbiosis', kind: 'faction', faction: 'symbiosis', brief: 'Colonists fused with mycelium who never quite die but grow back: in the shaded ruins of an old underground car park turned grow-field, figures in agronomist coveralls and respirators half-swallowed by white filaments tend clusters of huge pale mushrooms; plastic waste dissolves into white threads at their feet; behind them their city rises out of the ruins like a forest of shelf fungi, spore haze in shafts of light. Many, patient, calm and alive.' },
  { id: 'factions/the_bastion_order', kind: 'faction', faction: 'bastion', brief: 'The last heirs of an army that never yields a wall: a fortified city behind concrete barriers, sandbags and old campus perimeter fences; a column of restored modern tanks and armoured trucks with mismatched riveted plates rolls out of the gate while soldiers in rounded helmets and plate carriers hold the wall beside dug-in heavy guns; searchlights cut the smoke, fires on the horizon. Heavy, slow, disciplined, unbreakable.' },

  // ── Guild exclusives (slice 056), one picture per faction: guilds.mts ──────────
  ...GUILD_ASSETS,
]
