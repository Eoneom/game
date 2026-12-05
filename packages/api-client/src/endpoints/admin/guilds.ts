import type { AdminGuildsView } from '@server-core/guild/admin-view'
import { GenericResponse } from '../../response'

/** The guild admin read models live in the server core (slice 073). */
export type {
  AdminGuildMember,
  AdminGuildWatched,
} from '@server-core/guild/admin-view'

export type AdminGuildsResponse = GenericResponse<AdminGuildsView>

export type AdminGuildActionResponse = GenericResponse<{ ok: true }>
