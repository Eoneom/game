/** Why « Halte » and « Modifier » are refused for a movement (slice 068 §3.1). Relative imports only: re-exported by the API client. */
export type MovementControlBlocker =
  | 'exchange'
  | 'in_battle'
  | 'expedition_waiting'
  | 'terraform'
  | 'guild_delivery'
  | 'not_owner'
  | 'system'
