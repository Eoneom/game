import {
  Kysely, sql
} from 'kysely'

const GUILD = [
  'builders.engineer',
  'merchants.caravan',
  'haulers.megahauler',
  'army.elite',
  'army.breacher',
  'diggers.digger',
  'shadows.shade',
  'shadows.scavenger',
]

/** `TroopService.rosterFor` when this migration was written: faction units, plus guild units for playable factions. */
const ROSTERS: Record<string, string[]> = {
  the_confederation: [
    'explorer',
    'settler',
    'light_transporter',
    'farmer',
    'recycler',
    'legionnaire',
    'interceptor',
    'shock_trooper',
    'assault_behemoth',
    ...GUILD,
  ],
  the_symbiosis: [
    'drifting_spore',
    'seed_bearer',
    'mycelial_porter',
    'symbiont_grower',
    'decomposer',
    'root_warden',
    'spore_swarm',
    'fungal_colossus',
    'toxic_howler',
    ...GUILD,
  ],
  the_bastion_order: [
    'sentinel',
    'field_engineer',
    'supply_truck',
    'quartermaster',
    'scrapper',
    'grenadier',
    'dragoon',
    'siege_tank',
    'mobile_mortar',
    ...GUILD,
  ],
  the_technological_singularity: [
    'seeker',
    'assembler',
    'hauler',
    'harvester',
    'reclaimer',
    'war_machine',
    'disruptor',
    'prime_unit',
    'striker_drone',
  ],
  the_ash_liturgy: [
    'ash_emissary',
    'pyre_pilgrim',
    'bone_cart',
    'spore_acolyte',
    'scrap_lector',
    'penitent_horde',
    'wraith_lancer',
    'hemorrhage_cultist',
    'cinder_titan',
  ],
}

/**
 * Fix: a captured city kept only the attacker's surviving stacks, so its new owner could not recruit any other unit
 * there (`troop:not-found`). Captures now give the new owner the whole roster of its faction (zero-count rows, as at
 * founding); this backfills the cities captured before. Only cities whose current owner attacked them get rows, and
 * only the codes that owner has no stationed row of on the city cell.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  const pairs = sql.join(Object.entries(ROSTERS).flatMap(([
    faction_code,
    codes,
  ]) => codes.map(code => sql`(${faction_code}, ${code})`)))

  await sql`
    INSERT INTO troop (player_id, cell_id, code, count, movement_id)
    SELECT c.player_id, c.cell_id, roster.code, 0, NULL
    FROM city c
    JOIN player p ON p.id = c.player_id
    JOIN (VALUES ${pairs}) AS roster(faction_code, code) ON roster.faction_code = p.faction_code
    WHERE EXISTS (
        SELECT 1 FROM battle b
        WHERE b.target_kind = 'city' AND b.target_id = c.id AND b.attacker_player_id = c.player_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM troop t
        WHERE t.cell_id = c.cell_id AND t.player_id = c.player_id AND t.code = roster.code AND t.movement_id IS NULL
      )
  `.execute(db)
}

/** Nothing to undo: the zero-count rows cannot be told apart from the ones a founding or a capture writes. */
export async function down(): Promise<void> {
  // no-op
}
