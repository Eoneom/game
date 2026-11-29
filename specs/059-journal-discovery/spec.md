# Slice 059 — Journal discovery: the mystery piece by piece

**Status**: Planned.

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

## Vocabulary (to add to `CONTEXT.md` on implementation)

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

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Server | `apps/server/src/app/query/journal/*`, `apps/server/src/app/command/journal/opened.ts`, `apps/server/src/core/journal/*` |
| Web | `apps/web/src/modules/journal/*`, `apps/web/src/ui/shell/dock.tsx`, radio message in `modules/expedition/ws-listener.ts` |

## Assumptions (confirm on review)

1. The **opening page text** above (title « Le carnet »).
2. Radio message: « Un carnet s'ouvre. Vos éclaireurs y ont glissé ce qu'ils ont trouvé. » on the MONDE channel.
3. A gap row « … » is also shown **before** the first owned fragment when its order is not 1; never after the last one unless complete.
4. Lore quest cards show the found count **without target or progress bar**.
5. `/journal` without a visible Journal **redirects to the city dashboard**.
6. The opening page is stored **server-side** (`player.journal_opened_at`).
