/**
 * Catalogue visibility of guild exclusives (slice 056, player decision 2026-11-28): an exclusive is `dormant` for
 * everyone outside its guild, including players without a guild, and dormant exclusives are not listed. Troops and
 * defenses the player still owns stay listed (they keep fighting while dormant), so nothing of theirs disappears.
 */
export const isGuildExclusiveListed = (item: { guild?: { dormant: boolean } }, owned = 0): boolean =>
  !item.guild?.dormant || owned > 0
