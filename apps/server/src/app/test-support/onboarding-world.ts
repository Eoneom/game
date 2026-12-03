import { vi } from 'vitest'
import { Factory } from '#adapter/factory'
import { BattleRecordPort } from '#app/port/battle-record'
import { GuildPort } from '#app/port/guild'
import { Repository } from '#app/port/repository/generic'
import type {
  DockCounts,
  DockEntryRow,
  OnboardingPlayer
} from '#app/port/repository/onboarding'
import { BuildingCode } from '#core/building/constant/code'
import { DockEntryCode } from '#core/onboarding/constant'
import { EMPTY_BATTLE_RECORD } from '#core/player/battle-record'
import { TechnologyCode } from '#core/technology/constant/code'
import { TechnologyEntity } from '#core/technology/entity'
import { TroopCode } from '#core/troop/constant/code'

export const PLAYER_ID = '11111111-1111-4111-8111-111111111111'
export const OTHER_PLAYER_ID = '22222222-2222-4222-8222-222222222222'
export const SYSTEM_PLAYER_ID = '33333333-3333-4333-8333-333333333333'

/** Player creation time of the fixtures. */
export const CREATED_AT = Date.UTC(2026, 10, 1, 9, 0)

const player = (id: string, name: string, extra: Partial<OnboardingPlayer> = {}): OnboardingPlayer => ({
  id,
  name,
  system_controlled: false,
  created_at: CREATED_AT,
  tutorial_state: 'pending',
  tutorial_closed_at: null,
  tutorial_closed_step: null,
  ...extra,
})

const EMPTY_COUNTS: DockCounts = {
  defenses_owned: 0,
  movements_in_progress: 0,
  reports: 0,
  letters_received: 0,
  journal_fragments: 0,
  exchange_orders: 0,
  alliance_invitations: 0,
  world_events_now: 0,
  world_events_ended: 0,
}

/**
 * In-memory world of slice 066 specs: the player rows with their tutorial, `player_dock_entry`, the counters, and the
 * state reads of the dock conditions (building, technology and troop levels, Guide rows, counts, guild, alliance,
 * battle record, world journal entries).
 */
export class OnboardingWorld {
  players: OnboardingPlayer[] = [
    player(PLAYER_ID, 'Rivet'),
    player(OTHER_PLAYER_ID, 'Morn', { tutorial_state: 'preexisting' }),
    player(SYSTEM_PLAYER_ID, 'Harrow', {
      system_controlled: true,
      tutorial_state: 'preexisting',
    }),
  ]
  dock = new Map<string, DockEntryRow[]>()
  counters = new Map<string, Record<string, number>>()
  building_levels: Partial<Record<BuildingCode, number>> = {
    [BuildingCode.RECYCLING_PLANT]: 1,
    [BuildingCode.MUSHROOM_FARM]: 1,
  }
  technology_levels: Partial<Record<TechnologyCode, number>> = {}
  troops: Partial<Record<TroopCode, number>> = {}
  guide: { code: string, status: string }[] = [
    {
      code: 'guide_recycling',
      status: 'active',
    } 
  ]
  counts: DockCounts = { ...EMPTY_COUNTS }
  in_guild = false
  in_alliance = false
  battles_fought = 0
  world_entries: string[] = []

  /** Every state read made, by name (`building`, `guide`, `counts`…). */
  reads: string[] = []

  rows(player_id = PLAYER_ID): DockEntryRow[] {
    return this.dock.get(player_id) ?? []
  }

  counter(player_id: string, code: string): number {
    return this.counters.get(player_id)?.[code] ?? 0
  }

  setCounter(player_id: string, code: string, value: number): void {
    this.counters.set(player_id, {
      ...(this.counters.get(player_id) ?? {}),
      [code]: value,
    })
  }

  repository(): Repository {
    // The fakes below close over the world they mutate.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const world = this
    const findPlayer = (id: string): OnboardingPlayer => {
      const found = world.players.find(candidate => candidate.id === id)
      if (!found) throw new Error('player:not-found')
      return found
    }
    return {
      onboarding: {
        getPlayer: vi.fn(async (id: string) => ({ ...findPlayer(id) })),
        listDockEntries: vi.fn(async ({ player_id }: { player_id: string }) => world.rows(player_id).map(row => ({ ...row }))),
        insertDockEntries: vi.fn(async ({
          player_id, entries, revealed_at, seen_at,
        }: { player_id: string, entries: DockEntryCode[], revealed_at: number, seen_at: number | null }) => {
          const rows = world.rows(player_id)
          for (const entry of entries) {
            if (!rows.some(row => row.entry === entry)) {
              rows.push({
                entry,
                revealed_at,
                seen_at,
              })
            }
          }
          world.dock.set(player_id, rows)
        }),
        markDockEntrySeen: vi.fn(async ({
          player_id, entry, at,
        }: { player_id: string, entry: DockEntryCode, at: number }) => {
          const row = world.rows(player_id).find(candidate => candidate.entry === entry)
          if (row && row.seen_at === null) row.seen_at = at
        }),
        closeTutorial: vi.fn(async ({
          player_id, outcome, step, at,
        }: { player_id: string, outcome: 'completed' | 'skipped', step: number, at: number }) => {
          const found = findPlayer(player_id)
          if (found.tutorial_state !== 'pending') return
          found.tutorial_state = outcome
          found.tutorial_closed_step = step
          found.tutorial_closed_at = at
        }),
        readDockCounts: vi.fn(async () => {
          world.reads.push('counts')
          return { ...world.counts }
        }),
        listPlayersToBackfill: vi.fn(async ({
          version, objective_version, after_id, limit,
        }: { version: number, objective_version: number, after_id: string | null, limit: number }) => world.players
          .filter(candidate => !candidate.system_controlled
            && world.counter(candidate.id, 'meta:backfill_version') >= objective_version
            && world.counter(candidate.id, 'meta:dock_backfill_version') < version)
          .map(candidate => candidate.id)
          .sort()
          .filter(id => !after_id || id > after_id)
          .slice(0, limit)),
      },
      player_counter: {
        raiseTo: vi.fn(async ({
          player_id, values,
        }: { player_id: string, values: Record<string, number> }) => {
          for (const [
            code,
            value,
          ] of Object.entries(values)) {
            world.setCounter(player_id, code, Math.max(world.counter(player_id, code), value))
          }
        }),
        listByPlayer: vi.fn(async ({ player_id }: { player_id: string }) => ({ ...(world.counters.get(player_id) ?? {}) })),
      },
      player_objective: {
        listByPlayer: vi.fn(async () => {
          world.reads.push('guide')
          return world.guide.map(row => ({ ...row }))
        }),
      },
      building: {
        getMaxLevelsForPlayer: vi.fn(async () => {
          world.reads.push('building')
          return { ...world.building_levels }
        }),
      },
      technology: {
        list: vi.fn(async ({ player_id }: { player_id: string }) => {
          world.reads.push('technology')
          return Object.entries(world.technology_levels).map(([
            code,
            level,
          ]) => TechnologyEntity.create({
            id: `tech-${code}`,
            code: code as TechnologyCode,
            player_id,
            level: level ?? 0,
          }))
        }),
      },
      troop: {
        sumCountsByCodeForPlayer: vi.fn(async () => {
          world.reads.push('troop')
          return { ...world.troops }
        }),
      },
      alliance: {
        findMembership: vi.fn(async () => {
          world.reads.push('alliance')
          return world.in_alliance ? { alliance_id: 'alliance-1' } : null
        }),
      },
      journal: {
        listWorldEntries: vi.fn(async () => {
          world.reads.push('world_entries')
          return world.world_entries.map(entry_code => ({
            entry_code,
            world_event_id: null,
            unlocked_at: CREATED_AT,
          }))
        }),
      },
    } as unknown as Repository
  }

  install(): this {
    vi.spyOn(Factory, 'getRepository').mockReturnValue(this.repository())
    vi.spyOn(Factory, 'runInTransaction').mockImplementation(fn => fn())
    const battle_record: BattleRecordPort = {
      get: async () => {
        this.reads.push('battles')
        return {
          ...EMPTY_BATTLE_RECORD,
          attacks_won: this.battles_fought,
        }
      },
      backfillDone: async () => true,
    }
    vi.spyOn(Factory, 'getBattleRecordPort').mockReturnValue(battle_record)
    vi.spyOn(Factory, 'getGuildPort').mockReturnValue({
      membershipOf: async () => {
        this.reads.push('guild')
        return this.in_guild ? {
          faction_code: 'the-confederation',
          guild_code: 'builders',
        } : null
      },
    } as unknown as GuildPort)
    return this
  }
}
