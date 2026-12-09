# Slice 066 — First steps: a short tutorial and a dock that grows with the colony

**Status**: Implemented on `main` (slice 066): migration `00038_first_steps` (tutorial columns on `player`, `player_dock_entry`, every existing player `preexisting`), the boot backfill `ensureDockBackfill()` after the objective backfill, `GET /player/onboarding` with the dock reveal evaluated and stored, `POST /player/onboarding/seen` and `/tutorial`, the dock in three groups with the « Nouveau » plate and reveal radio, the HUD player menu, and the six-bubble tutorial. See [Implementation notes](#implementation-notes).

**Index**: First steps: a short tutorial and a dock that grows with the colony

## Summary

A new player lands on the world map with the city dashboard open, a HUD full of counters and a dock of fifteen icons, most of which lead to screens that are empty or useless on day one (Défense before the Enceinte can be built, Bourse without a trading post, Classements before anything happened). The Guide of [`052`](../052-quests-and-achievements/spec.md) tells them *what to do next*, but nothing tells them *where things are*.

This slice, « Premiers pas », does three things:

1. **The dock is restructured** into three named groups, « Ville », « Suivi » and « Monde ». « Profil », « Se déconnecter » and « Console opérateur » leave the dock for a **player menu** at the right end of the HUD.
2. **The dock grows with the colony**: an entry appears when it becomes useful (Technologies with the research lab, Troupes with the cloning factory, Défense once the Enceinte can be built…). A newly revealed entry carries a **« Nouveau »** tag until the player opens it. Nothing is locked: every URL keeps working, only the dock icon is hidden.
3. **A short, skippable tutorial** (six bubbles) runs at the first launch. It points at the real interface (resources, map, dock, city panel, Bâtiments) and ends on the **first Guide step**, which then takes over. « Passer » is on every bubble; « Revoir le tutoriel » sits in the player menu.

Tutorial state, revealed entries and « Nouveau » tags are stored per player on the server, so they follow the player across devices. Alpha players keep a full dock with no « Nouveau » tag and never see the tutorial unless they ask for it.

**Depends on**: [`041`](../041-app-shell-navigation/spec.md) (shell, landmarks), [`052`](../052-quests-and-achievements/spec.md) (Guide position, objective state reads, dashboard strip), [`057`](../057-game-shell/spec.md) (HUD, dock, panels, radio, completion bursts, frames), [`059`](../059-journal-discovery/spec.md) (Journal visibility and its appearance), [`063`](../063-bug-reports/spec.md) (HUD bug-report button). Reads [`033`](../033-alliances/spec.md) (membership, invitations), [`035`](../035-faction-exchange/spec.md) (orders), [`053`](../053-world-events/spec.md) (world events), [`054`](../054-player-profiles/spec.md) (battle record), [`056`](../056-guilds/spec.md) (membership).

## Decisions (locked)

Owner decisions (2026-12-03; review confirmations marked « review »), then the decisions this spec takes on top of them (marked « spec »).

| Topic | Decision |
| --- | --- |
| **Dock** | **Restructured and revealed progressively.** Groups « Ville », « Suivi », « Monde » with separators; Profil and Se déconnecter move to a player menu in the HUD. |
| **Progressive reveal** | Each dock entry has an **unlock condition tied to real progression** (buildings, troops, guide position, events received). Revealed entries show « Nouveau » until visited. **Routes are never gated.** |
| **Alpha players** | Everything their progress already unlocks shows normally, **without « Nouveau »** (backfilled as seen). |
| **Tutorial** | **5–6 short steps** at the first launch, anchored to real UI elements; **« Passer »** on every step; **« Revoir le tutoriel »** later; completion or skip **stored per player on the server**. |
| **Accessibility** | Focus management, Escape closes, keyboard navigation, reduced motion, works at **1280 × 720**, a missing anchor **skips its step** instead of blocking the game. |
| **Guide** | The tutorial ends by pointing at the **first Guide step**; no duplicated content; the Guide stays the long-term onboarding. |
| Reveal is sticky (spec) | Once revealed, an entry **never hides again** (a lost lab does not remove Technologies). |
| Latest reveal (spec) | An entry is revealed **at the latest when the Guide step whose « Y aller » link points to it becomes active**, so the Guide never sends the player to an icon that is not there. |
| Where state lives (spec) | **Server, per player**: one table of revealed entries with `revealed_at` / `seen_at`, three columns on `player` for the tutorial. Not `localStorage` (see [§3](#3-the-nouveau-tag)). |
| Who computes reveals (spec) | **The server**, on `GET /player/onboarding`, from the state reads of the objective engine (052). Only entries not yet revealed are evaluated. |
| Reveal table (review) | The reveal conditions of [§2.1](#21-conditions) are confirmed, in particular Alliance after `guide_outpost` closed, Classements after `guide_explore` closed, Rapports at the first report or letter, Événements only once a world event concerned the player, and Défense as soon as the Enceinte is buildable (Architecture 2), `guide_wall` reached, an Enceinte built or a defense owned. |
| Admin console (review) | « Console opérateur » moves to the **player menu** with Profil and Se déconnecter; the dock holds only game screens. |
| Bug-report button (spec) | Stays its own HUD icon, always visible (063); the player menu does not duplicate it. |
| Tutorial component (spec) | **Custom**, small, built on `Frame` and the panel styles; **no library** (see [§5.5](#55-why-a-custom-component)). |
| Tutorial is modal (review) | While a bubble is open the game behind is **inert** (blocked): the bubble explains, the player acts after, rather than clicking the spotlit element. |
| Escape (review) | Escape **counts as « Passer »**: it ends the tutorial for good (`skipped`), the replay staying one click away in the player menu. |
| Alpha tutorial (review) | Alpha players (`preexisting`) **never** get the tutorial automatically; they can start it from « Revoir le tutoriel ». |
| Reveal message (review) | An **INFO radio message** accompanies each reveal during a session (about ten in a game's early life), except the Journal, which keeps its 059 MONDE message. |
| Replay (spec) | « Revoir le tutoriel » **never writes** to the server. |

## Vocabulary (in `CONTEXT.md`)

| Term | Meaning |
| --- | --- |
| **Tutorial** (« Premiers pas ») | The six-bubble walk through the interface shown at the first launch. Teaches *where things are*; the Guide teaches *what to do*. |
| **Dock group** | One of « Ville », « Suivi », « Monde »: a run of dock entries between separators. |
| **Revealed entry** | A dock entry whose unlock condition has held at least once for the player. Hidden entries are reachable by URL, only their icon is missing. |
| **« Nouveau » tag** | The mark on a revealed entry the player has not opened yet. |
| **Player menu** | The HUD menu holding Profil, Revoir le tutoriel, Console opérateur (admins) and Se déconnecter. |

`CONTEXT.md` « Guide » keeps « Avoid: tutorial, onboarding » for the Guide itself, and gains « see Tutorial » so the two stay distinct.

## 1. Dock structure

```
 ┌────┐
 │ [] │  Ville          ┐
 │ [] │  Bâtiments      │
 │ [] │  Technologies   │  « Ville »   (outpost: Avant-poste, Troupes, Déplacements)
 │ [] │  Troupes        │
 │ [] │  Défense        │
 │ [] │  Déplacements   ┘
 │────│
 │ [] │  Objectifs      ┐
 │ [] │  Événements     │  « Suivi »
 │ [] │  Rapports…      │
 │ [] │  Journal        ┘
 │────│
 │ [] │  Alliance       ┐
 │ [] │  Guildes        │  « Monde »
 │ [] │  Classements    │
 │ [] │  Bourse         ┘
 └────┘
```

- Three groups, each an `<ul aria-label="Ville|Suivi|Monde">` inside `nav[aria-label="Navigation principale"]`, separated by the existing thin rust rule. No visible group title (the dock is 64 px wide); the label is for screen readers.
- A group with no revealed entry is not rendered, nor its separator (a new player sees « Ville » and « Suivi » only).
- The bottom of the dock is empty: « Console opérateur » and « Se déconnecter » move to the player menu ([§4](#4-player-menu)). With at most 14 entries the dock fits at 720 px of height in the 40 px compact mode of 057 (14 × 40 + gaps + 2 separators ≈ 620 px), which removes the « short screens » overflow follow-up of 057 for 1280 × 720.
- The order is fixed whatever the order of reveal ([§2](#2-progressive-reveal)): a newly revealed entry takes its place in its group, never at the end.
- Outposts keep their three entries (« Avant-poste », « Troupes », « Déplacements »), always shown: an outpost only exists once the player has units.
- Badges and the active state of 057 §5 are unchanged.

## 2. Progressive reveal

### 2.1 Conditions

« Guide step X reached » = the Guide position (052: its first step not closed) is X or later, or the line is finished. « closed » = claimed or skipped. Conditions use step **codes**, so steps added later (such as the Guide step of [`064`](../064-fog-and-reconnaissance/spec.md)) do not shift them.

| Entry | Revealed when (any of) | Guide step that links to it | Why |
| --- | --- | --- | --- |
| Ville | always | — | The landing screen. |
| Bâtiments | always | `guide_recycling` (step 1) | The first thing to do. |
| Technologies | `research_lab` ≥ 1 in any city | `guide_architecture` (6), after `guide_lab` (5) | The catalogue needs the lab (every technology requires `research_lab` ≥ 1). |
| Troupes | `cloning_factory` ≥ 1 in any city · the player owns ≥ 1 unit | `guide_scouts` (9), after `guide_cloning` (8) | Every unit requires the cloning factory (`TroopRequirement`). |
| Défense | `architecture` ≥ 2 (the Enceinte becomes buildable: `CITY_WALL` in `core/requirement/constant/building.ts`) · Guide step `guide_wall` (19) reached · `city_wall` ≥ 1 in any city | `guide_wall` (19) | The Enceinte is built from the Défense tab itself, not from the building list ([`029`](../029-city-defenses/spec.md) §Enceinte), and every other defense requires it (`DefenseRequirement`). A condition on `city_wall` ≥ 1 alone would be circular: the entry appears as soon as the Enceinte can be built. |
| Déplacements | the player owns ≥ 1 unit · the player has ≥ 1 movement in progress | `guide_explore` (10) links to the map; the send wizard lives here | Nothing to send before. |
| Objectifs | always | — | The Guide lives there; the tutorial ends on it. |
| Événements | a world event is announced or active now · a world event ended after the player's `created_at` | — | Shows only once the world did something. The HUD badges keep linking to `/events`. |
| Rapports et courrier | the player has ≥ 1 report · ≥ 1 letter received | — | Appears with the first message; a letter from another player or from the game (063) reveals it. |
| Journal | the 059 rule: ≥ 1 fragment owned or ≥ 1 « Chroniques du monde » entry unlocked | `guide_journal` (12) links to the map | Unchanged, now part of the same mechanism. |
| Alliance | Guide step `guide_outpost` (13) **closed** · member of an alliance · a pending invitation received | `guide_alliance` (23) | Social play once the colony stands on its own; an invitation must never go unnoticed. |
| Guildes | Guide step `guide_guild` (18) reached · member of a guild | `guide_guild` (18) | Revealed exactly when the Guide asks for a guild. |
| Classements | Guide step `guide_explore` (10) **closed** · the player has fought ≥ 1 battle (054 record) | — | Comparing oneself makes sense once troops are out. |
| Bourse | `trading_post` ≥ 1 in any city · the player has ≥ 1 exchange order | `guide_trade` (22), after `guide_trading_post` (21) | The Bourse of the faction opens with the comptoir (035). |

A new player therefore starts with **Ville, Bâtiments, Objectifs**, plus Événements when a world event is running. Following the Guide reveals, in order: Technologies (step 5), Défense (Architecture 2, step 7), Troupes (8), Déplacements (9), Classements (10), Rapports (first report), Journal (first fragment), Alliance (13), Guildes (18), Bourse (21).

### 2.2 Rules

- **Sticky**: a revealed entry is stored and never hidden again.
- **Latest reveal**: the conditions above already satisfy it (each linked entry is revealed by the step before its link at the latest, or by the step itself). A test asserts it for every Guide step whose web link targets a dock entry.
- **`guide_wall` points at Défense**: its « Y aller » must open the Défense tab, where the Enceinte is built. Today it links to Bâtiments (`guide_wall.link: 'building'` in `apps/web/src/modules/objective/translations.ts`), so this slice adds a `defense` link target: `ObjectiveLinkTarget` and `OBJECTIVE_LINK_LABELS` (« Défense ») in `translations.ts`, and `guideLink` in `apps/web/src/modules/objective/guide-tab.tsx` (route `/city/$cityId/base/defense`), then sets `guide_wall.link: 'defense'`.
- **No gating**: hidden entries keep their routes, panels and API. A link from elsewhere (an alliance tag on a profile, a HUD event badge, a radio message, a Guide « Y aller ») opens the screen normally; opening it does **not** reveal the entry (the condition does), but it does mark it seen if it is already revealed.
- **System players** are never evaluated (they have no web client).
- **When it is evaluated**: on `GET /player/onboarding` ([§7](#7-api)). The web refetches that query when a WebSocket event that can change a condition arrives (building, research, recruitment and defense finished; movement departed or arrived; report or letter received; world event updated; alliance and guild membership or invitation; exchange order filled; `objective:progressed`) and after its own Guide claim or skip.

### 2.3 Appearance during a session

When a refetch returns an entry that was not in the previous answer of the session:

- its icon appears with the 057 completion burst (once drawn, like 059's `useJournalAppearance`), nothing under `prefers-reduced-motion`;
- an **INFO radio message** « Nouvel accès dans le dock : <label>. » with « Ouvrir » (opens the entry), id `dock-revealed-<entry>` so it is never stacked twice;
- the **Journal** keeps its own 059 burst and MONDE message « Un carnet s'ouvre… » instead of the INFO line (no double message);
- the first answer of a session is quiet: entries already revealed just render (with their tag if unseen).

## 3. The « Nouveau » tag

- **Look**: a small plate across the bottom edge of the dock button, « Nouveau » in `text-caption`, stencil face, amber on `plate` with a copper edge; it does not cover the count badge (top-right). In the 40 px compact mode the plate overflows the button by a few pixels, inside the 64 px column. The tooltip reads « Technologies · Nouveau ».
- **Screen readers**: the link's accessible name gains « , nouveau » (« Technologies, nouveau »), before the badge words.
- **Seen**: the tag goes away the first time the entry's **screen** opens (`screenOf(pathname).entry` equals the entry), whatever the way in (dock, link, direct URL, radio, Back). The web calls `POST /player/onboarding/seen` once and updates the cached answer optimistically. For the Journal, the opening page of 059 counts.
- **Outposts** share the player's tags: « Troupes » new in a city is new in an outpost too.

**Why the server and not `localStorage`**: the reveal itself must be stored server-side to be sticky and to be backfilled for alpha players, so `seen_at` lives on the same row at no extra cost; a `localStorage` tag would come back on every new device or browser and after clearing site data, and could not be backfilled. A seen call is one tiny idempotent write per entry, at most fourteen in a player's life.

## 4. Player menu

- **Place**: the right end of the HUD, after the clock. The bug-report button (063) and the « Nouvelle version disponible » notice (062) stay where they are, before the clock.
- **Button**: the player's name (body font, `text-meta`) with a small chevron, in a compact frame; under 1440 px of width only a person glyph is shown, the name stays in `aria-label` (« Menu du joueur : <nom> »). `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`.
- **Items** (`role="menu"` / `menuitem`, framed dropdown aligned right, above the dock like the location list):
  1. « Profil » → `/player/<own id>` (own profile, 054).
  2. « Revoir le tutoriel » ([§5.4](#54-replay)).
  3. « Console opérateur » → `/admin`, admins only (`useObservabilitySession().is_admin`, as the dock today).
  4. separator, then « Se déconnecter » (same logout as today, `hover:text-danger`).
- **Keyboard**: Enter / Space / ArrowDown open on the first item, ArrowUp on the last; arrows cycle; Home / End; Escape or Tab closes and returns focus to the button; a click outside closes. The 057 Escape listener already skips menus.
- The own player id and name come from `GET /player/onboarding` (`player`), which retires the `myAlliance.viewer_player_id` workaround the dock uses today for « Profil ».
- `screenOf` keeps the « Profil » title for the own profile but lights **no** dock entry (`profile` leaves `DockEntryKey`); the menu item carries `aria-current="page"` there.

## 5. Tutorial « Premiers pas »

### 5.1 When it runs

- **Automatically** once, for a player whose `tutorial_state` is `pending`, when the shell has rendered with a city: after login the landing already opens `/city/<id>/base`; on any other first route the tutorial first navigates there (`replace`). It starts about 600 ms after the city query has data, so the panel has slid in and the counters are filled.
- Not on admin pages, not on an outpost route without a city to go to, not while the 059 opening page or a modal dialog (bug report) is open (it waits for it to close).
- It ends with « Passer » / Escape on any step (`skipped`, with the step number) or « Commencer » on the last step (`completed`). Either way `POST /player/onboarding/tutorial` is sent once; if it fails the tutorial still closes for the session and shows again at the next load (the state is still `pending`).

### 5.2 Steps

Each bubble: a stencilled title, two or three short sentences, « Étape n sur 6 », buttons « Passer » (left, quiet), « Précédent » (from step 2), « Suivant » (primary; « Commencer » on step 6). Texts are in-world in tone but practical, and never repeat the Guide's hints.

| # | Anchor (`data-tutorial`) | Title | Text |
| --- | --- | --- | --- |
| 1 | `resources` (the HUD counters) | « Vos ressources » | « Bienvenue dans votre colonie. Plastique, champignons, plasma et eau montent en direct, la production par heure inscrite dessous ; l'énergie compare ce que la ville consomme à ce qu'elle produit. Un entrepôt plein passe au rouge et ne stocke plus rien : cliquez sur un compteur pour le détail. » |
| 2 | `world` (the part of the map the panels leave visible: the world area minus `occludedLeft`) | « Le monde » | « Autour de votre ville s'étend la carte. Survolez une case pour un aperçu, cliquez dessus pour ses actions et ses détails : terrain, ressources, occupants. Glissez pour vous déplacer, la molette zoome. » |
| 3 | `dock` (the dock `nav`) | « Le dock » | « Chaque icône ouvre un panneau. De nouvelles icônes apparaîtront à mesure que la colonie grandit : elles portent la mention « Nouveau » jusqu'à votre première visite. » |
| 4 | `main-panel` (the open main panel, the city dashboard) | « Votre ville » | « Le tableau de bord résume la ville : production, énergie, chantiers, recherches et déplacements en cours. La croix referme le panneau et rend la carte ; le dock le rouvre. » |
| 5 | `[data-dock-entry="buildings"]` | « Bâtiments » | « Tout commence ici. Choisissez un bâtiment : il s'ouvre dans le panneau de détail avec son coût, sa durée et le bouton « Construire ». Les chantiers lancés s'affichent sur le tableau de bord. » |
| 6 | `guide` (the objectives strip of the dashboard, 052; fallback `[data-dock-entry="objectives"]`) | « Le guide prend le relais » | « Le guide vous propose une étape à la fois, avec une récompense à la clé. Première étape : « <titre de l'étape> ». Vous pourrez revoir ces premiers pas depuis le menu du joueur, en haut à droite. » |

- Step 6 reads the current Guide step from the cached `GET /objective` (052) and quotes its **title only** (the hint stays on the Guide card next to it, no duplicate). Without a current step (line finished, replay by a veteran) the sentence becomes « Ses étapes vous attendent dans Objectifs. ».
- « Commencer » closes the tutorial as `completed` and follows the current step's « Y aller » link (052 translations, e.g. Bâtiments for « Relancer le recyclage »); without a current step it opens `/objectives`.
- The copy describes the interface only; any sentence touching a game rule is re-checked against the code at implementation (queues are being reworked in parallel work).
- If [`064`](../064-fog-and-reconnaissance/spec.md) has shipped, step 2 adds « Au-delà, le brouillard : vos éclaireurs le repousseront. » (copy only).

### 5.3 Behaviour and accessibility

- **Spotlight**: a full-screen overlay, portalled to `body` above the HUD (`z` above 50), dims the screen (`rgb(0 0 0 / 0.6)`) except a rounded hole around the anchor's rectangle plus 6 px, drawn with one absolutely positioned element and a large `box-shadow`. A thin amber ring outlines the hole. The overlay catches every pointer event.
- **Bubble**: a `Frame` (`frame--compact`) with the `frame-title` plate, max width 360 px, max height `100vh − 32 px` with its body scrolling. Placement is a pure function of the anchor rectangle and the viewport: the side with the most room among right, below, left, above, 12 px from the hole, clamped 16 px inside the viewport; when no side fits (the world anchor at 1280 × 720) it sits **inside** the hole, near its top-left corner. Recomputed on resize, on scroll and when the anchor resizes (`ResizeObserver`).
- **Dialog**: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` (title), `aria-describedby` (text). The shell root gets `inert` while the tutorial is open, so the game behind cannot be focused or clicked; the bubble is outside it.
- **Focus**: on each step focus moves to the bubble title (`tabIndex={-1}`), so screen readers read title, text and « Étape n sur 6 »; Tab and Shift+Tab cycle through the bubble's buttons only; on close focus returns to the element focused before the tutorial started, or to the « Objectifs » dock entry.
- **Keyboard**: Escape = « Passer » (the event is prevented, so the 057 listener does not also close a panel); ArrowRight / ArrowLeft = « Suivant » / « Précédent »; Enter and Space activate the focused button.
- **Reduced motion**: no fade, no movement of the hole between steps, no pulse of the ring; everything jumps.
- **Missing anchor**: a step waits up to 1.5 s for its anchor (present, non-zero size, at least partly in the viewport); otherwise it is skipped in the direction of travel (forward on « Suivant », backward on « Précédent »). If no step can be shown at all, the tutorial ends silently as `completed` with step 0 so it never comes back as a blank overlay. An anchor that disappears mid-step (resize, navigation by Back) triggers the same skip.
- **1280 × 720**: every bubble fits without covering its anchor except the world step (inside the hole by design); checked by placement tests at 1280 × 720 and 1920 × 1080 and a manual browser pass.
- **Contrast**: bubble text uses the 040 ink and label tokens on `plate`; the dim layer is not text.

### 5.4 Replay

« Revoir le tutoriel » (player menu) navigates to the current city's dashboard (the first city from an outpost), then starts at step 1 once the anchors are there. Replay sends nothing to the server, so it works for every state including `preexisting`. « Commencer » at the end still follows the Guide link.

### 5.5 Why a custom component

- The web app has a deliberately small dependency list (React, TanStack, Konva, classnames); tour libraries bring their own styling, positioning engines and often their own focus handling, which would have to be overridden to match `Frame`, `frame-title`, the 040 tokens and the 057 Escape order.
- What is needed is small: one overlay with a hole, one bubble, a placement function, a step list and a focus trap — a few hundred lines, testable in jsdom with the placement math as a pure function.
- `inert`, `ResizeObserver` and `matchMedia('(prefers-reduced-motion)')` cover the hard parts natively in the supported browsers (057 targets desktop browsers from 1280 px).

## 6. Handover to the Guide (052)

- The tutorial explains the **interface**; the Guide explains the **game**. The tutorial never names a building level, a cost or an order of play; its only game sentence is the title of the current Guide step, quoted in step 6.
- The Guide card and dashboard strip are unchanged. The dock reveal follows the Guide ([§2.1](#21-conditions)), so the icon each step needs is there when the step opens.
- 052's « It replaces a tutorial: no scripted overlay, no locked UI » becomes: the Guide stays the long-term onboarding; a six-bubble interface tutorial introduces the screen once and hands over to it; still no locked UI (hidden dock icons, no gated route).

## 7. API

All three are authenticated player routes (`authMiddleware`); system players never call them.

### `GET /player/onboarding`

Evaluates the dock conditions of the entries not yet revealed, stores new reveals (`insert … on conflict do nothing`), and answers:

```ts
export type DockEntryCode =
  | 'city' | 'buildings' | 'technologies' | 'troops' | 'defense' | 'movements'
  | 'objectives' | 'events' | 'reports' | 'journal'
  | 'alliance' | 'guilds' | 'ranking' | 'exchange'

export type TutorialState = 'pending' | 'completed' | 'skipped' | 'preexisting'

export interface OnboardingDataResponse {
  player: { id: string, name: string }
  tutorial: { state: TutorialState, closed_at: number | null, closed_step: number | null }
  /** Revealed entries only, in dock order. Always-entries come with `revealed_at` = player creation and `seen: true`. */
  dock: { entry: DockEntryCode, revealed_at: number, seen: boolean }[]
}
```

Once every conditional entry is revealed, the call is two reads (player row and dock rows). Otherwise the state reads are only those the remaining conditions need, through `ObjectiveStateQuery` (building and troop families, guide position) plus small counts (movements, reports, letters, defenses, orders, world events, alliance invitation, battle record).

### `POST /player/onboarding/seen`

`{ entry }` → `{ entry, seen_at }`. Sets `seen_at` when the entry is revealed and not seen yet; later calls return the stored time. An entry that is not revealed answers `{ entry, seen_at: null }` (no error: the screen may be opened by URL). An unknown code → `onboarding:entry-invalid`. Always-entries answer the player creation time.

### `POST /player/onboarding/tutorial`

`{ outcome: 'completed' | 'skipped', step: number }` (`step` 0–6) → `{ tutorial }`. Only a `pending` tutorial changes; any later call returns the stored state unchanged (idempotent, replays never call it). Errors: `onboarding:tutorial-outcome-invalid`, `onboarding:tutorial-step-invalid`. Codes registered in `web/known-error-codes.ts` with French copies in the web translations.

## 8. Persistence and alpha players

Migration **`00038_first_steps`** (066 shipped before [`064`](../064-fog-and-reconnaissance/spec.md) and [`065`](../065-territory/spec.md), which planned `00038` and `00039` and now take the next free numbers):

- `player.tutorial_state text not null default 'pending'`, checked to `pending`, `completed`, `skipped`, `preexisting`;
- `player.tutorial_closed_at timestamptz null`, `player.tutorial_closed_step smallint null`;
- every row existing at migration time (humans and system players) is set to `preexisting`;
- table `player_dock_entry`: `player_id` (FK `player`, `ON DELETE CASCADE`), `entry text`, `revealed_at timestamptz not null`, `seen_at timestamptz null`, primary key `(player_id, entry)`. Only conditional entries get rows.
- `down` drops the table and the three columns.

**Backfill** (boot command `ensureDockBackfill()`, `app/command/onboarding/backfill.ts`, run after migrations and after 052's `ensureObjectiveBackfill()` since it reads the Guide position): for each human player whose counter `meta:dock_backfill_version` is below `DOCK_BACKFILL_VERSION` (1), evaluate every conditional entry and insert the revealed ones with `revealed_at = seen_at = now`, then set the counter. Batches of 100, one transaction per player, a second boot is a no-op. Alpha players thus see their usual dock without a single « Nouveau » tag, and entries they reach later show it normally.

**New players**: `bootstrapPlayer` leaves the default `pending` and sets the backfill counter to `DOCK_BACKFILL_VERSION` (like 052's `meta:backfill_version`), so the backfill never marks a newcomer's entries as seen.

## 9. Web

- **`modules/onboarding/`**: `hooks.ts` (`useOnboarding` with query key `['onboarding']`, `useMarkDockSeen` optimistic, `useCloseTutorial`), `dock-reveal.ts` (entry order and groups, `isRevealed`, `useDockAppearance` for the burst and INFO radio of §2.3, `useMarkSeenOnScreen` reading `screenOf`), `ws-listener.ts` (invalidates `['onboarding']` on the events of §2.2; the existing listeners stay untouched), `tutorial/{steps,placement,store,tutorial}.ts(x)` (step list with anchors and copy, pure placement, a small module store with `start('auto' | 'replay')`, the overlay and bubble), `translations.ts` (copy of this spec, error codes).
- **Dock** (`ui/shell/dock.tsx`): groups as in §1; an entry renders when revealed (outposts: always their three); loading → the always-entries only, no tag; query error → every entry, no tag (navigation never breaks); « Nouveau » plate and accessible name; Profil, Console opérateur and Se déconnecter removed.
- **HUD** (`ui/shell/hud.tsx`): `PlayerMenu` (`ui/shell/player-menu.tsx`) after `HudClock`; `HudResources` root gets `data-tutorial="resources"`.
- **Anchors**: `data-tutorial="world"` on the world area of `world-layout.tsx` (the step rect subtracts `occludedLeft` from the shell context), `data-tutorial="dock"` on the dock `nav`, `data-tutorial="main-panel"` on the main panel section (`ui/shell/panel.tsx`), `data-tutorial="guide"` on the dashboard objectives strip; `data-dock-entry` already exists.
- **Shell** (`world-layout.tsx`): mounts the tutorial controller once (auto start rule of §5.1) and sets `inert` on the shell root while it is open.
- **Screens** (`ui/shell/screens.ts`): `profile` leaves `DockEntryKey`; the own profile screen keeps its title with `entry: null`.
- **Guide link** (`modules/objective/{translations.ts,guide-tab.tsx}`): new `defense` link target, used by `guide_wall` ([§2.2](#22-rules)).

## Testing

| Area | Tests |
| --- | --- |
| Conditions (server, pure) | Each entry's condition true and false, including the alternative triggers (owned unit without cloning factory, Défense at Architecture 2 with no wall built, at `guide_wall` reached, at `city_wall` ≥ 1, pending alliance invitation, battle fought, exchange order); always-entries; guide thresholds by code (`guide_explore` closed, `guide_outpost` closed, `guide_guild` reached, line finished); **latest reveal**: for every Guide step whose web link targets a dock entry, the entry is revealed when that step becomes active. |
| Overview | New player → Ville, Bâtiments, Objectifs (+ Événements with an active event); a new reveal is stored with `seen: false`; sticky after losing the lab; revealed entries are not re-evaluated (state reads skipped when all are revealed); concurrent calls insert once; `player` id and name. |
| Seen | Marks once, returns the stored time afterwards; not revealed → `seen_at: null`, nothing stored; unknown code → `onboarding:entry-invalid`. |
| Tutorial endpoint | `pending` → `completed` / `skipped` with step and time; second call unchanged; `preexisting` unchanged; bad outcome or step → errors. |
| Persistence | Migration up / down SQL; existing rows `preexisting`, new rows `pending`; bootstrap sets the backfill counter. |
| Backfill | Alpha player gets every satisfied entry as seen; nothing unsatisfied; second boot no-op; newcomers and system players untouched; waits for the objective backfill. |
| Routes | Auth required on the three routes; known error codes translated. |
| Dock (web) | Groups and their `aria-label`; empty « Monde » not rendered with its separator; hidden entries absent but their routes still render; « Nouveau » plate, tooltip and accessible name; opening the screen by dock, link or direct URL sends one seen call and removes the tag; loading and error fallbacks; outpost entries; no Profil / Console / logout buttons. |
| Appearance (web) | A reveal during the session plays one burst and one INFO radio with « Ouvrir »; quiet at first load; Journal gets only the 059 MONDE message; nothing under reduced motion. |
| Player menu (web) | Opens and closes by click, Enter, arrows; Escape and Tab return focus; Profil link; admin item only for admins; logout; « Revoir le tutoriel » navigates to the city dashboard then starts without a server call. |
| Tutorial (web) | Starts once for `pending` only, after navigating to the dashboard; not over the 059 opening page or the bug-report form; six steps in order with « Étape n sur 6 »; « Passer » on each step posts `skipped` with that step; Escape posts `skipped` and does not close the main panel; « Commencer » posts `completed` and follows the Guide link (or `/objectives`); focus on the title, trapped in the bubble, restored on close; arrows; missing anchor skipped forward and backward; no anchor at all → closes as `completed`, step 0; shell `inert` while open; reduced motion removes transitions; failed POST still closes. |
| Placement (web, pure) | Each anchor at 1280 × 720 and 1920 × 1080: bubble inside the viewport with 16 px margins, not over the hole except the world step (inside); side choice; clamping. |
| HUD (web) | Player menu after the clock; bug-report button and version notice still present. |
| Screens (web) | Own profile → title « Profil », `entry: null`. |
| Guide link (web) | `guide_wall` « Y aller » opens `/city/$cityId/base/defense` with the label « Défense »; no Guide step links to Bâtiments for the Enceinte. |

Manual pass in a browser at 1280 × 720 and 1920 × 1080: the six bubbles, the dock of a new player growing through the first Guide steps, and an alpha account showing a full dock without tags.

## Out of scope

- Gating routes or API calls by the reveal (never).
- An admin funnel of the tutorial (`tutorial_closed_step` makes it possible later on the 052 objectives admin page).
- Tutorials for later screens (Bourse, Alliance…): the Guide hints and the « Nouveau » tag cover them.
- Mobile and screens below 1280 px (057).
- Changing the Guide steps, their rewards or their copy (only the link target of `guide_wall` changes, [§2.2](#22-rules)).

## Files

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/onboarding/{constant,service,error}.ts` (+ `service.spec.ts`): entry codes, groups, always-entries, conditions as a pure function of a `DockState` (building and technology levels from the 052 state reads, Architecture included for Défense), `DOCK_BACKFILL_VERSION`, tutorial outcome and step validation |
| Commands / queries | `apps/server/src/app/query/onboarding/overview.ts` (evaluate and store reveals, + spec), `app/command/onboarding/{seen,tutorial,backfill}.ts` (+ specs), `app/query/objective/state.ts` (reused), `app/command/player/bootstrap.ts` (backfill counter), `apps/server/src/index.ts` (boot backfill after 052's) |
| Persistence | `apps/server/src/adapter/database/migrations/00038_first_steps.ts`, `adapter/database/types.ts`, `adapter/database/repository/onboarding.ts`, `repository/index.ts`, `app/port/repository/{onboarding,generic}.ts`, `repository/player.ts` (tutorial columns), small counts in the movement, report, mail, defense, exchange, world event and alliance repositories where missing |
| HTTP | `apps/server/src/web/handler/onboarding/index.ts`, `web/router.ts`, `web/known-error-codes.ts`, `web/onboarding-routes.spec.ts` |
| API client | `packages/api-client/src/endpoints/onboarding/{shared,index}.ts`, `endpoints/index.ts` |
| Web | `apps/web/src/modules/onboarding/{hooks,dock-reveal,ws-listener,translations}.ts`, `modules/onboarding/tutorial/{steps,placement,store,tutorial}.ts(x)`, `apps/web/src/ui/shell/{dock,hud,player-menu,world-layout,panel,screens,hud-resources}.ts(x)`, `modules/location/dashboard/objectives-strip.tsx`, `apps/web/src/modules/objective/{translations.ts,guide-tab.tsx}` (new `defense` link target; `guide_wall` links to Défense instead of Bâtiments), `index.css` (overlay, hole, « Nouveau » plate), `helpers/error-translations.ts`, the alias `#onboarding` |
| Tests | the server specs above; `apps/web/src/modules/onboarding/{dock-reveal,ws-listener}.test.ts`, `modules/onboarding/tutorial/{placement.test.ts,tutorial.test.tsx}`, `ui/shell/{dock,hud,player-menu}.test.tsx`, `ui/shell/screens.test.ts` |
| Docs | `CONTEXT.md` (Tutorial, Dock group, Revealed entry, « Nouveau » tag, Player menu; « Guide » cross-reference), `specs/README.md`, the sections below |

## Updates to other specs

| Spec | Update |
| --- | --- |
| [`041`](../041-app-shell-navigation/spec.md) | New section « First steps (066) »: the empire entries of 041 (already replaced by the 057 dock) are now split into « Suivi » and « Monde » and revealed progressively; « Profil » and « Se déconnecter » live in the HUD player menu. Skip link and `main#workspace` unchanged; the shell root is `inert` while the tutorial is open. |
| [`057`](../057-game-shell/spec.md) | §5 Dock: groups « Ville », « Suivi », « Monde » (was colony / empire / admin + logout), progressive reveal with the « Nouveau » plate, Profil / Console opérateur / Se déconnecter moved out; §4 HUD: player menu after the clock; the Escape listener's « skips dialogs » covers the tutorial; « Short screens » follow-up resolved for 720 px. New section « First steps (066) ». |
| [`052`](../052-quests-and-achievements/spec.md) | Summary line « It replaces a tutorial: no scripted overlay, no locked UI » amended as in [§6](#6-handover-to-the-guide-052); new section « First steps (066) »: the dock reveal reads the Guide position by step code (`guide_explore`, `guide_outpost`, `guide_guild`), the tutorial's last step quotes the current step title and follows its link; `guide_wall` « Y aller » now opens Défense (new `defense` link target); vocabulary « Guide » gains « see Tutorial ». |
| [`029`](../029-city-defenses/spec.md) | New line « First steps (066) »: the Défense dock entry appears when the Enceinte becomes buildable (Architecture 2), since the Enceinte is built from that tab. |
| [`059`](../059-journal-discovery/spec.md) | New section « First steps (066) »: the Journal dock entry goes through the dock reveal (same visibility rule, now stored once revealed); it carries « Nouveau » until the Journal is opened (the opening page counts); its burst and MONDE message stay and replace the generic INFO reveal message. |
| [`063`](../063-bug-reports/spec.md) | New section « First steps (066) »: the bug-report button stays its own HUD icon before the clock, always visible; the new player menu sits after the clock and does not repeat it; the tutorial does not start while the bug-report form is open. |
| [`064`](../064-fog-and-reconnaissance/spec.md) | If it ships first: one extra sentence in tutorial step 2 (§5.2); its new Guide step does not shift any reveal (conditions use step codes). |
| `README.md` | Row 066. |

## Implementation notes

- **Domain** (`core/onboarding/`): `constant.ts` (14 entry codes in dock order, `DOCK_GROUPS`, always-entries, `GUIDE_STEP_DOCK_LINK`, `DOCK_BACKFILL_VERSION` 1, batch 100, counter `meta:dock_backfill_version`, tutorial states and outcomes, 6 steps), `error.ts` (`onboarding:entry-invalid`, `onboarding:tutorial-outcome-invalid`, `onboarding:tutorial-step-invalid`), `service.ts` (Guide position by code, the conditions of §2.1 as a pure function of a `DockState`, the sources each entry needs so a fully revealed player costs no state read; the Architecture level of Défense comes from `BuildingRequirement` for `city_wall`, so it follows the requirement table). These files use relative imports only, since the API client re-exports them.
- **Latest reveal by construction**: besides the conditions of §2.1, an entry is revealed as soon as a Guide step whose « Y aller » leads to it is reached (`GUIDE_STEP_DOCK_LINK`, the server copy of the web links; a web test checks both agree). The rule of §2.2 thus holds even for a player who skipped the steps before; the spec expected the conditions alone to imply it.
- **Overview** (`app/query/onboarding/overview.ts`, `state.ts`): system players are never evaluated; only the entries not yet revealed are, with the 052 state reads (`ObjectiveStateQuery`: building and technology levels, owned troops by role, guild and alliance membership, battles) plus the Guide rows and one aggregated SQL (`readDockCounts`: owned defenses, movements in progress, reports, letters received, Journal fragments, exchange orders, pending alliance invitations, announced or active world events, world events ended since `created_at`). Reveals are inserted with `ON CONFLICT DO NOTHING` (concurrent calls insert once) and re-listed. The always-entries are in every answer with `seen: true`; the Journal also needs the world entries of the content (059 rule).
- **Deviation, persistence**: the tutorial columns are read and written through the new onboarding repository, not `repository/player.ts`; the small counts are one query of that repository instead of new methods in seven repositories.
- **Alpha players before their objective backfill**: the dock backfill reads the Guide position, so it waits per player until `meta:backfill_version` of 052 is up to date (inner join on that counter). Until then, a `preexisting` player whose dock counter is still below the version has reveals stored as already seen by the overview too, so no « Nouveau » tag shows for an entry they had before.
- **Persistence**: migration `00038_first_steps` (the number 066 actually took; 064 and 065 renumber after it): `tutorial_state text not null default 'pending'` with a check on the four states, `tutorial_closed_at`, `tutorial_closed_step smallint`, `UPDATE player SET tutorial_state = 'preexisting'`, table `player_dock_entry` (primary key `(player_id, entry)`, cascade on player delete). `down` drops the table and the columns. `bootstrapPlayer` raises `meta:dock_backfill_version` with 052's counters.
- **HTTP**: `GET /player/onboarding`, `POST /player/onboarding/seen`, `POST /player/onboarding/tutorial`, each behind `authMiddleware`; the error codes are registered and translated (« Entrée du dock inconnue », « Issue du tutoriel inconnue », « Étape du tutoriel invalide »). API client `client.onboarding` (`overview`, `seen`, `closeTutorial`).
- **Web** (`modules/onboarding/`, alias `#onboarding`): `useOnboarding` (key `['onboarding']`, 30 s stale), `useMarkDockSeen` (optimistic), `useCloseTutorial`; `dock-reveal.ts` (`dockVisibility`, `dockEntryPath`, `useDockAppearance`, `useMarkSeenOnScreen` called by `world-layout.tsx` with `screenOf`); `ws-listener.ts` (17 events, registered with the other listeners in `modules/auth/hooks.ts`); a Guide claim or skip invalidates `['onboarding']`.
- **Dock and player menu**: as in §1–§4. The dock links keep their 057 badges; « nouveau » sits before the badge words in the accessible name. `PlayerMenu` (`ui/shell/player-menu.tsx`) uses `useDialogFocus` for Escape and focus return; Tab closes it and returns focus to the button. `dock.tsx` no longer reads the alliance or the session; `world-layout.tsx` no longer reads the alliance for the own profile.
- **Tutorial** (`modules/onboarding/tutorial/`): `placement.ts` (pure), `steps.ts` (copy and anchors; the world step subtracts `occludedLeft`), `store.ts` (`startTutorial('auto' | 'replay')`, the auto start handled once per session), `tutorial.tsx` (`TutorialController` mounted once in `world-layout.tsx`). Auto start waits while a modal dialog other than the bubble or the 059 opening page (`#journal-carnet-title`) is shown. The bubble uses `useDialogFocus` (trap, focus return to the opener or the « Objectifs » entry); Escape and the arrows are also caught by a capture-phase document listener so Escape never reaches the panels' listener, wherever the focus is. Under reduced motion the overlay carries `data-motion="reduce"` and every transition and animation is off.
- **Copy adjustments**: step 1 no longer asks to hover for the capacity (the HUD shows it inline since 057's feedback pass) and explains the energy counter; step 2 matches the map (hover card, click opens the cell menu and its details); step 4 lists what the dashboard actually shows. 064 has not shipped, so step 2 has no fog sentence.
- **Shell** `inert` covers the skip link and `.game-shell` (HUD, dock, panels, map) while a tutorial runs, auto or replay.

## Evidence

Checks run on 2026-12-03, with slice 067 work in progress in the same tree.

| Check | Result |
| --- | --- |
| `yarn client:build`, `yarn build` | pass |
| `CI=true yarn server:test` | 306 files, 2064 tests pass (2 skipped) |
| `yarn web:test` | every 066 test passes (onboarding, tutorial, placement, dock, HUD, player menu, screens, guide links, App, a11y); 29 failures in 18 files, all in files changed by the 067 work in progress |
| `tsc --noEmit` | server 40 (baseline 40); web 64 (baseline 60), the 4 extra in `modules/cost/index.test.tsx` and `modules/terraform/format.test.ts` (067 work), none in 066 files |
| Migration on a scratch copy of the database (dropped afterwards) | up: existing players `preexisting`, a new row `pending`, the check refuses other states; the backfill stored the satisfied entries of an alpha player as seen, a second run did nothing; seen on an unrevealed entry returned `null`; a second tutorial close changed nothing; down removed the table and the columns, up again worked |

Not done: the manual browser pass at 1280 × 720 and 1920 × 1080.

## Assumptions (confirm on review)

1. Tutorial copy of §5.2.

## Fog and reconnaissance (slice 064)

Tutorial step « Le monde » adds one sentence on the fog (`apps/web/src/modules/onboarding/tutorial/steps.ts`); the new Guide step `guide_reconnaissance` links to the map and shifts no dock reveal. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Occupation, milice et révolte (slice 070)

The « Défense » entry's captured-city trigger is removed: no city is captured any more. See [`070`](../070-occupation/spec.md).

## Liens d'objectifs et notification de recrutement (slice 078)

The Tutorial's last « follow » opens the current Guide step's first target not reached in its detail (e.g. the Centre de recyclage), instead of the whole catalogue. See [`078`](../078-objective-links-and-recruit-notice/spec.md).
