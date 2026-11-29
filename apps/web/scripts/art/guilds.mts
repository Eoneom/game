/**
 * Art briefs of the guild exclusives (slice 056): one picture per playable faction, since each faction dresses
 * the same exclusive its own way (apps/server/src/content/guilds/{confederation,symbiosis,bastion}.ts).
 * Pictures land in `apps/web/public/guilds/<faction_code>/<exclusive code>.webp` (and `-256.webp`).
 */
import type { ArtAsset, KindCode } from './manifest.mts'

type GuildFaction = 'confederation' | 'symbiosis' | 'bastion'

const FACTION_FOLDERS: Record<GuildFaction, string> = {
  confederation: 'the_confederation',
  symbiosis: 'the_symbiosis',
  bastion: 'the_bastion_order',
}

/** The Bastion's guilds read as a military order (knights, brothers, commandery, grey inquisitors). */
const ORDER = 'The guilds of this faction form a stern military order with ranks of knights and brothers.'

interface GuildExclusive {
  code: string
  kind: KindCode
  briefs: Record<GuildFaction, string>
}

const GUILD_EXCLUSIVES: GuildExclusive[] = [
  // Bâtisseurs
  { code: 'builders.workshop', kind: 'building', briefs: {
    confederation: 'An architecture workshop: through its wide glass front, drafting tables, rolled plans and scale models of sand-white polymer buildings; architects at work.',
    symbiosis: 'The chamber of the master roots: an open domed hall at the heart of the city where the oldest giant roots cross and knot together, root weavers studying the knots.',
    bastion: `A planning office: an austere fortified administrative building; through its open windows, stacks of stamped plans, filing cabinets and officers at drafting tables under green lamps. ${ORDER}`,
  } },
  { code: 'builders.engineer', kind: 'portrait', briefs: {
    confederation: 'Construction engineer: a builder in polymer work gloves worn to the weave, a heavy tool chest on the shoulder, beside the timber props of a building site.',
    symbiosis: 'Frame weaver: a calm figure laying a palm on a wall while mycelium thickens and spreads from the hand into the structure.',
    bastion: `Combat sapper: a soldier in a modern white construction hard hat (never a war-era helmet) with a mission order in the breast pocket and a tool belt, directing work on a building site. ${ORDER}`,
  } },
  { code: 'builders.prefab', kind: 'technology', briefs: {
    confederation: 'Prefabrication: moulded sand-white polymer wall panels stacked in a yard, each fitting into the next, a crane lowering one into place on a rising building.',
    symbiosis: 'Structural cuttings: a slab of living mycelium wall cut from a healthy wall and replanted elsewhere, white threads already gripping its new place.',
    bastion: 'Regulation modules: identical olive-drab prefabricated modules of a single standard size on racks, bolted together by a disciplined crew.',
  } },

  // Savants
  { code: 'scholars.library', kind: 'building', briefs: {
    confederation: 'A library: through tall lit windows, polymer shelves full of salvaged books and copied notebooks under low lamps, a loan register on a counter, silent readers.',
    symbiosis: 'A culture library: a round building whose open arches reveal walls of shelves holding thousands of jars of fungal cultures, each hand-labelled with blank labels, glowing faintly.',
    bastion: `Sealed archives: a vault-like building with heavy locked doors; through a barred window, registers under glass and an archivist standing guard. ${ORDER}`,
  } },
  { code: 'scholars.reverse', kind: 'technology', briefs: {
    confederation: 'Reverse engineering: an old-world prototype carefully dismantled on a bench, every screw laid out in rows with blank tags, a researcher sketching it.',
    symbiosis: 'Reading dead strains: fungal threads slowly invading an old electronic device on a table, glowing filaments following its circuits.',
    bastion: 'Reasoned dismantling: a prototype opened step by step on a steel table by an archivist in white gloves, a thick protocol binder open beside it.',
  } },
  { code: 'scholars.method', kind: 'technology', briefs: {
    confederation: 'Method: a large board of pinned notes in columns, several small teams each working at their own table in the same hall.',
    symbiosis: 'Parallel growth: rows of culture trays side by side, each growing a different fungus, readers comparing which grows best.',
    bastion: 'The rule of study: a corridor of identical small offices, one archivist per desk, each with an open file, a clock on the wall.',
  } },

  // Marchands
  { code: 'merchants.house', kind: 'building', briefs: {
    confederation: 'A trading house: through its open front, a counter with a big brass balance and a blank price board; sacks of plastic carried in, crates of goods carried out.',
    symbiosis: 'A sap press: an open shed around a large black-wood press where mushrooms become a binding paste and plastic turns into dark compost, barrels all around.',
    bastion: `A general store: a fortified store with an open counter, shelves of goods and a large blank tariff board on the wall, a quartermaster serving. ${ORDER}`,
  } },
  { code: 'merchants.caravan', kind: 'portrait', briefs: {
    confederation: 'Armoured caravan vehicle, seen close up and filling the frame: a tractor pulling three trailers under thick sand-white polymer shells with teal veins at walking pace across the wasteland, lit by its own headlights, raiders watching from a ridge in the background.',
    symbiosis: 'Burden shell creature: a slow beast with a thick fungal carapace, loaded sky-high with bundles, arrows glancing off its back.',
    bastion: 'Quartermaster van: an armoured, escorted military van with lead seals on its doors, an escort vehicle following it through the dust.',
  } },

  // Convoyeurs
  { code: 'haulers.megahauler', kind: 'portrait', briefs: {
    confederation: 'Megahauler vehicle: an evacuation-convoy chassis stretched twice over, a very long sand-white polymer road train crawling slowly under its cargo.',
    symbiosis: 'Giant fungal beast of burden: an enormous creature grown over three seasons, mountains of cargo grown into its back, walking slowly.',
    bastion: 'Crew tractor: a converted artillery tractor hauling a whole train of flatbed trailers loaded with crates, thick exhaust smoke.',
  } },
  { code: 'haulers.relay', kind: 'building', briefs: {
    confederation: 'A road relay beside a road: a shelter, a water tank and a blank board of passable roads, a convoy of polymer trucks stopping for ten minutes.',
    symbiosis: 'A mycelium node: a crossroads of thick glowing filaments in the ground where porters kneel to feel every trail, a convoy of fungal beasts leaving guided.',
    bastion: `A staging post: a guard post with a vehicle park and a blank timetable board, crews being relieved beside armoured trucks. ${ORDER}`,
  } },

  // Armée
  { code: 'army.elite', kind: 'portrait', briefs: {
    confederation: 'Elite guard: the best of the legion in heavy sand-white polymer armour scarred by three campaigns, rifle at the ready, standing proud.',
    symbiosis: 'Canopy fang: a warrior with bark grafted onto the skin and claws of bone, dropping from tree branches into the enemy ranks.',
    bastion: `Knight of the Breach: a heavily armoured soldier with a large shield embossed with a simple wall shape, no text, advancing step by step. ${ORDER}`,
  } },
  { code: 'army.breacher', kind: 'portrait', briefs: {
    confederation: 'Wall breaker vehicle: a hydraulic ram on tracks with its crew, ramming a city wall.',
    symbiosis: 'Bark ram: a living tree trunk carried by twenty arms, its roots splitting a wall from the inside.',
    bastion: `Mace of the Breach: a huge siege mace mounted on a gun carriage, swung against a wall by six armoured brothers. ${ORDER}`,
  } },
  { code: 'army.barracks', kind: 'building', briefs: {
    confederation: 'Elite barracks: clean dormitories around a drill yard where recruits train in formation, calm instructors watching.',
    symbiosis: 'Den of the fangs: alcoves dug into giant roots where young warriors practise dropping silently from the branches.',
    bastion: `A commandery: a square fortified courtyard with a small chapel and an honour board, recruits drilling in the yard. ${ORDER}`,
  } },

  // Gardiens
  { code: 'wardens.bulwark', kind: 'defense', briefs: {
    confederation: 'Mobile bulwark: a section of sand-white polymer wall on hydraulic jacks moved in front of a breach, taking the hits for the other defenses.',
    symbiosis: 'Bark carapace: a living shell spreading in front of the other defenses, bleeding sap from wounds that close again.',
    bastion: `Shield wall: a mobile section of rampart pushed by armoured brothers in front of threatened guns. ${ORDER}`,
  } },
  { code: 'wardens.heavy_turret', kind: 'defense', briefs: {
    confederation: 'Heavy turret: a huge power-hungry gun mount in a sand-white polymer housing served by four guards, firing, the city windows trembling.',
    symbiosis: 'Thorn maw: a massive fungal outgrowth on the city wall firing volleys of hardened thorns.',
    bastion: `Rampart piece: a large-calibre gun under an armoured cupola, fed continuously by a crew of six brothers. ${ORDER}`,
  } },
  { code: 'wardens.repair', kind: 'building', briefs: {
    confederation: 'A repair workshop: through open doors, spare parts sorted by calibre on racks, welders on call rushing out toward a smoking wall.',
    symbiosis: 'A healing greenhouse: culture tanks visible through its glass where fallen defenses regrow, the greenhouse steaming.',
    bastion: `The forge of the brothers: a forge at the foot of the city wall, its fire never out, molten metal cast into new plates at night. ${ORDER}`,
  } },

  // Fouilleurs
  { code: 'diggers.digger', kind: 'portrait', briefs: {
    confederation: 'Digger: folding shovel, headlamp and sketchbook, climbing out of an excavation with arms full of finds.',
    symbiosis: 'Burrower: a figure sliding out between roots, covered with earth, arms full of finds, glowing filaments showing the way.',
    bastion: `Reliquary brother: an armoured digger in white gloves carrying sealed bags and an inventory register. ${ORDER}`,
  } },
  { code: 'diggers.mapper', kind: 'building', briefs: {
    confederation: 'A map room: through its open front, drawers of old maps and scouts\' surveys, cartographers pinning a large map to the wall.',
    symbiosis: 'A memory network: an open hall carpeted with filaments linked to every explored soil, quivering over one forgotten spot.',
    bastion: `A survey hall: a large table covered with the order's surveys, unexplored areas hatched in red, officers gathered around it. ${ORDER}`,
  } },
  { code: 'diggers.stratigraphy', kind: 'technology', briefs: {
    confederation: 'Stratigraphy: the cut wall of a trench showing layers of soil (ash, then concrete, then old papers below) with a researcher placing markers.',
    symbiosis: 'Reading the layers: fungus digesting a soil core layer by layer and leaving some layers untouched.',
    bastion: 'Strata inventory: soil layers sealed in sample tubes with blank labels, racked in order, an archivist cataloguing them.',
  } },

  // Ombres
  { code: 'shadows.shade', kind: 'portrait', briefs: {
    confederation: 'Shade: a hooded figure half-glimpsed in a crowded market, watching, almost blending into the crowd.',
    symbiosis: 'Silent moult: a figure whose skin takes the colour of leaves and soil, nearly invisible against the undergrowth.',
    bastion: `Grey inquisitor: a stern figure in a long grey coat holding a sealed mission letter, entering a guarded building unchallenged. ${ORDER}`,
  } },
  { code: 'shadows.scavenger', kind: 'portrait', briefs: {
    confederation: 'Scavenger vehicle: an unmarked transport with reinforced skips, loaded with battlefield wreckage, leaving a smoking battlefield.',
    symbiosis: 'Wreck devourer: a creature digesting twisted metal on a battlefield and spitting out clean blocks.',
    bastion: 'Battlefield gleaner: a regulation recovery vehicle with a crane, lifting a wreck onto its bed.',
  } },
  { code: 'shadows.den', kind: 'building', briefs: {
    confederation: 'A hideout: a cellar entrance without any sign in the ruins, decoys and fake plans left in plain sight.',
    symbiosis: 'A blind burrow: tunnel mouths among giant roots, endless galleries closing behind intruders.',
    bastion: `A closed chamber: a grim building with an interrogation room seen through a barred window, a visitor register and silent guards at the door. ${ORDER}`,
  } },
]

export const GUILD_ASSETS: ArtAsset[] = GUILD_EXCLUSIVES.flatMap(exclusive =>
  (Object.keys(exclusive.briefs) as GuildFaction[]).map(faction => ({
    id: `guilds/${FACTION_FOLDERS[faction]}/${exclusive.code}`,
    kind: exclusive.kind,
    faction,
    brief: exclusive.briefs[faction],
  }))
)
