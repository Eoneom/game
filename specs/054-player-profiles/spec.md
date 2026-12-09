# Slice 054 — Player profiles

**Status**: Implemented on `main` (slice 054): migration `00025_player_profiles` (`player.created_at` backfilled from the earliest trace, `player_battle_record`, generic `data_backfill`, and the `battle.movement_id` foreign key dropped so battle rows survive their outcome), `recordBattleStats` in the outcome transaction (pure `battleRecordDeltas`), the resumable boot backfill job `player.battle-record.backfill`, `BattleRecordPort` and an empty `PlayerAchievementPort` until 052, `GET /player/:player_id/profile`, alliance `members`, `spy_owner.id`, targets `owner_player_id`, and the web profile page with « Mon profil » and profile links on every listed surface. See [Implementation notes](#implementation-notes).

**Index**: Player profiles

## Summary

Every Player gets a **public profile page** (FR *profil*) that any signed-in player can open by clicking a name anywhere in the game. Decisions: [`docs/richness-decisions.md`](../../docs/richness-decisions.md) (« Player profiles »).

| Block | Content |
| --- | --- |
| **Identity** | Name, faction, alliance `[TAG]` and name, join date, rank in each ranking category ([`034`](../034-rankings/spec.md)), number of cities. |
| **Achievements** (« Succès ») | Public achievements unlocked through [`052`](../052-quests-and-achievements/spec.md), with their tier (Bronze, Argent, Or) and unlock date, and the title the player chose. |
| **Battle record** (FR *palmarès*) | Attacks won / lost / drawn, defenses held / lost, enemy units destroyed, own units lost, and the biggest battle. |

**Relics and Journal progress are never shown** ([`049`](../049-exploration-sites-events/spec.md) and [`050`](../050-relics/spec.md) own that data, and the private achievements of [`052`](../052-quests-and-achievements/spec.md) stay off the profile).

Today a name is a dead end: rankings open the compose form ([`034`](../034-rankings/spec.md)), the chat menu offers « Écrire / Bloquer / Signaler » ([`032`](../032-messaging/spec.md)), and nothing else links anywhere. This slice adds the route, the `GET /player/:player_id/profile` endpoint, the battle record counters, a `player.created_at` column, and links from every place that shows a player name.

**Depends on**: [`002`](../002-player-session-auth/spec.md) (players), [`016`](../016-system-controlled-players/spec.md) (system players), [`024`](../024-player-combat-pvp/spec.md) (battles, `applyBattleOutcomes`), [`029`](../029-city-defenses/spec.md) (defenses in losses), [`032`](../032-messaging/spec.md) (mail, chat menu, block), [`033`](../033-alliances/spec.md) (alliance tags, members, reinforcements), [`034`](../034-rankings/spec.md) (ranks, resource value, military credit split), [`041`](../041-app-shell-navigation/spec.md) (empire routes, menu), [`043`](../043-catalogue-card-grids/spec.md) (card grid pattern), [`044`](../044-world-map-revamp/spec.md) (map drawer, hover card), [`052`](../052-quests-and-achievements/spec.md) (achievement catalogue, unlocked tiers and titles). Referenced by [`052`](../052-quests-and-achievements/spec.md) (battle achievements and tasks read `player_battle_record`), [`053`](../053-world-events/spec.md) (horde battles count like any battle).

**Implementation order** (the seven richness slices, one migration each in this order): [`048`](../048-battle-wreckage/spec.md) (`00024_battle_wreckage`) → **054** (`00025_player_profiles`) → [`052`](../052-quests-and-achievements/spec.md) (`00026_objectives`) → [`049`](../049-exploration-sites-events/spec.md) (`00027_exploration_sites`) → [`050`](../050-relics/spec.md) (`00028_relics`) → [`051`](../051-lore-and-story-content/spec.md) (content only, no migration) → [`053`](../053-world-events/spec.md) (`00029_world_events`). No hard dependency forces another order: every call from an earlier slice into a later one goes through a port bound to a no-op until the later slice ships. This slice comes **before 052** because `player_battle_record` is the single source of battle statistics that 052's achievements and tasks read (`BattleRecordPort`), and its one backfill must be done before 052's. Until 052 ships, the « Succès » block reads an achievements port bound to an empty list: `achievements` is empty, `title_code` is null and the block shows its empty state.

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Route** | `/player/$playerId`, an empire-wide route like `/ranking` ([`041`](../041-app-shell-navigation/spec.md)). The menu gets an entry « Mon profil ». |
| **Audience** | Any signed-in player. Blocking ([`032`](../032-messaging/spec.md)) does not hide a profile. |
| **Identity** | Name, faction, alliance (`[TAG]` + name, linked), join date (day), ranks per category (rank / ranked players, points, 24 h change), number of cities. Outposts, city names and coordinates are **not** listed. |
| **Achievements** | Unlocked **public** achievements only, every earned tier with its date, and the chosen title, read through 052's data contract (`PlayerAchievementView`, `title_code`). Locked and private achievements are not shown on anyone's profile. |
| **Battle record** | Counters in a new table `player_battle_record`, maintained in `applyBattleOutcomes` in the same transaction as the military credit. It is the **single source of truth for battle statistics**: [`052`](../052-quests-and-achievements/spec.md) reads it through `BattleRecordPort` and keeps no battle counter of its own. **Backfilled** once from the `battle` table, which is never purged; this is the only battle backfill. |
| **Hidden** | Relics, Journal progress, private achievements, resources, troops, buildings, technologies, online status, last activity. |
| **System players** | They have a profile: identity without ranks or join date, the battle record and no achievements, under the badge « Contrôlé par le système ». |
| **Caching** | No server cache. `Cache-Control: private, max-age=60`. Web `staleTime` 60 s. The viewer's own profile is invalidated on `battle:finished` and `objective:completed` ([`052`](../052-quests-and-achievements/spec.md)). |

## Vocabulary

Add to `CONTEXT.md`:

> **Profile**:
> The public page of a Player (FR *profil*): identity, achievements and battle record. It never shows what the Player owns.
> _Avoid_: account, user page, card
>
> **Battle record**:
> A Player's battle counters (FR *palmarès*): attacks won, lost and drawn, defenses held and lost, units destroyed and lost, and the biggest battle.
> _Avoid_: stats, history, score

## Page

### Layout at 1920 × 1080

```
┌ MENU ─────┬──────────────────────────────────────────────────────────────────────────────────────┐
│ ...       │ [faction emblem]  [ABC] Rivet · « Bâtisseur »               [Écrire] [Bloquer]        │
│ Classements│ La Confédération · Alliance Les Rouilleurs [ABC] · Inscrit le 3 sept. 2026 · 4 villes │
│ Mon profil◄├──────────────────────────────────────────────┬───────────────────────────────────────┤
│           │ CLASSEMENTS                                   │ PALMARÈS                              │
│           │ Général    12ᵉ / 340   ▲2   1 284 pts         │ Attaques   18 gagnées · 4 perdues · 1 │
│           │ Économie    9ᵉ / 340   =      912 pts         │ Défenses   11 tenues · 2 perdues      │
│           │ Militaire  31ᵉ / 340   ▼5     372 pts         │ Unités détruites   4 812              │
│           ├──────────────────────────────────────────────┤ Unités perdues     2 095              │
│           │ SUCCÈS (12)                                   │ Plus grande bataille                  │
│           │ [badge][badge][badge][badge]                  │  14 oct. · Défense contre [XYZ] Morn  │
│           │ [badge][badge][badge][badge]   ← 043 grid     │  Victoire · 812 unités détruites      │
│           │ [badge][badge][badge][badge]                  │  ≈ 2 140 pts de pertes                │
└───────────┴──────────────────────────────────────────────┴───────────────────────────────────────┘
```

| Area | Content |
| --- | --- |
| Header | Faction emblem, `[TAG] Name` (`allianceDisplayName`, faction colour), the chosen title when set (e.g. « Bâtisseur », the gold-tier title of [`052`](../052-quests-and-achievements/spec.md); private achievements show the title text only), actions. Second line: faction name, « Alliance <name> [TAG] » linking to `/alliance/$allianceId` (or « Sans alliance »), « Inscrit le <date> », « <n> ville(s) ». |
| Actions | « Écrire » → `/inbox/mail?view=compose&to=<name>` (hidden for system players and on the viewer's own profile). « Bloquer » / « Débloquer » ([`032`](../032-messaging/spec.md), hidden on the own profile and for system players). The own profile shows the note « Voici ce que les autres joueurs voient. » |
| « Classements » | One row per category, Général / Économie / Militaire: « 12ᵉ / 340 », change (▲n / ▼n / =, as on the rankings page), points, linking to `/ranking?category=…&kind=player&page=<page>`. Not ranked → « Non classé ». Before the first snapshot → « Classement en cours de calcul ». |
| « Succès » | Card grid using the 043 card component in a compact variant (`CatalogueCard`, 4 columns at 1920), one card per achievement at its highest tier: badge art, name, tier (« Bronze » / « Argent » / « Or »), « Argent · 14 oct. 2026 » (backfilled tiers: « Argent · avant le 1 déc. 2026 »). Clicking a card opens a popover listing the tier history (« Bronze · 2 sept. », « Argent · 14 oct. ») and the achievement description from 052's catalogue (`ACHIEVEMENTS`). Sorted by latest unlock first. Empty → « Aucun succès pour l'instant. » |
| « Palmarès » | Counters (definitions below) and the biggest battle card. Zeros show as « 0 », and no battle at all shows « Aucune bataille ». |

French dates use the existing date helpers (`formatDate`, day precision for the join date).

### Links to profiles

Every player name shown below becomes a link to `/player/$playerId`, styled like other text links:

| Surface | Change | Data |
| --- | --- | --- |
| Rankings ([`034`](../034-rankings/spec.md), `modules/ranking/page.tsx`) | Player name → profile (it opened the compose form before; « Écrire » now lives on the profile). | `entity.id` already present |
| Chat author menu ([`032`](../032-messaging/spec.md), `communication/chat/panel.tsx`) | New first item « Voir le profil » before « Écrire / Bloquer / Signaler ». | `message.author.id` |
| Mail ([`032`](../032-messaging/spec.md), `communication/mail/details.tsx`, `list.tsx`) | Sender and recipient names in the details header link. List rows stay plain (the whole row opens the letter). | `sender.id`, `recipient.id` |
| Block list (`communication/block/list.tsx`) | Names link. | `id` |
| Own alliance members ([`033`](../033-alliances/spec.md), `alliance/my-alliance.tsx`) | Member names link. | `member.player_id` |
| Public alliance view (`alliance/public-view.tsx`) | Chef name links. **New member list** (name, role), names linking (closes the 034 follow-up « no member list »). | `GET /alliance/:alliance_id` gains `members` (API below) |
| Battle reports ([`012`](../012-communication-reports/spec.md) / [`024`](../024-player-combat-pvp/spec.md), `communication/report/details.tsx`) | « <attacker> contre <defender> » names link. The reinforcement report's host name links. | `attacker_player_id` / `defender_player_id` in the metadata, `battle_players` names |
| Spy-detected reports (`report/spy-details.tsx`) | Spy owner name links. | `spy_owner.id`, added from `report_spy.spy_player_id` (API below) |
| World map ([`044`](../044-world-map-revamp/spec.md)) | Drawer cell block: owner `[TAG] Joueur` links. Targets list (« Cibles et menaces ») owner names link. The **hover card** is not interactive and stays plain text. | `player_id` on markers; `owner_player_id` on targets (API below) |
| Navigation ([`041`](../041-app-shell-navigation/spec.md)) | Empire entry « Mon profil » → `/player/<own id>`, after « Classements ». | session player id |

## Battle record

### Roles in a battle

| Role | Who |
| --- | --- |
| Attacker | `battle.attacker_player_id` |
| Host | `battle.defender_player_id` |
| Reinforcement owner | Each distinct `player_id` on troop stacks of `state_json.defender_stacks` ∪ `state_json.cumulative_defender_losses` that differs from the host ([`033`](../033-alliances/spec.md)) |

### Outcome classes

`attacker_wins` is the flag `applyBattleOutcomes` already computes (`winner = attacker` **and** surviving attacker combat units).

| Class | Condition | Attacker | Host and reinforcement owners |
| --- | --- | --- | --- |
| Attack won | `attacker_wins` | `attacks_won + 1` | `defenses_lost + 1` |
| Attack lost | `winner = defender` | `attacks_lost + 1` | `defenses_held + 1` |
| Draw | Anything else (`winner = draw`, or `winner = attacker` without surviving combat units) | `attacks_drawn + 1` | `defenses_held + 1` (the location or stack was kept) |

Every battle counts, against human and system players alike, as in the military score. Horde battles of [`053`](../053-world-events/spec.md) count like any battle against a system player (a horde win is `attacker_wins` without a capture).

### Units destroyed and lost

The lines are the ones the military credit uses (`core/ranking/military.ts`), counted in **units** instead of resource value:

| Counter | Attacker | Host | Reinforcement owner |
| --- | --- | --- | --- |
| `units_destroyed` | Σ `count` of `cumulative_defender_losses` + (on `attacker_wins`) the standing `defender_stacks` destroyed with the capture | Its share of Σ `count` of `cumulative_attacker_losses` | Its share of the same total |
| `units_lost` | Σ `count` of `cumulative_attacker_losses` | Its own lines: troop lines without `player_id` + defense lines, plus its standing stacks on `attacker_wins` | Its own troop lines (`player_id` = owner), plus its standing stacks on `attacker_wins` |

- **Defender share**: `splitDefenderCredit` (034) with `value` = the attacker's lost unit count and the same raw-attack weights. Each reinforcement owner gets the floored share, and the host gets the remainder. The defender side's shares therefore add up to the units destroyed.
- Defense units count one each (ramparts, consumed minefields and holo decoys included, exactly as in the military credit). Mycelium regrowth is **not** subtracted (same lines as 034).
- « Standing stacks destroyed with the capture » (`destroyed_defender_stacks`) is empty for a horde battle, which never captures ([`053`](../053-world-events/spec.md)).

### Loot and captures (for 052)

Two more counters live in the record because they are battle statistics read by [`052`](../052-quests-and-achievements/spec.md). They are **not shown** on the profile (loot is a resource amount, see [Privacy](#privacy)).

| Counter | Who | Value |
| --- | --- | --- |
| `cities_captured` | Attacker | +1 when the battle captured a city (`attacker_wins`, `target_kind = city`, not a horde battle) |
| `loot_taken` | Attacker | Σ plastic + mushroom + plasma + water looted and delivered (after [`048`](../048-battle-wreckage/spec.md): field-stack and temporary-outpost wins only; captures take no loot, and horde loot belongs to no one) |

### Biggest battle

```
battle_value = lostValue(cumulative_attacker_losses)
             + lostValue(cumulative_defender_losses + destroyed_defender_stacks)   // core/ranking/military.ts: plastic + mushroom + 5 × plasma per unit cost
```

For each participant, when `battle_value > biggest_battle_value`, store `biggest_battle_id` and `biggest_battle_value`. Ties keep the earlier battle, and battles with `battle_value = 0` are ignored.

The profile card reads the battle row (`battle` is never deleted) and shows:

| Field | Source / FR copy |
| --- | --- |
| Date | `finished_at` (« 14 oct. 2026 ») |
| Role | « Attaque » / « Défense » / « Renfort » (from the viewer's role in that battle) |
| Opponent | Attacker → host. Host or reinforcement → attacker. Shown as current `[TAG] Name`, linked. |
| Target | « Ville » / « Avant-poste » / « Troupes en campagne » (`target_kind`). No name, no coordinates. |
| Outcome | From the profile owner's point of view: « Victoire » / « Défaite » / « Nul » |
| Size | « 812 unités détruites » (both sides) and « ≈ 2 140 pts de pertes » (`floor(battle_value / 1000)`, as ranking points) |

The battle report itself stays private: the card has **no** link to it.

### Where the counters are maintained

- Pure function `battleRecordDeltas({ battle, attacker_wins, captured, destroyed_defender_stacks, loot }) → BattleRecordDelta[]` in `core/player/battle-record.ts`, one delta per participant (system players included). It reuses `lostValue` / `splitDefenderCredit` from `core/ranking/military.ts`, exported for that.
- `applyBattleOutcomes` calls `recordBattleStats` right after `creditMilitaryValue`, inside the same `runCommand('combat:apply-outcomes')` transaction, and returns the deltas. [`052`](../052-quests-and-achievements/spec.md), once shipped, passes them to `ObjectiveRecorder.notify` right after, in the same transaction (no battle counter is written anywhere else).
- Repository `player_battle_record.applyDeltas(deltas)`: one `INSERT … ON CONFLICT (player_id) DO UPDATE` per participant, with additive counters (`x = player_battle_record.x + excluded.x`). `biggest_*` is replaced only when `excluded.biggest_battle_value > player_battle_record.biggest_battle_value`.
- `BattleRecordPort` (`app/port/battle-record.ts`, adapter on this repository): `get({ player_id }) → BattleRecordCounts` (every counter above, zeros when the row is missing) and `backfillDone() → boolean`. It is what [`052`](../052-quests-and-achievements/spec.md) reads.
- Counters never decrease. Battle wreckage ([`048`](../048-battle-wreckage/spec.md)) changes none of them.

### Backfill of existing battles

`battle` rows are kept forever and their `state_json` holds everything the deltas need (stacks without `kind` are troops, stacks without `player_id` are the side's own). The record is therefore **backfilled**:

| Step | Detail |
| --- | --- |
| Migration | Creates `player_battle_record` and a generic `data_backfill` table (`key text primary key`, `cutoff_at timestamptz not null`, `cursor text`, `done_at timestamptz`), and inserts `('battle_record', now(), null, null)`. |
| Job | `player.battle-record.backfill` (`singletonKey` `global`). It is ensured at boot while `done_at` is null, like the ranking job ([`034`](../034-rankings/spec.md)). It reads `battle` rows with `status = 'finished'` and `finished_at < cutoff_at`, ordered by `(finished_at, id)`, in pages of 500. Each page applies `battleRecordDeltas` and advances `cursor` in one transaction, so a restart resumes where it stopped. The job sets `done_at` at the end. |
| No double count | Battles finished after the migration go through the live path only (`finished_at ≥ cutoff_at`). The server is not running during migrations, so no battle finishes in between. |
| `attacker_wins` for old rows | Recomputed as `winner = 'attacker'` and a surviving `combat`-role troop in `attacker_stacks` (`combatRoleFor`), the same test as `hasCombat`. |
| `captured` / `loot` for old rows | `captured` = `attacker_wins` and `target_kind = 'city'` (before 053 every city win captured). `loot` = the attacker-perspective `report_battle` row of that battle (`battle_id`), its report's `resources`, when it still exists; 0 otherwise (read reports are purged after 30 days, so `loot_taken` is a lower bound). |
| Only path | This job is the **only** battle backfill. [`052`](../052-quests-and-achievements/spec.md) rebuilds no battle counter: its own backfill waits for `done_at` (`BattleRecordPort.backfillDone()`). |

The profile shows the record even while the backfill runs: counters only grow, and the page refreshes within 60 s.

## Identity data

| Field | Source |
| --- | --- |
| Name, faction, `system_controlled` | `player` |
| Alliance | `alliance_member` ⋈ `alliance` (`id`, `name`, `tag`), or null |
| Join date | **New** `player.created_at` (below) |
| Ranks | Latest `ranking_snapshot`: `ranking_entry` rows with `kind = 'player'` and `entity_id = player_id` (index `(entity_id, category, kind)`), plus `rank_change_24h` computed as in `GET /ranking/me` (`app/query/ranking/shared.ts`). The total of ranked players per category is `count(*)` on `(snapshot_id, category, kind)`. |
| Number of cities | `count(*)` of `city` where `player_id` |
| Achievements | 052 (below) |
| Battle record | `player_battle_record` + one `battle` row for the biggest battle + names of its opponent |

### `player.created_at`

The `player` table has no creation date today. The migration adds `created_at timestamptz not null default now()` and backfills existing rows with the **earliest trace** of the player, falling back to the migration time:

```sql
LEAST(
  (SELECT min(started_at)  FROM battle         WHERE attacker_player_id = p.id OR defender_player_id = p.id),
  (SELECT min(recorded_at) FROM report         WHERE player_id = p.id),
  (SELECT min(joined_at)   FROM alliance_member WHERE player_id = p.id),
  (SELECT min(created_at)  FROM chat_message   WHERE author_id = p.id),
  (SELECT min(sent_at)     FROM mail           WHERE sender_id = p.id),
  now()
)
```

Signup (`signup.ts`) and system player creation write `now()` through the column default. `PlayerEntity` gains `created_at`.

### Achievements contract ([`052`](../052-quests-and-achievements/spec.md))

The profile uses 052's public data contract as is: every **earned tier** of every **public** achievement, and the chosen title.

```ts
// Defined by 052 (« Data contract for (054) »), re-exported by the API client.
export type AchievementTier = 'bronze' | 'silver' | 'gold'
export interface PlayerAchievementView {
  code: AchievementCode
  tier: AchievementTier
  earned_at: number            // ms; for backfilled rows, the backfill time
  backfilled: boolean          // shown as « avant le <date> »
}
```

- Read through 052's query behind `GET /player/:player_id/achievement` (`listPublicAchievements({ player_id }) → { title_code, achievements }`), through the `PlayerAchievementPort` (`app/port/player-achievement.ts`). Until 052 ships, the port is bound to an adapter that returns `{ title_code: null, achievements: [] }`.
- Private achievements (052: `archivist`, `storyteller`, `relic_bearer`) are never returned. A title unlocked by a private achievement shows its text only.
- 052 stores one row per earned tier, so the tier history popover is always available.
- The French name, description, thresholds and badge art come from 052's `ACHIEVEMENTS` catalogue exported by the API client, so the profile response carries codes, tiers and dates only.
- System players never unlock achievements, so their list is empty.

## API

### `GET /player/:player_id/profile` (new)

Auth required. Unknown id → 404 `player:not-found` (existing `PlayerError.NOT_FOUND`). Shape in `packages/api-client/src/endpoints/player/profile.ts`:

```ts
export interface PlayerProfileRank {
  category: RankingCategory          // global | economy | military
  rank: number
  ranked_count: number               // players ranked in that category in the snapshot
  points: number
  rank_change_24h: number | null
  page: number                       // rankings page where the player appears
}

export interface PlayerProfileBattleRecord {
  attacks_won: number
  attacks_lost: number
  attacks_drawn: number
  defenses_held: number
  defenses_lost: number
  units_destroyed: number
  units_lost: number
  biggest_battle: {
    battle_id: string
    finished_at: number
    role: 'attacker' | 'defender' | 'reinforcement'
    outcome: 'victory' | 'defeat' | 'draw'      // from the profile owner's side
    target_kind: 'city' | 'outpost' | 'field'
    opponent: { id: string, name: string, faction_code: FactionCode, alliance_tag: string | null }
    units_destroyed: number                    // both sides
    points: number                             // floor(battle_value / 1000)
  } | null
}

export interface PlayerProfileDataResponse {
  id: string
  name: string
  faction_code: FactionCode
  system_controlled: boolean
  alliance: { id: string, name: string, tag: string } | null
  joined_at: number | null                     // null for system players
  city_count: number
  /** Latest snapshot; null before the first snapshot and for system players. Categories where the player is unranked are absent. */
  ranks: { computed_at: number, positions: PlayerProfileRank[] } | null
  /** 052 contract: public achievements only, one entry per earned tier, newest first; empty for system players and until 052 ships. */
  achievements: PlayerAchievementView[]
  title_code: AchievementCode | null            // chosen title (052), null when none
  battle_record: PlayerProfileBattleRecord      // all zeros and biggest_battle null when the row is missing
  /** Viewer-relative flags for the action buttons. */
  viewer: { is_self: boolean, has_blocked: boolean }
}

export type PlayerProfileResponse = GenericResponse<PlayerProfileDataResponse>
```

- Query `app/query/player/profile.ts`, handler `web/handler/player/profile.ts`, route `r.get('/player/:player_id/profile', authMiddleware, playerProfileHandler)` (`/player/search` stays a separate static path).
- About eight indexed reads, independent ones run with `Promise.all`: player, alliance, city count, ranking entries + counts, battle record, biggest battle + opponent, achievements, block lookup. There is no N+1.
- Response header `Cache-Control: private, max-age=60`.
- Client: `client.player.getProfile(token, { player_id })`.

### Other API additions

| Endpoint | Change |
| --- | --- |
| `GET /alliance/:alliance_id` ([`033`](../033-alliances/spec.md)) | `members: { player_id: string, name: string, role: AllianceRole }[]`, sorted by role then name (the members are already loaded by the query for the chef). |
| `GET /communication/report/:id`, `spy_detected` | `spy_owner.id` (from `report_spy.spy_player_id`). |
| `GET /world/targets` ([`044`](../044-world-map-revamp/spec.md)) | `owner_player_id` on each target (already known by `describeSettlements`). |

## Privacy

| Shown | Not shown |
| --- | --- |
| Name, faction, alliance, join date (day), ranks, city count | City names, coordinates and outposts (the map shows settlements, but the profile does not gather them into a list) |
| Unlocked public achievements with dates, chosen title | Locked and private achievements, progress toward the next tier, daily / weekly tasks, guide and story quests |
| Battle record counters, biggest battle summary (role, opponent, target kind, outcome, size) | Battle reports, battle location, army compositions, `loot_taken` and `cities_captured` (stored for 052 only) |
| — | **Relics held, Journal progress, story chains** (decisions) |
| — | Resources, troops, buildings, technologies, last activity, online status, email |

- **System players**: the profile is reachable (map, battle reports) and shows « Contrôlé par le système », name, faction, city count and battle record. Ranks, join date, achievements and the « Écrire » / « Bloquer » actions are left out (mail refuses system recipients, slice 032).
- **Blocking** hides chat messages and letters only. Profiles stay visible both ways. The profile only offers « Débloquer » when `viewer.has_blocked`.
- There is no profile editing (avatar, bio) in this slice.

## Caching and refresh

| Data | Freshness |
| --- | --- |
| Ranks | Change hourly (snapshot job). |
| Battle record | Changes at each battle outcome. |
| Achievements | Change on unlock ([`052`](../052-quests-and-achievements/spec.md)). |
| Web query | Key `['player', 'profile', player_id]`, `staleTime` 60 s. On `battle:finished` the viewer's own key is invalidated. `objective:completed` with `kind = 'achievement'` ([`052`](../052-quests-and-achievements/spec.md)) and `objective:updated` also invalidate the own key. |
| Server | No cache: the reads are indexed and cheap. `max-age=60` lets the browser reuse a profile while the player clicks back and forth. |

## Web structure

| File | Role |
| --- | --- |
| `apps/web/src/routes/player/$playerId.tsx` | Route (empire-wide, no location prefix) |
| `apps/web/src/modules/player/profile/page.tsx` | Page layout |
| `modules/player/profile/{identity,ranks,achievements,battle-record}.tsx` | Blocks |
| `modules/player/hooks.ts` | `usePlayerProfile(player_id)` |
| `modules/player/link.tsx` | `PlayerLink` (`{ id, name, alliance_tag?, faction_code? }` → `[TAG] Name` link in faction colour), reused by every surface in [Links to profiles](#links-to-profiles) |
| `modules/player/translations.ts` | Copy (outcomes, roles, target kinds, empty states) |
| `ui/nav/menu/index.tsx` | « Mon profil » entry |

## Persistence

Migration `00025_player_profiles` (second in the implementation order, after `00024_battle_wreckage`). It does not touch 052's tables (052 comes after, in `00026_objectives`):

| Table / column | Content |
| --- | --- |
| `player.created_at` | `timestamptz not null default now()`, backfilled as above |
| `player_battle_record` | `player_id uuid primary key references player(id) on delete cascade`, `attacks_won`, `attacks_lost`, `attacks_drawn`, `defenses_held`, `defenses_lost` (`integer not null default 0`), `cities_captured` (`integer not null default 0`), `units_destroyed`, `units_lost`, `loot_taken`, `biggest_battle_value` (`bigint not null default 0`), `biggest_battle_id uuid null references battle(id)`, `updated_at timestamptz not null default now()` |
| `data_backfill` | `key text primary key`, `cutoff_at timestamptz not null`, `cursor text null`, `done_at timestamptz null`; row `battle_record` |

bigint columns follow the 034 convention (`Int8` in `types.ts`, converted with `Number(...)`).

## Testing

| Area | Cases |
| --- | --- |
| Deltas | Attack won / lost / draw (including `winner = attacker` without combat survivors → draw) for the attacker, host and reinforcement owners. Units destroyed: defender losses + standing stacks on capture (none for a horde battle). `cities_captured` on a city capture only; `loot_taken` from the delivered loot. Defender share split by raw attack, the shares add up. Units lost per role. Biggest battle replaced only when strictly larger, zero-value battles ignored. System players get deltas. |
| Outcome hook | `applyBattleOutcomes` calls `recordBattleStats` once per battle in the outcome transaction, right after `creditMilitaryValue`, and returns the deltas. Counters never decrease. `BattleRecordPort.get` returns zeros for a missing row; `backfillDone` follows `data_backfill.done_at`. |
| Backfill | Pages of 500 with a resumable cursor. Only `finished_at < cutoff_at`. `done_at` set at the end. A battle finished after the cutoff is counted once (live path). Pre-029 stacks without `kind` and pre-033 stacks without `player_id` are handled. `loot` read from a surviving attacker report, 0 when purged. |
| `player.created_at` | Backfill picks the earliest trace, falls back to the migration time. New signup gets `now()`. |
| Profile query | Unknown id → `player:not-found`. Alliance null / present. Ranks from the latest snapshot with `ranked_count` and `page`. `ranks: null` before the first snapshot. Unranked category absent. System player: no ranks, no join date, no achievements, record present. Missing record row → zeros. `viewer.is_self` / `has_blocked`. A constant number of queries. |
| Achievements | Unlocked public tiers listed with dates (backfilled flag kept), newest first. Locked and private ones absent. `title_code` passed through. Empty list and null title while the port stub is bound (before 052). |
| API additions | Alliance `members` sorted. `spy_owner.id`. Targets `owner_player_id`. |
| Web | Each block renders its empty states. Rank rows link to the right rankings page. « Écrire » hidden for self and system players. Biggest battle card copy per role and outcome. `PlayerLink` used on rankings, chat menu (« Voir le profil »), mail details, block list, alliance pages, battle and spy-detected reports, map drawer and targets list. « Mon profil » menu entry. |

## Out of scope

- Profile customisation (avatar, motto, description).
- Battle history lists or charts beyond the counters and the biggest battle.
- Showing relics, Journal progress or story chains (decisions).
- Comparing two players, or following / favouriting players.
- Profiles of alliances beyond the existing public alliance view (it only gains the member list).
- Search by name on the profile page (the mail autocomplete covers finding a name).

## Spec cross-links to update on implementation

| Spec | Update |
| --- | --- |
| [`002`](../002-player-session-auth/spec.md) | `player.created_at`. |
| [`024`](../024-player-combat-pvp/spec.md) | Battle record counters written at outcome time (single source of battle statistics). |
| [`032`](../032-messaging/spec.md) | « Voir le profil » in the chat menu, linked names in mail and the block list. |
| [`033`](../033-alliances/spec.md) | Member list on the public alliance view, `members` on `GET /alliance/:alliance_id`. |
| [`034`](../034-rankings/spec.md) | Player names link to profiles instead of compose. Ranks on profiles. Shared `lostValue` / `splitDefenderCredit` exports. |
| [`030`](../030-intelligence/spec.md) | `spy_owner.id`. |
| [`041`](../041-app-shell-navigation/spec.md) | « Mon profil » empire entry, `/player/$playerId` route. |
| [`044`](../044-world-map-revamp/spec.md) | Owner links in the drawer and targets list, `owner_player_id`. |
| [`048`](../048-battle-wreckage/spec.md) | Loot delivered or skipped, as `loot_taken` counts it; wreckage changes no counter. |
| [`052`](../052-quests-and-achievements/spec.md) | Achievements and title displayed on profiles (`PlayerAchievementPort`); 052 reads battle counts through `BattleRecordPort` and its backfill waits for this one. |
| [`053`](../053-world-events/spec.md) | Horde battles counted like battles against a system player, without capture. |
| `CONTEXT.md` | **Profile**, **Battle record**. |

> **Since [`048`](../048-battle-wreckage/spec.md) (implemented)**: `recordBattleStats` goes right after `creditMilitaryValue` in `applyBattleOutcomes`, in the same `runCommand('combat:apply-outcomes')` transaction as the wreckage haul; wreckage changes no counter.

> **Since [`052`](../052-quests-and-achievements/spec.md) (implemented)**: `PlayerAchievementPort` is bound to `ObjectivePlayerAchievementPort` (`listPublicAchievements`, private codes left out, empty for system players), `AchievementCode` is the catalogue union (`core/objective/constant/achievement.ts`), the « Succès » cards and the title show the French names, and the profile cache key is invalidated on `objective:updated` and on achievement tiers. Badge art and the compact catalogue card look are still to do.

## Implementation notes

- **Battle rows were deleted at outcome time**: `battle.movement_id` referenced `movement(id)` with `ON DELETE CASCADE`, and `applyBattleOutcomes` deletes the attack movement, so the battle row (and its rounds) went with it and the `report_battle` insert that follows violated its foreign key. `00025_player_profiles` drops `battle_movement_id_fkey` (`report_battle.movement_id` never had one; `down` re-adds it `NOT VALID`). Without this, the backfill premise (« `battle` is never purged ») and `biggest_battle_id` could not hold. The local database had no battle at all, so nothing was lost.
- **Deltas**: `core/player/battle-record.ts` holds `battleRecordDeltas`, `isAttackerWin` (the `winner = attacker` + surviving `combat` troop test, now also used by `applyBattleOutcomes`, the backfill and the profile), `battleValue`, `battleUnitsDestroyed`, `reinforcementOwners` and `mergeBattleRecordDeltas`. Defender lines are owned like the military credit (`defenderLineOwner`), and the defender split reuses `splitDefenderCredit` with the new `defenderAttackByOwner` (extracted from `militaryCredits`). A battle worth 0 carries `biggest_battle_id = null`.
- **Outcome hook**: `recordBattleStats` (in `apply-battle-outcomes.ts`, next to `creditMilitaryValue`) runs right after the credit, with `captured` = `attacker_wins` on a city and the loot actually taken (delivered home since 048); `applyBattleOutcomes` returns `battle_record_deltas` for 052. `player_battle_record.applyDeltas` is one upsert per delta (additive counters, `biggest_battle_id` by `CASE WHEN excluded > stored`, value by `GREATEST`).
- **Backfill**: `backfillBattleRecordPage` (`app/command/player/backfill-battle-record.ts`) locks the `data_backfill` row, reads 500 battles (`battle.listFinishedBefore`, keyset `(finished_at, id) > (SELECT … WHERE id = cursor)` so the cursor is just the last battle id and never loses timestamp precision), reads their attacker reports' loot in one query (`report.listAttackerLootByBattleIds`), folds the page's deltas per player and saves the cursor, all in one transaction; a short page sets `done_at`. Old state rows missing a loss array are read as empty. `ensureBattleRecordBackfill` (boot, after the other ensured jobs) schedules the job only while `BattleRecordPort.backfillDone()` is false.
- **Ports**: `BattleRecordPort` (`app/port/battle-record.ts`, `RepositoryBattleRecordPort`) returns every counter including `loot_taken`, `cities_captured` and the biggest battle; a missing `data_backfill` row counts as done. `PlayerAchievementPort` (`app/port/player-achievement.ts`) is bound to `EmptyPlayerAchievementPort`. The contract types (`AchievementCode` as a `string` placeholder, `AchievementTier`, `PlayerAchievementView`) live in `core/player/achievement.ts` so the API client can re-export them.
- **Profile query** (`app/query/player/profile.ts`): a malformed id answers `player:not-found` like an unknown one; the handler maps it to **HTTP 404** (other domain errors keep the global 200 + `nok`) and sets `Cache-Control: private, max-age=60`. Ranked counts use `ranking.countEntries` per ranked category; for the profile above 15 repository reads in total, constant whatever the record holds. System players skip the rankings and achievement reads. The biggest battle's `finished_at` falls back to `started_at`, and it is `null` if its opponent no longer exists.
- **API additions**: alliance `members` are sorted by role then French name; `spy_owner.id` is written in new `spy_detected` metadata and always overridden on read from `report_spy.spy_player_id` (older reports); targets get `owner_player_id`.
- **Web**: `modules/player/{hooks,link,translations}.ts(x)`, `profile/{page,identity,ranks,achievements,battle-record}.tsx`, route `routes/player/$playerId.tsx`, alias `#player`. `PlayerLink` takes an already formatted `[TAG] Name` when `alliance_tag` is left out (battle reports, stationed troops). The « Mon profil » id comes from `useMyAlliance().viewer_player_id` (no session endpoint exists). The faction emblem is the faction initial in a ring of the faction colour (no emblem art yet). The « Succès » cards are plain 043-styled buttons with the code as name and a tier-history popover; the compact `CatalogueCard` variant and badge art wait for 052's catalogue. `battle:finished` invalidates every cached profile (`['player', 'profile']`: the viewer's and the opponents'), and block / unblock do too. New day helpers `formatDay` (« 3 sept. 2026 ») and `formatDayMonth` in `helpers/transform.ts`. The system player page shows only the identity and the battle record.
- **Tests**: server — `core/player/battle-record.spec.ts`, `app/command/combat/apply-battle-outcomes-military.spec.ts` (hook order, deltas, system players, counters never negative), `app/command/player/backfill-battle-record.spec.ts`, `app/query/player/profile.spec.ts`, `app/query/alliance/get.spec.ts`, `web/handler/player/profile.spec.ts`, `adapter/database/repository/player-battle-record.spec.ts` (migration, upsert SQL, keyset, loot query, `spy_owner.id`, signup default), targets `owner_player_id` in `app/query/world/map-queries.spec.ts`; test helper `app/test-support/battle-record.ts`. Web — `modules/player/profile/page.test.tsx`, `modules/player/links.test.tsx`, `ranking/page.test.tsx`, `communication/chat/panel.test.tsx`, `ui/nav/menu/index.test.tsx`.
- **Exercised** on a scratch copy of the local database (`eoneom_054_check`, three seeded battles: a city capture with old troop stacks and a surviving attacker report, a defended attack with an allied reinforcement, a « win » without combat survivors): the server booted on another port, applied `00025`, scheduled and ran the backfill in one page (counters checked by hand), did not reschedule it on the next boot, and `GET /player/:id/profile` answered the expected human and system profiles, a 404 and the cache header.

## Follow-ups

- **052**: bind `PlayerAchievementPort` to `listPublicAchievements`, narrow `AchievementCode`, give the « Succès » cards names, badge art, descriptions and the compact `CatalogueCard` look, show the title's name, and invalidate the profile key on `objective:completed` / `objective:updated`.
- **Visual pass**: the page, the emblem and the links were checked through tests and the build only, not in a browser.
- **Live battles**: the outcome hook is covered by command tests and the cascade fix by SQL; a real PvP battle on Postgres (which could not finish before the foreign key fix) is worth a playtest.
- **Migration timing**: `cutoff_at` is the migration time, so `00025` must be applied by the 054 server's own boot; applying it while an older server keeps running would leave the battles finished in between out of the record.

## Journal ([`049`](../049-exploration-sites-events/spec.md))

Profiles never show Journal progress, fragments or sites; nothing of 049 is read by `GET /player/:player_id/profile`.

## Relics ([`050`](../050-relics/spec.md))

Confirmed: relics are absent from profiles, rankings and markers; the `relic_bearer` achievement stays private.

## World events ([`053`](../053-world-events/spec.md))

Horde battles go through `recordBattleStats` like any battle against a system player, without capture and without loot: the host gets `defenses_held` or `defenses_lost`.

## Guilds ([`056`](../056-guilds/spec.md))

Profiles show the player's guild (in their faction's name) and the guild jobs delivered.

## Game shell ([`057`](../057-game-shell/spec.md))

Inside the shell `PlayerLink` opens the profile in the detail panel (`detail=player:<id>`, drawn by the shell next to any main panel: Classements, Alliance, reports…); `/player/$playerId` stays the main panel (« Profil » in the dock for the own profile).

## Evidence index

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/player/{battle-record,achievement,entity}.ts`, `core/ranking/military.ts` (`lostValue`, `defenderAttackByOwner`), `core/intel/type.ts` (`spy_owner.id`); test `core/player/battle-record.spec.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00025_player_profiles.ts`, `adapter/database/types.ts`, `adapter/database/repository/{player-battle-record,data-backfill,battle,report,player,index}.ts`, `app/port/repository/{player-battle-record,data-backfill,report,generic}.ts`, `app/port/battle-repository.ts`; test `adapter/database/repository/player-battle-record.spec.ts` |
| Battle outcome | `apps/server/src/app/command/combat/apply-battle-outcomes.ts` (`recordBattleStats`, `battle_record_deltas`); tests `app/command/combat/apply-battle-outcomes{,-military,-reinforcements,-wreckage}.spec.ts`, helper `app/test-support/battle-record.ts` |
| Backfill | `apps/server/src/app/command/player/backfill-battle-record.ts`, `adapter/job-queue/player/battle-record-backfill.ts`, `adapter/job-queue/{job-queue,index,register-workers}.ts`, `app/port/job-queue.ts`, `index.ts`; test `app/command/player/backfill-battle-record.spec.ts` |
| Ports | `apps/server/src/app/port/{battle-record,player-achievement}.ts`, `adapter/{battle-record,player-achievement,factory}.ts` |
| HTTP | `apps/server/src/app/query/player/profile.ts`, `web/handler/player/profile.ts`, `web/router.ts`, `app/query/alliance/get.ts`, `web/handler/alliance/get.ts`, `app/query/world/targets.ts`, `app/command/troop/movement/finish/spy.ts`; tests `app/query/player/profile.spec.ts`, `web/handler/player/profile.spec.ts`, `app/query/alliance/get.spec.ts`, `app/query/world/map-queries.spec.ts`, `app/command/troop/movement/finish/spy.spec.ts` |
| API client | `packages/api-client/src/endpoints/player/{profile,index}.ts`, `endpoints/index.ts`, `endpoints/alliance/get.ts`, `endpoints/world/targets.ts`, `types/report-spy.ts` |
| Web profile | `apps/web/src/routes/player/$playerId.tsx`, `modules/player/{hooks,link,translations}.ts(x)`, `modules/player/profile/{page,identity,ranks,achievements,battle-record}.tsx`, `helpers/transform.ts` (`formatDay`, `formatDayMonth`), `vite.config.ts` / `tsconfig.json` (`#player`), `routeTree.gen.ts`; tests `modules/player/profile/page.test.tsx`, `modules/player/links.test.tsx` |
| Web links | `apps/web/src/modules/ranking/page.tsx`, `communication/chat/panel.tsx`, `communication/mail/details.tsx`, `communication/block/{list,hooks}.ts(x)`, `alliance/{my-alliance,public-view}.tsx`, `communication/report/{details,spy-details}.tsx`, `map/drawer/{cell,targets}.tsx`, `ui/nav/menu/index.tsx`, `troop/ws-listener.ts`; tests `ranking/page.test.tsx`, `communication/chat/panel.test.tsx`, `ui/nav/menu/index.test.tsx`, `map/layers.test.tsx` |
| Specs | [`002`](../002-player-session-auth/spec.md), [`024`](../024-player-combat-pvp/spec.md), [`030`](../030-intelligence/spec.md), [`032`](../032-messaging/spec.md), [`033`](../033-alliances/spec.md), [`034`](../034-rankings/spec.md), [`041`](../041-app-shell-navigation/spec.md), [`044`](../044-world-map-revamp/spec.md), [`048`](../048-battle-wreckage/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`053`](../053-world-events/spec.md), [`docs/richness-decisions.md`](../../docs/richness-decisions.md), `CONTEXT.md` |

## Assumptions (confirm on review)

| # | Assumption |
| --- | --- |
| 1 | **Draws count as « défenses tenues »** for the defender side (the location or stack is kept) and as a separate « nul » for the attacker. |
| 2 | **Reinforcement owners** get a defense held or lost and their share of units destroyed, like the host. A battle therefore counts as a defense for every defending player. |
| 3 | « Unités détruites » counts **units**, using the same loss lines as the military credit (consumed minefields and decoys included, no regrowth adjustment). The defender side splits it by raw attack like 034. |
| 4 | « Plus grande bataille » = the battle with the highest **total resource value destroyed on both sides** (034 value), shown without location or report link. |
| 5 | **Backfill** from `battle` rows through a resumable boot-ensured job, not inside the migration (migrations never import app code). It is the **only** battle backfill: `player_battle_record` is the single source of battle statistics, read by [`052`](../052-quests-and-achievements/spec.md) through `BattleRecordPort` (which is why 054 is built before 052). The record also stores `loot_taken` (lower bound for old battles, from the reports still present) and `cities_captured` for 052, not shown on the profile. |
| 6 | **Join date** is backfilled from the earliest trace (battle, report, alliance membership, chat, mail) because `player` has no creation date. Old accounts may show a later date than their real signup. |
| 7 | **System players** have a reduced public profile (identity without ranks or join date, battle record) rather than none, since their names appear on the map and in battle reports. |
| 8 | Rankings rows now open the **profile** instead of the compose form, and « Écrire » moves to the profile. |
| 9 | The public alliance view gains a **member list**, so that « alliance member lists » link to profiles beyond the viewer's own alliance. |
| 10 | The profile uses 052's `PlayerAchievementView` contract (tiers Bronze / Argent / Or, every earned tier with its date, `backfilled` shown as « avant le <date> ») and shows the chosen title; private achievements never appear. The block is called « Succès » as in 052. |
| 11 | The map **hover card** stays non-interactive: profile links live in the drawer and the targets list. |
| 12 | Number of cities only. Outposts are not counted on the profile. |

## UI consistency (slice 067)

`PlayerLink` is added to alliance applications, reinforcement owner and host, guild job requester and taker, the guild report other player and route endpoints of allies. Names without an id (incoming attacker, spy target owner) show in their faction colour, unlinked.

## Fog and reconnaissance (slice 064)

Profiles add `map_share` (per mille of the continent's land the player mapped): « Carte : 3,2 % du continent ». See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

Profiles add `territory_cells`: « Territoire : N cases » in the identity block. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

Field encounters count in the battle record, the post side as attacker and the movement as defender. See [`068`](../068-halt-and-interception/spec.md).

## Occupation, milice et révolte (slice 070)

The battle record's `captured` becomes `occupied`; revolts and liberations are battles; sabotage losses count as units lost. See [`070`](../070-occupation/spec.md).
