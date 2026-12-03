export enum BattleTargetKind {
  FIELD = 'field',
  CITY = 'city',
  OUTPOST = 'outpost',
  /** A movement met in the field by a post (slice 068 §8): an interception or an ambush. */
  MOVEMENT = 'movement',
}
