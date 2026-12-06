import {
  Kysely, sql
} from 'kysely'

/**
 * Slice 074: the Agrandissement (`city_extension`), a structural construction outside the building level cap.
 * Every existing city gets its row at level 0, as `00017_water` did for the water purifier. `building.code` is free
 * text, so no enum changes.
 */
const CITY_EXTENSION_CODE = 'city_extension'

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    INSERT INTO building (city_id, code, level)
    SELECT c.id, ${CITY_EXTENSION_CODE}, 0
    FROM city c
    WHERE NOT EXISTS (
      SELECT 1 FROM building b
      WHERE b.city_id = c.id AND b.code = ${CITY_EXTENSION_CODE}
    )
  `.execute(db)
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Waiting rows name the code, not the row. A finish job of a running Agrandissement level would fail on the missing
  // row: `down` is a rollback for before anyone builds one.
  await sql`DELETE FROM building_upgrade_queue WHERE building_code = ${CITY_EXTENSION_CODE}`.execute(db)
  await sql`DELETE FROM building WHERE code = ${CITY_EXTENSION_CODE}`.execute(db)
}
