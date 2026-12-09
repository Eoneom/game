# Slice 059 — Journal discovery: the mystery piece by piece

**Status**: Implemented. See [Implementation notes](#implementation-notes).

**Index**: Journal discovery: the mystery piece by piece

## Summary

The Journal of [`049`](../049-exploration-sites-events/spec.md) shows the whole shape of the story from the first visit: the dock entry exists with zero fragments, every arc is listed (locked ones as « ??? »), each arc shows its total (« 3 / 7 ») and its missing slots (« Fragment manquant »). The player knows how many stories exist and how long each is before finding anything.

This slice hides everything the player has not discovered:

- The **Journal appears with the first fragment**: no dock entry before; then the icon appears with a burst and a radio message, and the first opening shows an **in-world opening page**.
- **Arcs appear only once started**: no « ??? » rows, no hint of how many stories exist.
- Inside an arc, only **found fragments** are listed, with **gaps « … »** where the order shows something is missing, but **never a total**.
- The **« Reliques » tab** appears only once a clue exists.
- **Chroniques du monde** (053) stay shared: a story world event unlocks them for everyone and makes the Journal appear even without fragments.

The server enforces it: hidden arcs, totals and missing titles are never sent.

**Depends on**: [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`051`](../051-lore-and-story-content/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`053`](../053-world-events/spec.md), [`057`](../057-game-shell/spec.md).

## Decisions (locked)

Outcome of an interview with the player (2026-11-29).

| Topic | Decision |
| --- | --- |
| Journal entry | **Appears at the first fragment**: no dock entry before; then a burst on the new icon and a radio message. |
| Unstarted arcs | **Nothing shown**: an arc appears with its first fragment. |
| Missing pieces | **Gaps without total**: « … » between found pieces where the order shows a gap, never « x / y ». |
| Reliques tab | **Hidden until a clue**: a fragment that mentions a relic, or a relic held. |
| World chronicles | **Shared**: story world events unlock them for every player and make the Journal appear even without fragments. |
| Opening page | **Yes**: a short in-world page the first time the Journal opens. |

## Vocabulary (in `CONTEXT.md`)

| Term | Meaning |
| --- | --- |
| **Discovered arc** | An arc with at least one fragment owned by the player (or, for « Chroniques du monde », at least one unlocked entry). Only discovered arcs exist for the player. |
| **Gap** (*lacune*) | A missing fragment between two found ones, shown as « … » without title or count. |

## 1. Visibility rules

| Element | Visible when |
| --- | --- |
| Journal (dock entry, `/journal`) | The player owns ≥ 1 fragment **or** ≥ 1 « Chroniques du monde » entry is unlocked. |
| Lore arc (`before`, `last_years`) | The player owns ≥ 1 fragment of it. The `last_years` lock of 049 stays (no `last_years` fragment can be drawn before its condition), but no locked row is ever shown. |
| Chain arc (one per relic) | The player owns its first fragment (chain started). |
| « Chroniques du monde » | ≥ 1 entry unlocked (shared, as in 049 / 053). |
| « Reliques » tab (050) | The player owns a fragment with a `relic_hint`, owns any chain fragment, or holds a relic copy. |
| Arc status (« Piste ouverte », « Schéma complet », « Relique exhumée ») | Unchanged for discovered arcs; « Complet » only when the arc really is complete (all fragments owned). |

`/journal` while the Journal is not visible redirects to the city dashboard (no empty page, no hint).

## 2. Inside an arc: gaps without total

Fragments keep their authored `order` (049). For a discovered arc, the list shows, in order:

- each **owned** fragment (title, source, date, unread dot) as today;
- a **gap row « … »** wherever two owned fragments are not consecutive (`order` jumps), and before the first owned fragment when its `order` is not 1;
- **no trailing row** after the last owned fragment unless the arc is complete (then a small « Complet » mark). The player cannot tell whether more pieces exist after the last one.
- No « x / y » anywhere: the arc header shows « 3 fragments » (found count only).

Chain arcs keep the open trace or dig site block (« Voir sur la carte ») and the relic block of 050.

## 3. Appearance of the Journal

- When the first fragment is added (`journal:fragment-added` for a player who had none) or the first world entry is unlocked, the web shows:
  - the **dock icon appearing** with the 057 completion burst;
  - a **radio message** on the MONDE channel: « Un carnet s'ouvre. Vos éclaireurs y ont glissé ce qu'ils ont trouvé. » with « Lire » (opens the opening page).
- The 049 « Nouveau fragment » message keeps working for later fragments.

### Opening page

Shown once per player, the first time the Journal opens (stored server-side so it is not shown again on another device). Then the player lands on the arc of their first fragment.

> **Le carnet**
>
> Le carnet était coincé sous une dalle, emballé dans un sac étanche. Les premières pages sont vierges. Sur la couverture, quelqu'un a gravé au couteau : « Ce qu'on a trouvé. Ce qu'on a compris. »
>
> Vos éclaireurs y ont glissé le document qu'ils rapportaient. Chaque trace retrouvée dans les ruines viendra s'y ajouter. Peut-être qu'à la fin, quelqu'un comprendra ce qui s'est passé ici.

Text follows the tone rules of [`051`](../051-lore-and-story-content/spec.md) §1 (shown, not preached; fictional; no real names, places or years). It can be reread from a small « Le carnet » link at the top of the Journal.

## 4. API (changes to 049)

### `GET /journal`

Returns only discovered arcs, without totals or missing titles:

```ts
export interface JournalDataResponse {
  visible: boolean                 // false → no arcs, the web hides the Journal
  opened: boolean                  // the opening page was already shown
  relics_tab: boolean              // a relic clue exists (§1)
  arcs: {
    id: ArcId
    title: string
    kind: 'lore' | 'chain' | 'world'
    complete: boolean
    found: number                  // owned fragments (no total)
    chain: { relic: RelicCode, acquisition: 'rebuild' | 'excavate', status: 'in_progress' | 'completed', open_site: { id: string, name: string, coordinates: Coordinates } | null } | null
    fragments: { id: string, order: number, title: string, acquired_at: number, unread: boolean }[]
  }[]
  unread_count: number
}
```

Removed from the response: `locked`, `total`, `owned` (renamed `found`), `step` and `not_started` chains, and every undiscovered arc. The web computes gaps from `order`.

### `POST /journal/opened` (new)

Marks the opening page as shown (`player.journal_opened_at`). Idempotent.

### Other endpoints

- `GET /journal/fragment/:id` unchanged (owned fragments only).
- Relic endpoints of 050 unchanged; the web only hides the tab.

## 5. Quests and objectives ([`052`](../052-quests-and-achievements/spec.md), [`051`](../051-lore-and-story-content/spec.md) §7)

Lore story quests count fragments toward a target (« ≥ 8 `before` fragments »), which would reveal an arc's size. Their objective cards show the **found count without target** (« 5 fragments trouvés ») and no progress bar; they complete as before. The Guide step « Le Journal » (`fragments_found` ≥ 1) is unchanged. Achievements counting fragments stay private (052) and keep their tiers.

## 6. Persistence

Migration (next free number): `player.journal_opened_at` (timestamp, nullable). No other change; visibility is computed from owned fragments, unlocked world entries and relic copies.

## Testing

| Area | Tests |
| --- | --- |
| Visibility | No fragment and no world entry → `visible: false`, no arcs, dock entry hidden, `/journal` redirects; first fragment → visible; a world entry alone → visible with only « Chroniques du monde ». |
| Arcs | Only discovered arcs returned; `last_years` never returned before its first fragment; chains only once started. |
| No leaks | Response contains no totals, no undiscovered arc ids or titles, no missing fragment titles. |
| Gaps | Orders 1, 2, 5 → rows 1, 2, «…», 5; first owned order 3 → «…», 3; no trailing row unless complete. |
| Reliques tab | Hidden without clue; shown with a `relic_hint` fragment, a chain fragment, or a relic held. |
| Appearance | Burst and MONDE radio message on the first fragment only; opening page once, `POST /journal/opened` idempotent, link to reread it. |
| Quests | Lore quest cards show the found count without target or bar. |

## Out of scope

- New lore content.
- Hiding the existence of sites of interest on the map (they stay visible, 049).
- Changes to how fragments are drawn.

## Implementation notes

- **Rules** (`core/journal/service.ts`): pure `JournalService.isVisible` (≥ 1 owned fragment or ≥ 1 unlocked world entry), `hasRelicClue` (an owned fragment whose definition has a `relic_hint`, any owned chain fragment, or any relic copy the player has — `held`, `in_transit` or `reserved`) and `isArcComplete` (every fragment of the arc's content owned; an empty arc is never complete). `isArcUnlocked` still gates `last_years` draws (049); nothing reads it for display any more.
- **`GET /journal`** (`app/query/journal/overview.ts`): a hidden Journal answers `{ visible: false, opened, relics_tab: false, arcs: [], unread_count: 0 }`. Otherwise lore arcs, then chain arcs, each only with ≥ 1 owned fragment (so a chain is shown from its first fragment, and `last_years` never before one of its fragments), then « Chroniques du monde » sorted by `order`. Chain `status` is the `chain_progress` row's, `in_progress` when the row is missing; `open_site` as in 049. `complete` of the world arc compares unlocked entries with the content's. The response no longer carries `locked`, `total`, `owned`, `step` or `not_started`, and no longer loads the story context.
- **`POST /journal/opened`** (`app/command/journal/opened.ts`, `web/handler/journal/index.ts`): `PlayerRepository.markJournalOpened` sets `player.journal_opened_at` only while it is null (`… where journal_opened_at is null`), then returns the stored time: `{ opened_at }`, the same on every call.
- **Persistence**: migration `00032_journal_discovery` (`player.journal_opened_at timestamptz null`), Kysely type updated by hand, `PlayerRepository.getJournalOpenedAt` / `markJournalOpened`.
- **API client**: new `JournalDataResponse` of §4, `JournalOpenedDataResponse`, `JournalEndpoint.opened(token)`.
- **Web — Journal** (`modules/journal/page.tsx`): `arcRows(arc)` builds owned rows, a gap « … » (`aria-label="Lacune"`) wherever `order` jumps and before a first fragment whose order is not 1, and a « Complet » mark only when `complete`. Arc headers and list rows show « 3 fragments » plus the chain status (« Piste ouverte », « Schéma complet », « Relique exhumée », « En cours »); a complete non-chain arc adds « · Complet » in the list. The « Reliques » tab bar and the chain relic block exist only with `relics_tab` (`?tab=relics` without a clue falls back to the arcs). A hidden Journal (`visible: false`) navigates to `/city/<current city>/base` (or `/`, whose landing picks the last city) with `replace`, rendering nothing.
- **Web — opening page**: shown when the Journal is visible and not `opened`; the page calls `POST /journal/opened` once (`useMarkJournalOpened`, which sets `opened` in the cached Journal) and stays on screen until « Ouvrir le carnet », which lands on the arc of the earliest acquired fragment. A « Le carnet » link in the header rereads it (`?carnet=1`, also the target of the radio « Lire »), without calling the server again.
- **Web — appearance** (`modules/journal/appearance.ts`): `announceJournal()` pushes the MONDE message (id `journal-appeared`, « Lire » → `/journal?carnet=1`) once per session and queues a burst; `useJournalAppearance(visible)` in the dock plays that burst when the icon is in the DOM, and announces a Journal that turns visible during the session (a world entry). The expedition listener calls `announceJournal()` instead of « Nouveau fragment » when a fragment arrives while the cached Journal is `visible: false` (`isFirstFragment`); with no cached Journal the usual message is shown. The world event listener now refreshes the Journal on `world-event:updated` (a story event may unlock an entry). The dock hides the « Journal » entry until `visible`.
- **Web — quests** (`modules/objective/story-tab.tsx`): cards of story quests whose chain code starts with `lore_` show `OBJECTIVE_COPY.loreFound(current)` (« 5 fragments trouvés ») instead of `ObjectiveProgress`; chain quests keep the bar. Web only: `ObjectiveView.progress.target` is still sent.
- **Tests**: server — `core/journal/service.spec.ts` (visibility, relic clue, completeness), `app/query/journal/overview.spec.ts` (hidden Journal, only discovered arcs and no leak of totals / undiscovered ids or titles / missing titles, chain once started with its open site, world entry alone, completeness, relic tab by hint and by copy, `POST /journal/opened` idempotent), `adapter/database/repository/journal-discovery.spec.ts` (migration up / down SQL, guarded update), `app/query/expedition/exploration-queries.spec.ts` (fragment read kept); `app/test-support/expedition-world.ts` gained world entries, relic copies and `journal_opened_at`. Web — `journal/page.test.tsx` (found count, gaps 1, 2, «…», 5 and «…», 3, « Complet » only when complete, redirect, « Reliques » tab, opening page once then the first fragment's arc, reread link), `journal/appearance.test.tsx` (MONDE message once, burst once drawn, world entry, quiet at load), `expedition/ws-listener.test.ts` (first fragment announces the Journal, later ones « Nouveau fragment »), `ui/shell/dock.test.tsx` (entry hidden until visible), `objective/page.test.tsx` (lore card without target or bar).
- **Exercised** on a scratch copy of the local database (`eoneom_059_check`, dropped afterwards), server on port 3100 with `GAME_TIME_SCALE=500`: `00032` applied at boot; a new player got `{"visible":false,"opened":false,"relics_tab":false,"arcs":[],"unread_count":0}`; after inserting `frag.before.2` and `frag.before.5` rows in the scratch copy, only « Le monde d'avant » came back (`found: 2`, orders 2 and 5, no `total` / `locked` / `owned` / `step`, no other arc id or title, no missing title); with `frag.mother_compass.1` and its `chain_progress` row the chain arc appeared (`status: in_progress`) and `relics_tab` turned true while no other chain was named; `POST /journal/opened` twice returned the same `opened_at` and the Journal answered `opened: true`; a second new player saw only « Chroniques du monde » after a `world_journal_entry` row was inserted, and `GET /journal/fragment/frag.before.2` answered `journal:fragment-not-owned`. `down` then `up` of `00032` ran cleanly. The shared `eoneom` database was not migrated.

## Follow-ups

- **Lore quest texts**: `lore_before_02` and `lore_last_years_02` say « Réunissez les huit documents… » and the `_01` steps « quatre documents », which still tells the player an arc's size; rewording them (e.g. « Réunissez d'autres documents du monde d'avant. ») is a content change left to review.
- **« Reliques » tab copy**: the 050 catalogue cards still show « Étape 4 / 6 » for a chain and the relic block « 2 / 3 exemplaires »; the relic endpoints are unchanged as §4 says, so a chain's length remains visible there once the tab is open.
- **Relic without fragment**: a player who steals or is assigned a relic without owning any fragment has `relics_tab` true in principle but a hidden Journal (visibility needs a fragment or a world entry, §1), so the relic radio links to `/journal?tab=relics` redirect to the dashboard.
- **Server-side quest target**: lore quest targets are hidden on the web only; `ObjectiveView.progress.target` still carries them.
- **Visual pass**: the opening page, gaps and hidden dock entry were checked through tests and the build only, not in a browser.

## Reliquaire ([`050`](../050-relics/spec.md) « Discovery »)

The relic clue of §1 also reveals the Reliquaire building: hidden from the catalogue and refused by the server until the player has a clue (or already built it). Its inputs moved to `app/query/journal/relic-clue.ts` (`relicClueOf`, `hasRelicClue`), used by `GET /journal` and the building code.

## First steps ([`066`](../066-first-steps/spec.md))

The Journal dock entry goes through the dock reveal: same visibility rule (a fragment or a « Chroniques du monde » entry), now stored once revealed so it never disappears. It carries « Nouveau » until the Journal is opened (the opening page counts). Its burst and MONDE message stay and replace the generic INFO reveal message. The tutorial does not start while the opening page is shown.

## Evidence index

| Area | Path |
| --- | --- |
| Server | `apps/server/src/core/journal/service.ts`, `apps/server/src/app/query/journal/overview.ts`, `apps/server/src/app/command/journal/opened.ts`, `apps/server/src/web/handler/journal/index.ts`, `apps/server/src/web/router.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00032_journal_discovery.ts`, `apps/server/src/adapter/database/types.ts`, `apps/server/src/adapter/database/repository/player.ts`, `apps/server/src/app/port/repository/player.ts` |
| API client | `packages/api-client/src/endpoints/journal/{shared,index}.ts` |
| Web | `apps/web/src/modules/journal/{page,appearance}.ts(x)`, `apps/web/src/routes/journal.tsx`, `apps/web/src/ui/shell/dock.tsx`, `apps/web/src/modules/expedition/{ws-listener,hooks}.ts`, `apps/web/src/modules/world-event/ws-listener.ts`, `apps/web/src/modules/objective/{story-tab,translations}.ts(x)` |
| Tests | `apps/server/src/core/journal/service.spec.ts`, `apps/server/src/app/query/journal/overview.spec.ts`, `apps/server/src/adapter/database/repository/journal-discovery.spec.ts`, `apps/server/src/app/query/expedition/exploration-queries.spec.ts`, `apps/server/src/app/test-support/expedition-world.ts`, `apps/web/src/modules/journal/{page,appearance}.test.tsx`, `apps/web/src/modules/expedition/ws-listener.test.ts`, `apps/web/src/ui/shell/dock.test.tsx`, `apps/web/src/modules/objective/page.test.tsx` |
| Docs | `CONTEXT.md`, [`specs/README.md`](../README.md), « Journal discovery » sections in [`049`](../049-exploration-sites-events/spec.md), [`051`](../051-lore-and-story-content/spec.md), [`052`](../052-quests-and-achievements/spec.md), [`057`](../057-game-shell/spec.md) |

## Assumptions (confirm on review)

1. The **opening page text** above (title « Le carnet »).
2. Radio message: « Un carnet s'ouvre. Vos éclaireurs y ont glissé ce qu'ils ont trouvé. » on the MONDE channel.
3. A gap row « … » is also shown **before** the first owned fragment when its order is not 1; never after the last one unless complete.
4. Lore quest cards show the found count **without target or progress bar**.
5. `/journal` without a visible Journal **redirects to the city dashboard**.
6. The opening page is stored **server-side** (`player.journal_opened_at`).
