# Slice 067 — UI consistency: coordinates, resources and shared formats

**Status**: Implemented on `main` (slices 067 part 1 and part 2). See [Implementation notes (part 1)](#implementation-notes-part-1) and [Implementation notes (part 2)](#implementation-notes-part-2).

**Index**: UI consistency: coordinates, resources and shared formats

## Summary

The game shell (057) made every screen a panel over the world map, but the content of the panels still shows the same things in many different ways:

- **Coordinates** come in two formats (« 12.34 » from `formatCoordinates` in `helpers/transform.ts`, « (12, 34) » hand-built in about twenty other files). Almost none of them lead to the map: only the alliance member list, the journal « Voir sur la carte » and the movement details have a link, and those links **leave the current panel** for `…/world/map`.
- **Resources** are shown with their icon in the HUD, costs, cargo and rewards, but as plain words in reports, routes, guild jobs, relic and terraforming costs, the exchange and building details. Four components keep their own copy of the icon table (`movement/cargo-icons.tsx`, `objective/parts.tsx`, `ui/catalogue/card.tsx`, `modules/cost/index.tsx`), about a dozen helpers build « 420 plastique » strings, and the wreckage lines use the text glyphs « ▣ ◍ ✦ ».

The owner asked for two rules applied everywhere:

1. **Every coordinate shown is clickable** and centres the world map on that cell, opening its cell detail.
2. **Every resource amount shows its resource icon.**

The owner then asked to look for other gaps of the same kind: small patterns that should be the same everywhere and that shared components can fix. This spec keeps the ones the code confirms (each with file references) and ranks them by value and effort ([§3](#3-other-consistency-gaps-ranked)): confirmation before destructive actions, player names as profile links, numbers, durations and dates in one format, tooltips on icon-only buttons, copying coordinates, entity names as links, alliance links, and empty and loading states.

No game rule changes. **No server, API or database change** ([§5](#5-server-and-api)).

**Depends on**: [`012`](../012-communication-reports/spec.md) (reports), [`032`](../032-messaging/spec.md) (chat, letters), [`040`](../040-readability-typography-theme/spec.md) (type tokens, guard tests), [`044`](../044-world-map-revamp/spec.md) (map URL `x`, `y`, cell drawer), [`045`](../045-movements-revamp/spec.md) (movement list, send wizard, cargo icons), [`054`](../054-player-profiles/spec.md) (`PlayerLink`), [`057`](../057-game-shell/spec.md) (world behind the panels, `detail=` param, `useShell`).

## Decisions (locked)

The first two rows are the owner's request; the others are decisions this spec takes (marked « spec »).

| Topic | Decision |
| --- | --- |
| **Coordinates** | Every coordinate shown to the player is a link that centres the world map on the cell and opens its cell detail. |
| **Resources** | Every amount of plastique, champignon, plasma, eau pure or énergie is shown with the matching icon from `apps/web/src/ui/icon/`. |
| **One coordinate format** (spec) | « (x, y) » everywhere, for links and plain text alike. The « x.y » format of `formatCoordinates` goes away. |
| **Navigation** (spec) | No route change: the link keeps the current path (main panel stays open) and sets `x`, `y` and `detail=cell:x:y` in the search params, the mechanism the world already reads on every route (057 §3, `modules/map/page.tsx` « External focus »). It **pushes** a history entry, so Back returns to the previous detail (report, movement…). |
| **Forms are not lost** (spec) | When the open detail is a form (`send`, `route`), or the link is set to « centre only », the link sets `x` and `y` only: the map centres and selects the cell, and the detail stays. |
| **Free text** (spec) | Chat, letters, alliance texts and story texts get a client-side **linkifier** for « (x, y) » only (bounds 1 to `WORLD_SIZE`). « x:y » and « x.y » are not linked (they collide with times and decimals). |
| **Server text** (spec) | No server change. Every report already carries structured coordinates and amounts; the only coordinates in server-written prose are world event announcements in the chat (`core/world-event/announcement.ts`), already written « (x, y) », which the linkifier covers. |
| **Admin** (spec) | Out of scope for links and icons: the operator console has no world (057 « Admin »). It only picks up the new text format through the shared formatter. |
| **Not linked** (spec) | A coordinate is plain text (in the « (x, y) » format) where a link cannot or should not be: inside another button or `<option>`, in `title` and `aria-label`, in radio messages (each message is already one button, 057 §7), on the map's own hover card, cell menu and cell drawer title (the cell is already the selection). See [§1.6](#16-not-linked). |
| **Resource names** (spec) | One table for icon, label and amount wording: « Plastique », « Champignon », « Plasma », « Eau pure », « Énergie » as labels; in amounts « 420 plastique », « 420 champignon », « 15 plasma », « 30 eau pure »: every resource name is **invariable** (owner decision: a resource is a material, the icon carries the meaning). Icons stay `aria-hidden`; the name is read by screen readers (`sr-only`). |
| **Text-only contexts** (spec) | Where only text fits (`title`, `aria-label`, `<option>`, radio, validation messages), one shared text formatter writes the same wording, without glyphs. |
| **Guard test** (spec) | A guard test, built like `ui/typography-guard.test.ts`, fails on hand-built coordinate strings, on « number + resource word » strings, on the « ▣ ◍ » glyphs and on `window.confirm` outside the shared modules and an explicit allowlist ([§6](#6-testing)). |

## Vocabulary

No new domain term; `CONTEXT.md` is unchanged. Web terms used here:

| Term | Meaning |
| --- | --- |
| **Coordinates link** | « (x, y) » rendered by `CoordinatesLink`: centres the world on the cell and opens its cell detail. |
| **Location label** | A place as « Name (x, y) », « Avant-poste (x, y) », « [TAG] Name (x, y) », with the coordinates as a coordinates link. |
| **Resource amount** | Icon + amount (+ hidden name) rendered by `ResourceAmount`; a list of them is a `ResourceList`. |
| **Game time** | A dated moment rendered by `GameTime`: relative in the past (« il y a 5 min »), a clock in the future (« demain à 14:32 »), the exact date in `title`. |
| **Entity link** | A unit, building, technology or defense name rendered by `EntityLink`: opens its catalogue panel with the entry in the detail panel. |

## 1. Coordinates

### 1.1 One format

- `formatCoordinates(c)` moves to `apps/web/src/helpers/coordinates.ts` and returns « (12, 34) » (parentheses included). `helpers/transform.ts` re-exports it during the change, then the re-export is removed.
- Every caller that added its own parentheses (`${name} (${formatCoordinates(c)})`) drops them. The helpers that hand-build « (x, y) » (`expedition-details.tsx` `at`, `world-event-details.tsx` and `world-event/page.tsx` `coords`, `world-event/translations.ts` `at`, `relic-details.tsx` `cityLabel`, `map/page.tsx` `menuTitle`, `map/hover-card.tsx`, `guild/job-card.tsx`, `expedition/ws-listener.ts`…) call it instead.
- The HUD location switcher sorts by `formatCoordinates` strings today (`ui/shell/location-switcher.tsx:66`); it sorts numerically by `x`, then `y`.

### 1.2 `CoordinatesLink`

New `apps/web/src/ui/coordinates-link.tsx`, built like `PlayerLink` (`modules/player/link.tsx`), which already opens profiles in the detail panel when `useShell()` is set.

```tsx
<CoordinatesLink coordinates={{ x: 12, y: 34 }} />                 // « (12, 34) »
<CoordinatesLink coordinates={c} centreOnly />                     // keeps the open detail
<CoordinatesLink coordinates={c}>Voir sur la carte</CoordinatesLink> // custom text, same behaviour
```

**Behaviour in the shell** (`useShell()` not null):

- A router `Link` to the **current pathname** with search `previous => ({ ...previous, x, y, detail: formatDetail('cell', cellDetailId(c)) })`, **without** `replace` (unlike `useDetail().open`, which replaces an open detail). So it is a real `<a href>`: middle-click and « open in a new tab » work, and Back closes the cell detail and brings back what was there.
- `zoom` and `layers` are kept as they are.
- The world reacts without new code: `MapWorkspace` (`modules/map/page.tsx`) already centres and selects the cell when `x`/`y` change from outside (« External focus », with the pulse), and recentres a `cell` detail that the panels cover (`centerForVisibleArea` with `occludedLeft`).
- **Centre only**: `detail` is left untouched when `centreOnly` is set, or when the current detail is of kind `send` or `route` (forms whose state would be lost). The map still centres, selects and pulses the cell.
- Clicking coordinates that are already the selection and the URL centre changes nothing in the URL; the map does not move. Accepted (no nonce param).

**Outside the shell** (operator console, tests without a shell): a plain `<span>` with the same text, no link.

**Look and access**:

- Inherits the surrounding size; `font-mono tabular-nums text-amber`, underline on hover and focus, the 040 focus ring.
- Accessible name and tooltip « Voir (12, 34) sur la carte » (`aria-label` and `title`; the visible text is part of the name, so voice control matches it).
- Keyboard: a normal link (Tab, Enter).
- In clickable rows (`<tr onClick>` in `movement/list/row.tsx`, `<li onClick>` in `communication/report/list.tsx`, the route table) the link stops the click and the Enter key from reaching the row, so the row does not also open.

**Hook**: the same file exports `useShowOnMap()` → `(c: Coordinates, options?: { centreOnly?: boolean }) => void` for buttons that are not links (the existing « Voir sur la carte » buttons) and `coordinatesSearch(c, options)` for the search update, so both paths share one rule.

### 1.3 `LocationLabel`

New `apps/web/src/modules/movement/location-label.tsx` (next to today's `location-label.ts`): renders the place name and a `CoordinatesLink`, from the same `LocationDirectory` (`useLocationDirectory`). The text helpers stay for text-only contexts and change to the new format:

| Text helper today | Rendering in JSX after 067 | Text helper kept for |
| --- | --- | --- |
| `formatLocationLabel` (`movement/location-label.ts`) | `<LocationLabel coordinates directory />` | send wizard `<option>`s and picker buttons, page titles |
| `formatIncomingTarget` (`movement/incoming/translations.ts`) | `<IncomingTargetLabel target />` (kind + name + link) | radio messages |
| `formatSpyTarget` (`communication/report/spy-translations.ts`) | `<SpyTargetLabel target />` | none (tests only) |
| `formatEndpoint` (`route/format.ts`) | `<RouteEndpointLabel endpoint />` (owner as `PlayerLink`, see [§3.2](#32-player-names-link-to-the-profile)) | `title` of the route row |

### 1.4 Free text: `LinkifiedText`

New `apps/web/src/ui/linkified-text.tsx`: `<LinkifiedText text={…} />` renders a string with every recognised coordinate pair replaced by a `CoordinatesLink` that keeps the original spelling.

- **Pattern**: `(` integer `,` integer `)`, spaces (normal, non-breaking, narrow non-breaking) allowed around the numbers and the comma: « (12, 34) », « (12,34) », « ( 12 , 34 ) ».
- **Bounds**: each number 1 to `WORLD_SIZE` (400 today, from `@eoneom/api-client`), no leading zero; « (0, 5) », « (401, 2) », « (012, 5) » stay text.
- **Not linked**: « 12:34 » (times), « 12.34 » (the old format, and decimals), « 12,34 » without parentheses (French decimals), « [12, 34] ».
- At most 20 links per text; the rest stays text.
- Line breaks and `whitespace-pre-wrap` are kept (the component returns fragments inside the existing element).
- Applied to:

| Text | File |
| --- | --- |
| Chat messages, players and « Annonce » | `communication/chat/panel.tsx:62`, `:101` |
| Letter body | `communication/mail/details.tsx:36` |
| Alliance description and application message | `alliance/public-view.tsx:44`, `alliance/my-alliance.tsx:95`, `:263` |
| World event story (page and report) | `world-event/page.tsx:269`, `communication/report/world-event-details.tsx:46` |
| Journal fragment | `journal/page.tsx:93` |
| Expedition texts (dialog and report) | `expedition/dialog.tsx:41`, `:77`, `communication/report/expedition-details.tsx:56`, `:156` |
| Story step text | `objective/story-tab.tsx:47` |

- Not applied to: the collapsed chat bar's last line (part of the « Ouvrir la discussion » control), radio messages, the mail list rows (each row opens the letter).

### 1.5 Server text

Checked in `apps/server/src`: reports carry `origin`, `destination` and per-type coordinates as structured fields, and every report sentence that shows them is built on the client (`communication/report/*.tsx`). The only prose written on the server with coordinates is the world event chat announcement (`core/world-event/announcement.ts` `at()`, « (x, y) », sent through `app/command/world-event/lifecycle.ts`), handled by `LinkifiedText`. The AI goal labels (`core/player/system/goal/generator.ts`) and the observability summary (`core/system-player/observability/summary.ts`) are admin-only. **No report format needs a new structured field.**

### 1.6 Not linked

| Place | File | Why | Change |
| --- | --- | --- | --- |
| HUD location switcher entries | `ui/shell/location-switcher.tsx:72`, `:79` | The entry is a button that switches location and recentres already | New format, numeric sort |
| Send wizard pickers (own cities, outposts, allied cities, recent targets) | `movement/send/step-destination.tsx:103–118`, `:162–195` | Each entry is a button choosing the destination | New format |
| Route form, guild city select, relic target select | `route/form.tsx:84–101`, `guild/my-guild.tsx:44`, `relic/copy-card.tsx:75` | `<option>` | New format |
| Map hover card, cell menu label, cell drawer title, drawer title | `map/hover-card.tsx:47`, `:73`, `map/cell-menu.tsx:257`, `map/drawer/cell.tsx:94`, `map/page.tsx:434`, `:650` | The cell is the current selection | New format; the cell drawer gains « Copier » ([§3.6](#36-copy-coordinates)) |
| Relic map power confirmation « sur la case (x, y) ? » | `relic/map-use.tsx:32` | Dialog over the selected cell | New format |
| World event HUD badges and map labels | `world-event/translations.ts:128–141` (`bannerLine`), `world-event/map.ts` | Badge is a button; map labels are canvas | New format |
| Radio messages | `expedition/ws-listener.ts:20` and others | The message is one button | New format |
| Admin console | `admin/system-player-observability/{brain-panel,stats-panel,ongoing-movement-item,format-event}.ts(x)`, `admin/relics/page.tsx:93`, `admin/world-events/page.tsx:229`, `:273`, `admin/bug-reports/page.tsx:138` | No world ([Decisions](#decisions-locked)) | New format where they use `formatCoordinates`; hand-built ones may stay |

### 1.7 Inventory: coordinates shown to the player

« Today » gives the current rendering. « Link » is `CoordinatesLink` unless noted.

| # | Place | File | Today | Change |
| --- | --- | --- | --- | --- |
| 1 | Report list rows, origin → destination | `communication/report/list.tsx:106–108` | « 3.4 → 5.6 », row clickable | Two links (row click stopped); also show `ReportTypeLabels[report.type]` instead of the raw type code at `:101` (bug found while checking) |
| 2 | Exploration report | `communication/report/details.tsx:109–110` | « Source: 3.4 » / « Destination: 5.6 » | « Source : », « Destination : » + links |
| 3 | Trade report, both cities | `details.tsx:135–136` | « Name (3.4) » | `LocationLabel`-style name + link |
| 4 | Delivery report | `details.tsx:174` | « 3.4 → 5.6 » | Links |
| 5 | Reinforcement report | `details.tsx:193` | « 3.4 → 5.6 » | Links |
| 6 | Battle report | `details.tsx:234` | « 3.4 → 5.6 » | Links |
| 7 | Fallback report | `details.tsx:340–341` | « Source: 3.4 » | As #2 |
| 8 | Spy report header | `communication/report/spy-details.tsx:101` | « 3.4 → 5.6 » | Links |
| 9 | Spy target (spy and spy-detected) | `spy-details.tsx:103`, `:131` via `formatSpyTarget` | « Ville Bastion (4.4) — owner » | `SpyTargetLabel` |
| 10 | Expedition report, site and new trail | `communication/report/expedition-details.tsx:128`, `:150–151` | « (x, y) » text | Links |
| 11 | Relic report, cities | `communication/report/relic-details.tsx:14` (`cityLabel`), used in every line | « Name (x, y) » text in sentences | Lines return nodes ([§2.5](#25-report-lines-become-nodes)); city name + link |
| 12 | World event report, region and locations | `communication/report/world-event-details.tsx:11`, `:35–36` | « (x, y) » text | Links |
| 13 | Wreckage lines (battle, collect, spy) | `communication/report/wreckage.tsx:62`, `:89–97`, `:147` | « Restent sur la case (x, y) », `formatLocationLabel`, « Récupération en (x, y) » | Links, `LocationLabel` |
| 14 | Terraform report | `terraform/report-details.tsx:43` | « Ville 3.4 » | Link |
| 15 | Movement list, origin and destination | `movement/list/row.tsx:127–128` | `formatLocationLabel` text, row clickable | `LocationLabel` (row click stopped) |
| 16 | Movement details | `movement/details/index.tsx:83`, `:86`, « Voir sur la carte » `:140` | text; button goes to `…/world/map` (closes the panel) | `LocationLabel`; « Voir sur la carte » uses `useShowOnMap(destination, { centreOnly: true })` so the movement stays open |
| 17 | Incoming attacks list | `movement/list/incoming-row.tsx:36` | `formatIncomingTarget` text | `IncomingTargetLabel` |
| 18 | Incoming attack details | `movement/incoming/details.tsx:28` | target text; `origin` (sent from Détection 2, `packages/api-client/src/endpoints/troop/movement/incoming.ts:21`) not shown | `IncomingTargetLabel`; new line « Origine : » + link when `origin` is present |
| 19 | Location dashboard movements card | `location/dashboard/movements-card.tsx:183`, `:186` | « 3.4 » | Links |
| 20 | Send wizard, chosen cell | `movement/send/step-destination.tsx:145` | « Case 3.4 : » | Link, `centreOnly` (the wizard stays) |
| 21 | Send wizard recap | `movement/send/recap-panel.tsx:60` | « 3.4 » | Link, `centreOnly` |
| 22 | Send wizard summary title | `movement/send/index.tsx:246` | string « … (3.4) depuis … » | New format (title string) |
| 23 | City dashboard header | `city/dashboard/index.tsx:36` | « 3.4 » | Link |
| 24 | Outpost dashboard header | `outpost/dashboard/index.tsx:115` | « 3.4 » | Link |
| 25 | Alliance member cities | `alliance/my-alliance.tsx:176–187` | Name and « (3.4) » in one link to `/city/$cityId/world/map` (closes the panel) | City name text + `CoordinatesLink` |
| 26 | Alliance reinforcements | `alliance/reinforcements.tsx:61` | « Name (3.4) — host » | Name + link |
| 27 | Route table and details, endpoints | `route/table.tsx:56`, `route/details.tsx:90` via `formatEndpoint` | text | `RouteEndpointLabel` |
| 28 | Guild job card, target cell | `guild/job-card.tsx:20` | « name · x, y » (no parentheses) | Link |
| 29 | Journal, open trail | `journal/page.tsx:117` + `MapLink` `:58–67` | « (x, y) » text + link to `…/world/map` | One `CoordinatesLink`; `MapLink` removed |
| 30 | Expedition dialog, site | `expedition/dialog.tsx:74` | « (x, y) » in a joined string | Link |
| 31 | World events page, horde cities | `world-event/page.tsx:108`, `:140` | « (x, y) » muted | Links |
| 32 | World events page, region or place | `world-event/page.tsx:252` | « Région de (x, y), rayon r » | Link |
| 33 | « Cibles et menaces » list | `map/drawer/targets.tsx:94` | « (x, y) » text | Link (opens the cell detail, Back returns to the list) |
| 34 | Chat, letters, alliance and story texts | [§1.4](#14-free-text-linkifiedtext) (10 places) | plain text | `LinkifiedText` |

Totals: **34 places** to link (the last row covers 10 text blocks), **9 groups** kept as text in the new format ([§1.6](#16-not-linked)), 1 bug fixed in passing (#1).

### 1.8 Interaction with 064

Fog and reconnaissance (064, planned) hides cells the viewer never saw. A coordinates link still centres the map and opens the cell detail on any cell; the map and the cell detail show what the viewer knows (an « Inconnu » cell shows as unknown). The link never fetches or reveals anything, and coordinates a player types in the chat are linked whatever the reader knows of the cell.

## 2. Resources

### 2.1 One resource table

New `apps/web/src/ui/resource/resources.ts`: for each of `plastic`, `mushroom`, `plasma`, `water`, `energy` the icon component, the label (« Plastique »…), and the amount wording (`amountName(resource)`: « plastique », « champignon », « plasma », « eau pure », « énergie », invariable). It replaces the copies in `movement/cargo-icons.tsx:10`, `objective/parts.tsx:13`, `ui/catalogue/card.tsx:73–79`, `modules/cost/index.tsx`, `ui/shell/hud-resources.tsx:195–201`, and the name maps in `route/format.ts:18`, `relic/translations.ts:27`, `terraform/format.ts:52`, `guild/translations.ts:61`, `exchange/translations.ts:12–20`, `world-event/translations.ts:27` (the last keeps its article forms « le plastique » for sentences).

Today the wording differs: « champignon » (reports, routes, cargo) vs « champignons » (relic costs, shelter, objective rewards), « eau » (relic costs) vs « eau pure ». After 067 there is one wording.

### 2.2 Components

`apps/web/src/ui/resource-item.tsx` moves to `apps/web/src/ui/resource/` and grows into three components (the existing `ResourceItem` look is kept as the `full` format):

| Component | Renders | Props |
| --- | --- | --- |
| `ResourceAmount` | icon (`aria-hidden`) + amount + `sr-only` amount name | `resource`, `amount`, `format` `'full'` (« 12 480 ») or `'compact'` (« 12,4 k », exact value in `title`), `available?` ([§2.3](#23-insufficient-amounts)), `sign?` (`+` / `−` for gains and losses), `className` |
| `ResourceList` | the non-zero entries of an amounts object, in table order, separated by a gap (no « · » text) | `amounts` (`Partial<Record<Resource, number>>`), `format`, `available?`, `empty?` (« — » by default, or `null`) |
| `ResourceLabel` | icon + label, for coefficients and column headers | `resource`, `children?` (e.g. « ×1,42 ») |

And one text formatter for text-only contexts: `formatResources(amounts, { format })` → « 420 plastique, 80 eau pure » (`title`, `aria-label`, radio, `<option>`, validation messages).

The existing components become thin users of these: `CargoIcons` → `ResourceList`; `RewardLine` → `ResourceList`; `Cost` and the catalogue `CostChip` → `ResourceAmount` with `available`; `EnergyReadout` keeps its bar and uses the table's icon.

### 2.3 Insufficient amounts

Costs already turn red when the stock is short (`modules/cost/index.tsx` `CostResource`, `ui/catalogue/card.tsx:56`) but never say how much is missing. `ResourceAmount` with `available` set and `amount > available`:

- danger colour (as today), `data-short`;
- `full` format: a caption after the amount « manque 1 240 »; `compact` format: in the tooltip « Plastique : 5 000 (manque 1 240) » and in the `sr-only` text.

Used by: `Cost` (building, technology, troop, defense details), the catalogue cards, terraforming tiers (`terraform/city-panel.tsx:95`, `terraform/outpost-card.tsx:161`, which today only disable the button through `canAfford`), relic study, awaken and rebuild costs (`relic/copy-card.tsx:45`, `:56`, `relic/rebuild.tsx:28`, `relic/power-row.tsx:73`) against the city's stock.

### 2.4 Inventory: resource amounts shown to the player

**Already with icons** (11 places, moved onto the shared table and components, no visible change except the wording and [§2.3](#23-insufficient-amounts)):

| Place | File |
| --- | --- |
| HUD counters | `ui/shell/hud-resources.tsx` |
| Resource panel (041) | `ui/header/resources/panel.tsx` |
| Production breakdown | `ui/production-breakdown-table.tsx` |
| Dashboard production card | `location/dashboard/production-card.tsx` |
| Energy readout (dashboard, building details) | `ui/energy-readout.tsx` |
| Cost block (details) | `modules/cost/index.tsx` |
| Catalogue card cost chips | `ui/catalogue/card.tsx` |
| Movement cargo (list, details, wizard recap and summary) | `movement/cargo-icons.tsx` |
| Send wizard resource step | `movement/send/resources/index.tsx` |
| Objective and achievement rewards | `objective/parts.tsx` |
| Quick trade resource selector | `exchange/quick-trade/resource-selector.tsx` |

**Words or glyphs only** (to change):

| # | Place | File | Today | Change |
| --- | --- | --- | --- | --- |
| 1 | Battle report loot and shelter | `communication/report/details.tsx:258`, `:261` (`formatResources` `:50`) | « Butin : 420 plastique, 80 champignon » | `ResourceList` |
| 2 | Battle report rounds, plasma spent column | `details.tsx:304`, `:316` | header « Plasma dépensé » | `ResourceLabel` in the header |
| 3 | Delivery report | `details.tsx:181` | « … : 300 plastique » | `ResourceList` |
| 4 | Trade report, sent, received, refunded | `details.tsx:132`, `:138–142` | words | `ResourceList` / `ResourceAmount` |
| 5 | Spy report stock | `communication/report/spy-details.tsx:64` | « Stock : 1200 plastique, … » (zeros included) | `ResourceList` (all four, zeros shown) |
| 6 | Expedition report outcome and loss | `communication/report/expedition-details.tsx:20–26` (`formatExpeditionResources`) | words | `ResourceList` |
| 7 | Relic report « Versé dans la ville » | `communication/report/relic-details.tsx:66–70` | words via #6 | `ResourceList` |
| 8 | World event report rewards and caravan | `communication/report/world-event-details.tsx:23–27`, `:55` | words | `ResourceList`, `ResourceAmount` |
| 9 | Guild report refund | `communication/report/guild-details.tsx:51–56` | words via #6 | `ResourceList` |
| 10 | Wreckage lines (battle, collect, spy) | `communication/report/wreckage.tsx:55–62`, `:133–134`, `:167–172` (`formatWreckageNonZero`) | glyphs « ▣ 10 000 ✦ 600 » | `ResourceList` |
| 11 | Cell drawer wreckage | `map/drawer/cell.tsx:156` (`formatWreckageAmounts`, `map/wreckage.ts:57–66`) | glyphs, zeros included | `ResourceList` (zeros shown) |
| 12 | Cell drawer terrain coefficients | `map/drawer/cell.tsx:137–138` | « Plastique : 1,42 » | `ResourceLabel` |
| 13 | Map hover card coefficients | `map/hover-card.tsx:89` | glyphs « ▣ 1,42 · ◍ 0,88 · ≋ … · ☼ … » | `ResourceLabel` for plastique, champignon, eau; solar keeps its own glyph (not a resource) |
| 14 | Route table and details cargo, thresholds | `route/format.ts:62–92` (`formatCargo`, rules) via `route/table.tsx`, `route/details.tsx` | words | `ResourceList`; rule text keeps words inside the sentence but with the icon (`ResourceAmount` inline) |
| 15 | Route form amount fields | `route/form.tsx` (resource inputs) | « Plastique » labels | `ResourceLabel` as field label |
| 16 | Terraforming tier cost | `terraform/format.ts:86–92` via `city-panel.tsx:95`, `outpost-card.tsx:161` | « 30 000 plastique · … » | `ResourceList` with `available` |
| 17 | Terraforming coefficients | `terraform/format.ts:75`, `:121` | « Champignon ×0,57 → ×0,67 » | `ResourceLabel` |
| 18 | Relic costs (study, awaken, rebuild, powers) | `relic/translations.ts:33–37` (`formatRelicCost`) via `copy-card.tsx`, `rebuild.tsx`, `power-row.tsx`, `map-use.tsx` | « 5 000 plasma · 500 eau » | `ResourceList` with `available` (buttons keep text via `formatResources` in their `aria-label`) |
| 19 | Guild job card reward and escrow | `guild/job-card.tsx:23–27`, `:81` | words | `ResourceList` |
| 20 | Guild job form amounts | `guild/job-form.tsx:162–164` | « Plastique » labels | `ResourceLabel` |
| 21 | Guild conversion | `guild/my-guild.tsx:115–160` | words in select and result | `ResourceAmount` for the result (select stays text) |
| 22 | World events page, caravan remaining | `world-event/page.tsx:217` | « Restant : 1 200 plastique, … » | `ResourceList` |
| 23 | Exchange: lot size, lots, price, escrow | `exchange/translations.ts:42–70` via `market/index.tsx:61`, `market/book.tsx`, `market/trades.tsx`, `my-orders.tsx:22`, `:99`, `quick-trade/summary.tsx:41–45`, `quick-trade/quantity-field.tsx:41`, `city/dashboard/exchange-card.tsx:26` | « 12 eau pure / lot », « 300 plastique, 45 eau pure » | `ResourceAmount` for prices (« 12 [eau] / lot ») and `ResourceList` for escrow; `aria-label`s keep `formatResources` |
| 24 | Building details: shelter, warehouse, energy, consumption | `building/details/metadata/{shelter,warehouse,energy,consumption}/index.tsx` | « 1.2k plastique », « Énergie actuelle: 40 » | `ResourceList` / `ResourceAmount` |
| 25 | Movement cargo `title` | `movement/cargo.ts` (`formatCargo`) | words | Kept as text, becomes `formatResources` |
| 26 | Quick trade validation | `exchange/quick-trade/validation.ts:101–102` | words in an error message | Kept as text (`formatResources`) |

Totals: **11 places already with icons**, **24 places to change** (#25 and #26 stay text by design), admin pages (`admin/combat-simulator`, `admin/system-player-observability`) out of scope.

### 2.5 Report lines become nodes

Several report modules build lines as strings and render them with `.map(line => <p>{line}</p>)`: `battleWreckageLines`, `collect…`, `spyWreckageLine` (`wreckage.tsx`), `relicReportLines` (`relic-details.tsx`), `worldEventReportLines` (`world-event-details.tsx`), `guildReportLines` (`guild-details.tsx`). To hold links and icons they return `React.ReactNode[]` (each line a fragment with `ResourceList` and `CoordinatesLink` inside). Their tests keep working on the rendered text: the `sr-only` names keep « 420 plastique » readable in `textContent`, and coordinates read « (4, 5) ».

## 3. Other consistency gaps (ranked)

Checked in the code on 2026-12-03. Ranked by value for the player against effort.

| Rank | Gap | Evidence | Value | Effort |
| --- | --- | --- | --- | --- |
| 1 | Destructive actions without confirmation, and three confirmation styles | [§3.1](#31-confirm-destructive-actions) | High (resources and penalties lost on one click) | S |
| 2 | Player names shown as plain text where the id is known | [§3.2](#32-player-names-link-to-the-profile) | Medium-high | S |
| 3 | Numbers in four formats, including « 12.48k » | [§3.3](#33-numbers) | Medium | M |
| 4 | Durations in ten formats, dates absolute everywhere | [§3.4](#34-durations-and-dates) | Medium | M |
| 5 | Icon-only buttons without a visible tooltip | [§3.5](#35-tooltips-on-icon-only-buttons) | Low-medium | S |
| 6 | No way to copy coordinates | [§3.6](#36-copy-coordinates) | Low-medium (pairs with the chat linkifier) | S |
| 7 | Unit, building and technology names never link to their detail | [§3.7](#37-entity-names-link-to-their-detail) | Medium | M-L |
| 8 | Alliance names shown alone are not links | [§3.8](#38-alliance-names-link-to-the-alliance) | Low | S |
| 9 | Empty and loading states written by hand in each list | [§3.9](#39-empty-and-loading-states) | Low | L |

Checked and **not kept**:

- **Live countdowns**: every player screen that shows a remaining time uses `useNow`, `CountdownProgress` or `QueueItemTiming`; the only `Date.now()` in render without a ticker is the admin world events page (`admin/world-events/page.tsx:178`).
- **Faction colours and names**: `factionColor` and `FactionTranslations` are the only sources; no hard-coded faction colour found. The one miss (incoming attacker) is handled in [§3.2](#32-player-names-link-to-the-profile).

### 3.1 Confirm destructive actions

Today:

- Native `window.confirm` in 9 player places: alliance transfer, kick, leave and dissolve (`alliance/my-alliance.tsx:149`, `:162`, `:303`, `:322`), block from the chat and from a profile (`communication/chat/panel.tsx:342`, `player/profile/identity.tsx:63`), delete a letter (`communication/mail/details.tsx:49`), abandon an outpost (`outpost/dashboard/index.tsx:52`), delete a route (`route/details.tsx:72`).
- An inline « Confirmer » step for leaving a guild (`guild/my-guild.tsx:271`).
- **No confirmation** where something is lost: cancelling the building in progress refunds **half** its cost (`PricingService.getBuildingUpgradeRefund`, `apps/server/src/core/pricing/service.ts:136`) from one click (`building/list/queue.tsx:53–56`); the same one-click cancel for research, recruitment and defense builds (`technology/list/queue.tsx:77`, `troop/list/in-progress/index.tsx:45`, `defense/queue/index.tsx:63`); cancelling a terraforming project keeps 80 % (`TERRAFORM_CANCEL_REFUND`, `core/terraform/constant.ts:17`) from one click (`terraform/city-panel.tsx:43`, `terraform/outpost-card.tsx:76`); abandoning a guild job gives a strike (056 §5) from one click (`guild/job-card.tsx:98`).

Change: one `ConfirmButton` (`apps/web/src/ui/confirm-button.tsx`): first click turns the button into « Confirmer ? » (danger) with « Non » next to it for 5 s, in place, keyboard reachable, no native dialog; an optional `consequence` line under it (« Vous récupérez 50 % du coût. », « 20 % des ressources sont perdues. », « Vous recevez un avertissement. »). Used for all the places above. Removing a queued item that has not started keeps one click: nothing is paid before it starts (`app/command/building/cancel-queued.ts` touches no stock).

### 3.2 Player names link to the profile

`PlayerLink` (054) is used in 10 files, but these show a player as text although the API sends the id:

| Place | File | Id in the API |
| --- | --- | --- |
| Alliance applications | `alliance/my-alliance.tsx:86` | `application.player.id` |
| Reinforcement owner and host | `alliance/reinforcements.tsx:35`, `:61` | `owner.id`, `host.id` |
| Guild job taker | `guild/job-card.tsx:73` | `taker.id` |
| Guild report other player | `communication/report/guild-details.tsx:13` | `other_player.id` |
| Route endpoint owner | `route/format.ts:107` | `owner.player_id` |

Change: `PlayerLink` there. Without an id in the API (incoming attacker `movement/list/incoming-row.tsx:40`, `movement/incoming/details.tsx:40`, `location/dashboard/incoming-alert.tsx:57`; spy target owner `spy-translations.ts:30`; world event participants `world-event/page.tsx:140`, `:165`) the name is shown in its faction colour when the faction is known, not linked (no server change; see Assumptions).

### 3.3 Numbers

Today: `transformDecimals` (34 uses) writes « 12.48k » (dot, English unit, no space); `toLocaleString('fr-FR')` (44 uses) and six `Intl.NumberFormat('fr-FR')` write « 12 480 »; `formatCompactAmount` (HUD) writes « 12.5k »; some report lines print raw numbers (« 1200 plastique », `details.tsx:52–55`, `spy-details.tsx:64`).

Change: `apps/web/src/helpers/number.ts` with `formatInteger` (« 12 480 », floor) and `formatCompact` (« 12,4 k », « 1,2 M », French decimal comma, narrow non-breaking space before the unit, floor so a stock is never overstated). Wherever `formatCompact` is shown, the exact value is in `title` (`ResourceAmount` does it). `transformDecimals` and `formatCompactAmount` are removed; `formatExactAmount` (`ui/header/resources/format.ts`) becomes `formatInteger`.

### 3.4 Durations and dates

Durations today, each with its own helper: `formatTime` « 1h 2min 3s » (`helpers/transform.ts:14`), `formatCompactDuration` « 2 h 05 », `formatDurationMmSs` « 01:02:03 », `formatCountdown` in `map/movements.ts:76` « 12:04 » and another `formatCountdown` in `world-event/translations.ts:63` « 1 j 22 h », `formatDelay` (`guild/translations.ts:67`) « 5 h 12 min », `formatSiteDelay` (`expedition/translations.ts:34`), `formatTerraformDuration` (`terraform/format.ts:103`), `formatDeliveryDuration` (`exchange/translations.ts:58`) « 2 h 05 min », `formatResetCountdown` (`ui/shell/clock.ts:48`).

Dates today: `formatDate` « 03/12/2026 14:32 » in 17 player places (report list, letters, journal, exchange trades and orders, route history, alliance, block list…); relative ages in three separate helpers (`formatSentAgo`, `movement/send/recent-targets.ts:53`; `formatReportAge`, `map/overlays.ts:95`; guild « Publiée il y a » with `formatDelay`).

Change:

- `apps/web/src/helpers/duration.ts` `formatDuration(seconds, style)`: `compact` « 1 j 22 h », « 2 h 05 », « 14 min », « 40 s » (cards, badges, costs); `precise` « 1 h 02 min 03 s » (live countdowns in details); `clock` « 1:02:09 » (map tokens only). The ten helpers above call it.
- **Days from 24 h, in every style** (owner question: today only the world event countdown shows days; `formatTime` writes « 52h 14min 3s », `formatDurationMmSs` « 52:14:03 », `formatCompactDuration` « 52 h 14 »). From 24 h: `compact` « 2 j 04 h » (seconds and minutes dropped), `precise` « 2 j 04 h 12 min » (seconds dropped above a day: a live countdown that long does not need them), `clock` « 2 j 04:12 ». **No months**: a month has no fixed length and no job or delay of the game comes near one; days go on (« 45 j 03 h »). Dates far away use the month name instead (`GameTime` « le 5 déc. à 14:32 », « le 3 janv. »).
- `apps/web/src/ui/game-time.tsx` `<GameTime at />`: a `<time dateTime>` element; past moments read relative (« à l'instant », « il y a 5 min », « il y a 3 h », « il y a 2 j », then « le 3 déc. ») and future ones as a clock (« à 14:32 », « demain à 14:32 », « le 5 déc. à 14:32 »); the exact date and time is always in `title` (« 3 décembre 2026 à 14:32 »). Refreshed by one shared `useNow(30_000)`. Replaces `formatDate` in player screens and the three relative helpers. Admin keeps `formatDate`.

### 3.5 Tooltips on icon-only buttons

These buttons have an `aria-label` but no visible tooltip: map zoom « − » / « + » (`map/toolbar.tsx:85`, `:96`), exchange price and lot steppers (`exchange/quick-trade/price-field.tsx:33`, `:46`, `quantity-field.tsx:25`, `:38`), the bug report form close (`communication/bug-report/form.tsx:75`), « Ignorer la nouvelle version » (`ui/version/notice.tsx:31`), « Ouvrir la discussion » (`communication/chat/panel.tsx:286`). The dock has its own tooltips (057 §5).

Change: `apps/web/src/ui/icon-button.tsx` with a required `label`, used as both `aria-label` and `title`; the buttons above use it.

### 3.6 Copy coordinates

There is no clipboard use in the web app. With the chat linkifier, copying a cell is the way to share it.

Change: a « Copier » icon button (via `IconButton`, label « Copier les coordonnées ») next to the title of the cell detail (`map/drawer/cell.tsx:94`); it copies « (x, y) » and sends the radio INFO « Coordonnées copiées. ». Nothing else gets a copy button (ids are never shown to players).

### 3.7 Entity names link to their detail

Unit, building, technology and defense names appear as text in reports (`communication/report/details.tsx:114`, `:155`, `:210`, `:272`, `:291`, `:356`), spy reports, incoming attack composition (`movement/incoming/details.tsx:52`), dashboard cards (`city/dashboard/{building,research,recruitment,fortification}-card.tsx`), guild jobs (`guild/job-card.tsx`) and objectives. Only requirements link (`requirement/link.tsx`, to the catalogue with `?code=`).

Change: `apps/web/src/ui/entity-link.tsx` `<EntityLink kind code thumb? />`, built on `RequirementLink` (it must open the matching catalogue panel, since `building`, `technology`, `troop` and `defense` details are drawn by their main panel, 057), with an optional 40 px `EntityThumb` where the row has room (report troop lists already show thumbs at `details.tsx:152`). Needs a city: outside a city (outpost, no location) the name stays text. Queue rows are left out while the queue work is in progress ([Coordination](#coordination)).

### 3.8 Alliance names link to the alliance

`[TAG] Name` of a player stays one link to the player (`PlayerLink`). An alliance shown on its own is a link only in rankings and profiles (`ranking/alliance-ranks.tsx`, `player/profile/identity.tsx:47`); the « Rejoindre une alliance » lists, invitations and applications show it as text (`alliance/no-alliance.tsx:105`, `:141`, `:174`).

Change: `apps/web/src/modules/alliance/link.tsx` `<AllianceLink id name tag />` to `/alliance/$allianceId` (public view, 033), used there.

### 3.9 Empty and loading states

« Chargement… » is written by hand in 41 files with 20 different wordings, and « Aucun… » empty lines about 90 times; only the dashboard cards have a shared empty state with a call to action (`DashboardEmpty`, `location/dashboard/card.tsx`) and skeletons (`city/dashboard/index.tsx`, `outpost/dashboard/index.tsx`, `movement/page.tsx`).

Change: `apps/web/src/ui/state.tsx` with `<Loading label? />` (one look, `aria-busy`, the 040 meta size) and `<EmptyState cta? />` (from `DashboardEmpty`), used by the panels' lists (reports, letters, movements, routes, exchange orders, guild board, journal, rankings, alliance). Lowest priority: it can move to a follow-up slice without blocking the rest.

## 4. Order of work

| Step | Content |
| --- | --- |
| 1 | `helpers/coordinates.ts` (format), `CoordinatesLink`, `useShowOnMap`, `LocationLabel` family; inventory [§1.7](#17-inventory-coordinates-shown-to-the-player) #1–33; the three « Voir sur la carte » paths migrated. |
| 2 | `LinkifiedText` ([§1.4](#14-free-text-linkifiedtext)); « Copier » in the cell detail ([§3.6](#36-copy-coordinates)). |
| 3 | `ui/resource/` table and components; existing icon users migrated; report lines as nodes; inventory [§2.4](#24-inventory-resource-amounts-shown-to-the-player); insufficient amounts. |
| 4 | `ConfirmButton`, `PlayerLink` additions, `IconButton`. |
| 5 | **Part 2.** `helpers/number.ts`, `helpers/duration.ts` (days from 24 h), `GameTime`. |
| 6 | **Part 2.** `EntityLink`, `AllianceLink`, `Loading` / `EmptyState`. |
| 7 | Guard test: the coordinate, resource-word, glyph and `window.confirm` rules switch on at the end of part 1; the `transformDecimals` rule at the end of part 2. |

Steps 1–4 are **part 1**, shipped first; steps 5–6 are **part 2** (owner decision).

## 5. Server and API

None. Every coordinate and amount listed above is already a structured field of an existing endpoint; the only server prose with coordinates (world event announcements) already uses « (x, y) ». Two optional additions are listed under [Owner decisions](#owner-decisions-review-of-2026-12-03) and are **not** part of this slice unless the owner asks.

## 6. Testing

Component tests (Vitest + Testing Library, next to each component):

- `ui/coordinates-link.test.tsx`: renders « (12, 34) » with the name « Voir (12, 34) sur la carte »; in a shell, clicking pushes `x=12&y=34&detail=cell:12:34` on the current path and keeps `zoom`, `layers` and the pathname; Back restores the previous `detail`; `centreOnly` and an open `send` or `route` detail leave `detail` untouched; outside a shell it renders a `<span>`; inside a clickable row the row handler is not called (click and Enter).
- `ui/linkified-text.test.tsx`: the accepted spellings, bounds (`0`, `401`, leading zero), the refused patterns (« 12:34 », « 12.34 », « 12,34 », « [12, 34] »), the 20-link cap, line breaks kept.
- `helpers/coordinates.test.ts`, `helpers/number.test.ts`, `helpers/duration.test.ts`: formats, French separators, floor, the duration styles.
- `ui/resource/*.test.tsx`: icon `aria-hidden`, `sr-only` wording (invariable names), `compact` tooltip with the exact value, `available` → danger, `data-short` and « manque 1 240 », `ResourceList` order, zeros hidden or shown, empty « — ».
- `ui/confirm-button.test.tsx`, `ui/icon-button.test.tsx`, `ui/game-time.test.tsx` (relative and clock wording around midnight, `title`, `dateTime`).
- Updated: `helpers/transform.test.ts`, `movement/location-label` and `spy-translations.test.ts` (new format), `communication/report/{wreckage,relic-details,world-event-details,expedition-details}.test.tsx` (lines as nodes, same text), `modules/cost/index.test.tsx`, `ui/shell/location-switcher.test.ts` (numeric sort), `ui/shell/hud.test.tsx` (number format), `modules/map/page.test.tsx` (a coordinates link while a panel is open centres and selects the cell).

**Guard test** `apps/web/src/ui/consistency-guard.test.ts` (same structure as `ui/typography-guard.test.ts`: scans `apps/web/src/**/*.{ts,tsx}` minus tests and `modules/admin/`), one rule per line pattern, each with an allowlist of files:

| Rule | Pattern (simplified) | Allowed in |
| --- | --- | --- |
| Hand-built coordinates | `${a.x}, ${a.y}`, `${a.x}.${a.y}`, JSX `{a.x}, {a.y}` | `helpers/coordinates.ts`; map canvas code where `.x`/`.y` are pixels is not matched (the rule needs the `, ` or `.` between two `${…}` of `x` then `y`) |
| `formatCoordinates(` in `.tsx` | any call | the files of [§1.6](#16-not-linked) (text-only places) |
| Number + resource word | `${…} plastique`, `} champignons?` (the plural form is also flagged), `} plasma`, `} eau( pure)?`, `} énergie` | `ui/resource/` |
| Resource glyphs | `▣`, `◍` | none |
| Native confirm | `window.confirm(` | none |
| Old number helper (after step 5) | `transformDecimals(` | none |

Each failure prints the file, line and the component to use, like the 040 guard. Map key strings like `` `${x}:${y}` `` (cache keys) do not match: the rules require a comma or a dot, and keys are added to the allowlist when they use them.

Manual check in a browser (1920 × 1080 and 1366 × 768): a coordinates link from a report in the detail panel, from the movement table, from the chat, from the send wizard (wizard kept), Back after each; a short cost in a catalogue card and in the building detail.

## Files

| Area | Path |
| --- | --- |
| New shared UI | `apps/web/src/ui/coordinates-link.tsx`, `ui/linkified-text.tsx`, `ui/resource/{resources,resource-amount,resource-list,resource-label,format}.ts(x)` (from `ui/resource-item.tsx`, removed), `ui/confirm-button.tsx`, `ui/icon-button.tsx`, `ui/game-time.tsx`, `ui/entity-link.tsx`, `ui/state.tsx` |
| New helpers | `apps/web/src/helpers/{coordinates,number,duration}.ts`; `helpers/transform.ts` loses `formatCoordinates`, `formatTime`, `formatDurationMmSs`, `formatCompactDuration`, `transformDecimals`, `formatCompactAmount`, `formatDate` (kept for admin only, or moved to `modules/admin/`) |
| Location labels | `apps/web/src/modules/movement/location-label.{ts,tsx}`, `movement/incoming/translations.ts`, `communication/report/spy-translations.ts`, `route/format.ts` |
| Reports | `apps/web/src/modules/communication/report/{list,details,spy-details,expedition-details,relic-details,world-event-details,guild-details,wreckage}.tsx`, `modules/terraform/report-details.tsx` |
| Movements | `apps/web/src/modules/movement/{cargo-icons.tsx,cargo.ts}`, `movement/list/{row,incoming-row}.tsx`, `movement/details/index.tsx`, `movement/incoming/details.tsx`, `movement/send/{index,step-destination,recap-panel}.tsx` |
| Shell and map | `apps/web/src/ui/shell/{location-switcher,hud-resources}.tsx`, `ui/header/resources/{panel,format}.ts(x)`, `modules/map/{page,hover-card,cell-menu,wreckage,overlays,movements,toolbar}.ts(x)`, `modules/map/drawer/{cell,targets}.tsx` |
| Dashboards | `apps/web/src/modules/city/dashboard/{index,exchange-card,*-card}.tsx`, `modules/outpost/dashboard/index.tsx`, `modules/location/dashboard/{movements-card,incoming-alert,production-card,card}.tsx` |
| Costs | `apps/web/src/modules/cost/index.tsx`, `ui/catalogue/card.tsx`, `ui/energy-readout.tsx`, `ui/production-breakdown-table.tsx`, `modules/building/details/metadata/{shelter,warehouse,energy,consumption}/index.tsx`, `modules/terraform/{format,city-panel,outpost-card}.ts(x)`, `modules/relic/{translations,copy-card,rebuild,power-row,map-use}.ts(x)` |
| Other screens | `apps/web/src/modules/alliance/{my-alliance,public-view,reinforcements,no-alliance,link}.tsx`, `modules/route/{table,details,form}.tsx`, `modules/guild/{job-card,job-form,my-guild,translations}.ts(x)`, `modules/journal/page.tsx`, `modules/expedition/{dialog,translations,ws-listener}.ts(x)`, `modules/world-event/{page,translations}.ts(x)`, `modules/objective/{parts,story-tab}.tsx`, `modules/exchange/{translations,my-orders}.ts(x)`, `exchange/market/{index,book,trades}.tsx`, `exchange/quick-trade/{summary,quantity-field,price-field,validation}.ts(x)`, `modules/communication/{chat/panel,mail/details,bug-report/form}.tsx`, `modules/outpost/dashboard/index.tsx`, `modules/player/profile/identity.tsx`, `ui/version/notice.tsx` |
| Queues (after the queue work, [Coordination](#coordination)) | `apps/web/src/modules/building/list/queue.tsx`, `technology/list/queue.tsx`, `troop/list/in-progress/index.tsx`, `defense/queue/index.tsx` (`ConfirmButton` on the active cancel) |
| Tests | the files of [§6](#6-testing), new `apps/web/src/ui/consistency-guard.test.ts` |
| Docs | [`specs/README.md`](../README.md) |

## Updates to other specs

On implementation, add a « UI consistency (slice 067) » line or section to:

| Spec | Update |
| --- | --- |
| [`012`](../012-communication-reports/spec.md) | Report coordinates are coordinates links; amounts are `ResourceList`; the report list shows the type label (was the raw code). |
| [`032`](../032-messaging/spec.md) | « (x, y) » in chat messages, announcements and letters becomes a coordinates link (accepted pattern and bounds); the cell detail offers « Copier » to paste a cell in the chat. |
| [`033`](../033-alliances/spec.md) | Member cities: city name + coordinates link (no longer leaves the panel); applications show `PlayerLink`; alliance lists use `AllianceLink`; leave, kick and transfer use `ConfirmButton`. |
| [`035`](../035-faction-exchange/spec.md) | Prices, lots and escrow shown with resource icons. |
| [`040`](../040-readability-typography-theme/spec.md) | New consistency guard next to the typography guard. |
| [`042`](../042-city-dashboard/spec.md) | Header coordinates and movements card coordinates are links. |
| [`044`](../044-world-map-revamp/spec.md) | External focus is the entry point for every coordinates link (`x`, `y`, `detail=cell:`); « Copier » in the cell detail; hover card coefficients with icons; « Voir sur la carte » no longer navigates to `…/world/map`. |
| [`045`](../045-movements-revamp/spec.md) | Movement list and details use `LocationLabel`; incoming details show the origin when Détection gives it; « Voir sur la carte » centres without closing the movement; wizard coordinates centre only. |
| [`048`](../048-battle-wreckage/spec.md) | Wreckage amounts with icons instead of « ▣ ◍ ✦ ». |
| [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md) | Expedition and relic report lines with links and icons; relic costs show what is missing. |
| [`052`](../052-quests-and-achievements/spec.md) | Rewards drawn by the shared `ResourceList`. |
| [`053`](../053-world-events/spec.md) | World event page and report coordinates are links; chat announcements linkified. |
| [`054`](../054-player-profiles/spec.md) | `PlayerLink` added to reinforcements, guild jobs and reports, routes, alliance applications. |
| [`056`](../056-guilds/spec.md) | Job card target cell link and goods with icons; abandon asks for confirmation (strike). |
| [`057`](../057-game-shell/spec.md) | §3 Routing: coordinates links push `x`, `y`, `detail=cell:` on the current path; radio messages keep coordinates as text; location switcher sorted numerically. |
| [`060`](../060-terraforming/spec.md) | Tier costs with icons and missing amounts; cancel asks for confirmation (80 % refund). |
| [`061`](../061-resource-routes/spec.md) | Endpoints as `RouteEndpointLabel` (owner linked, coordinates link); cargo and thresholds with icons. |
| [`064`](../064-fog-and-reconnaissance/spec.md) | One line « Interaction with 067 »: coordinates links open any cell; the map shows what the viewer knows. |
| `README.md` | Row 067. |

## Out of scope

- Server changes (attacker id on incoming attacks, player ids in world event lists): see Owner decisions.
- The operator console (links, icons, number and date formats).
- Linking « x:y », « x.y » or bare « x, y » typed in free text.
- Coordinates inside the map canvas (labels, tooltips drawn by Konva).
- Sharing a cell in the chat with one click (copy and paste only).
- A design pass on the empty states beyond one shared component.

## Owner decisions (review of 2026-12-03)

Confirmed by the owner (2026-12-03), now decisions:

- **Opening the cell detail replaces the current detail** (report, movement…), with Back to return, except for forms and « centre only » links.
- **Resource names are invariable** in amounts (« 420 champignon »); labels stay singular (« Champignon »).
- **Compact numbers become French** (« 12,4 k » instead of « 12.48k »), the HUD and every card included.
- **Two deliveries**: **part 1** = steps 1–4 (coordinates, resource icons, confirmations, player names, tooltips, copy); **part 2** = steps 5–6 (numbers, durations with days, dates, entity and alliance links, empty and loading states). Part 2 is planned in this spec and ships after part 1; it needs no new spec.
- **Durations show days from 24 h, never months** ([§3.4](#34-durations-and-dates)).
- **« Voir sur la carte » in movement details centres only** (the movement stays open), while the alliance and journal ones open the cell detail.
- **« (x, y) » is the only linked pattern** in free text, comma only, bounds 1 to `WORLD_SIZE`.
- **No server change**: the incoming attacker, the spy target owner and world event participants stay unlinked (adding `attacker.id` to `GET /troop/movement/incoming` and `player_id` to world event lists is left for later).
- **Dates in browser local time** (as `formatDate` today); only the daily reset stays in Paris time (057 clock).
- **Confirmation is an in-place two-step button**, not a modal; removing a queued item that has not started keeps one click.

No open question remains.

## Coordination

Written while other work is in progress in the same tree:

- **Queue reordering** (`apps/web/src/modules/{building,technology,troop,defense}` queues, `ui/sortable-queue-list.tsx`, `hook/queue-reorder.ts`): the `ConfirmButton` on active cancels and any `EntityLink` in queue rows land after it.
- **HUD** (`ui/shell/hud*.tsx`): the number format and the shared resource table reach `hud-resources.tsx` after the HUD changes land.
- `apps/web/src/helpers/transform.ts` and its test are modified in the working tree: moving helpers out of it waits for that change.
- Specs 064, 065 and 066 are being written: only the « Interaction with 067 » line of 064 depends on this spec.

## Implementation notes (part 1)

Part 1 (steps 1–4 and the part-1 guard rules) is on `main`. Deviations and details:

- **Form details**: `coordinatesSearch` keeps the open detail for `send:*`, `route:new`, `route:new:*` and `route:edit:*`; a plain `route:<id>` (read-only route) is replaced by the cell detail like any other panel.
- **Chat « Bloquer »**: a menu item cannot hold the two-button `ConfirmButton`; the item turns into « Confirmer le blocage ? » for the same 5 s (`CONFIRM_TIMEOUT_MS`), with the consequence line, and goes back on its own.
- **Guild jobs**: only « Rendre » (strike) confirms; cancelling an open job refunds the escrow and keeps one click. The requester is also a `PlayerLink`. `formatWater` is removed: water amounts are `ResourceAmount`s; the reward field reads « Récompense (eau pure) ».
- **Queue cancels**: building and research say « Vous récupérez 50 % du coût. »; recruitment and defense say what is really lost (built units stay, the remaining ones are refunded in full by the server, the current one's time is lost).
- **World events page « Voir sur la carte »** goes through `useShowOnMap` and opens the cell detail on the current path, so it no longer sets the map zoom and layers.
- **Report list**: links cannot sit inside the row `<button>`, so the « (x, y) → (x, y) » line is under it (the button keeps the type, « non lu » and the date).
- **Resource table labels**: modules that mapped their own names now read the shared table, so water is « Eau pure » in the terraforming labels and the cell « Aménagé » line (was « Eau »), and route and guild selects show « Plastique ».
- **Compact amounts** (`ResourceAmount format="compact"`, catalogue cards, building metadata) reuse `transformDecimals` with the exact value in `title`; part 2 turns them French. `Cost` uses the full format with « manque N ».
- **Building details**: the shelter lines are a `ResourceList` (zeros shown), energy and consumption are `ResourceAmount`s of `energy`; the warehouse capacity is one number for every resource and stays a number.
- **Map hover card**: coefficients show the resource icons without their labels to keep the card small; the group's `aria-label` names them.
- **Accessible text**: inside `ResourceAmount` and `ResourceList` the spaces before the `sr-only` name and after the `sr-only` comma are text nodes between the flex items, so copied text and accessible names read « 41 000 eau pure » and « 420 plastique, 80 eau pure ».
- **Helpers replaced by components**: `formatIncomingTarget` → `IncomingTargetLabel` (`movement/incoming/target-label.tsx`, attacker in its faction colour); `formatSpyTarget` → `SpyTargetLabel` (owner in its faction colour); `formatEndpoint` / `formatCargo` → `RouteEndpointLabel` / `RouteCargoList` / `RouteRuleLabel` (`route/labels.tsx`; `formatAmounts` stays for the radio); exchange formatters → `exchange/amounts.tsx`; `formatRelicCost` → `RelicCost` (`relic/cost.tsx`, reads the city stock); terraforming effect and cost → `terraform/amounts.tsx`; `formatExpeditionResources`, `formatWreckageAmounts` / `formatWreckageNonZero`, `movement/cargo.ts` and `ui/resource-item.tsx` removed. `movement/location-label.ts` became `.tsx` (`LocationLabel` plus the text `formatLocationLabel`).
- `Button` gained an optional `aria-label` (relic study and awaken buttons carry the cost in words).
- **Guard allowlist** of text-only coordinates also lists `movement/send/index.tsx` (the order title string), `movement/location-label.tsx`, `ui/coordinates-link.tsx` and `ui/copy-coordinates.tsx`.
- **Tests**: the coordinates link behaviour (push, Back, zoom and layers kept, form details, row click stopped) is tested with a real router in `ui/coordinates-link.test.tsx` rather than in `map/page.test.tsx`; report line tests render the nodes and compare their text.

## Implementation notes (part 2)

Part 2 (steps 5–6 and the step 7 guard rules) is on `main`. No server, API or database change. Deviations and details:

- **Numbers** (`helpers/number.ts`): `formatInteger` (« 12 480 », floored) and `formatCompact` (« 12,4 k », « 150 k », « 1,2 M », « 3 Md »: one decimal under 100 units, none above, floored, narrow non-breaking space before the unit, « − » for a loss; « Md » replaces the old « T »). `formatHourlyEarnings` (« ~12,4 k/h ») and `formatExactHourly` (« 12 480/h », for its `title`) live there too. `transformDecimals`, `formatCompactAmount`, `formatExactAmount` and `transformHourlyEarnings` are removed; every integer written with a bare `toLocaleString('fr-FR')` or `Intl.NumberFormat('fr-FR')` now goes through `formatInteger` (decimal formats with explicit options stay), and the large rounded numbers of the occupation and expedition reports gain their groups. Compact numbers shown outside `ResourceAmount` (energy readout and card, production card, resource panel, breakdown table, building production and warehouse lines) carry the exact value in `title`.
- **Durations** (`helpers/duration.ts`): `formatDuration(seconds, style)` rounds up and pads the smaller unit in every style, so a live value keeps its width: « 2 h 00 », « 1 j 00 h » (terraforming « 24 h » now reads « 1 j 00 h »). Normal spaces (the world event countdown used non-breaking ones). `formatTime`, `formatCompactDuration`, `formatDurationMmSs` and `transformApproximateTimeUntilSeconds` are removed; `formatCountdown` (map and world events), `formatClockCountdown`, `formatDelay`, `formatSiteDelay`, `formatTerraformDuration`, `formatDeliveryDuration` (« 2 h 05 », was « 2 h 05 min »), `formatRelativeExpiry` and `formatResetCountdown` (HUD « reset 15 h 56 », was « 15:56 ») are one-line calls to it.
- **Styles per place**: `precise` for every live countdown, cards included (movement rows and details, dashboard movements card and incoming alert, queue countdowns, `CountdownProgress`, regrouping), because a « 14 min » that ticks once a minute hides an arrival; `compact` for static durations and badges (costs, catalogue badge, queue row length, resource panel « plein dans », world events, guild delays, terraforming, relics, routes); `clock` for the map tokens and also for the HUD incoming-attack badge and the horde wave timer, which are tokens of the same kind with no room for « 1 min 05 s ».
- **Dates** (`ui/game-time.tsx`): `GameTime` reads a past moment as relative for a week (« il y a 6 j »), then as « le 3 déc. »; the year is added when it is not the current one (« le 3 déc. 2025 », « le 3 janv. 2027 à 08:00 »). All instances share one 30 s ticker (a module store read with `useSyncExternalStore`, one `setInterval` while any is mounted). `formatGameTime(at, now)` is the same wording for text (radio « Arrivée prévue demain à 14:32 », picker buttons, map hover card and drawer lines, send wizard note). `formatDate` moved to `modules/admin/format.ts` (operator console only). `formatSentAgo` is removed; `formatReportAge` stays only for the map canvas age badge (canvas out of scope). Kept as they are: the movement arrival clock « HH:mm:ss » (`formatArrivalClock`, seconds matter and spec does not list it), the day-precision profile and achievement dates (`formatDay`, already « 3 sept. 2026 »), the exchange price caption « du 25/11 14:02 au … ».
- **Entity links** (`ui/entity-link.tsx`): `RequirementLink` now covers buildings, technologies, troops and defenses and links straight to `detail=<kind>:<code>` (no `?code=` redirect), stopping the click so a clickable row does not open; `EntityLink` uses it with the given city or the current location's, and stays text without a city. A catalogue panel shows an empty detail for an entry the viewer does not have, so names are linked only where the entry is surely in the viewer's catalogue: own troops in every report (and an ally's stationed troops, same faction), defenses destroyed except from the attacker's side, spied buildings and technologies except guild exclusives, the four dashboard queue cards, guild job parameters. Kept as text: spied troops and defenses, the incoming attack composition (the attacker's units, often of another faction), occupation sabotage losses. Objective titles and hints are authored text without entity codes (the Guide's « Y aller » already opens the panel); queue rows sit in the entry's own panel and stay as they are. The `thumb` option exists; report troop rows keep their own 32 px pictures.
- **Alliance links** (`modules/alliance/link.tsx`): used in the « Rejoindre une alliance » search, invitations and own applications, and in place of the hand-built links of the rankings and the profile (the profile now reads « [TAG] Name », was « Name [TAG] »).
- **Loading and empty states** (`ui/state.tsx`): `Loading` (`role="status"`, `aria-busy`, meta size) and `EmptyState` (sentence plus optional link, from `DashboardEmpty`, which is removed; the dashboard cards use `EmptyState`). Migrated: reports (they had neither: now « Chargement… » and « Aucun rapport. », « Aucun rapport non lu. », « Aucun rapport lu. »), letters, exchange orders and trades, guild page and board, journal, rankings, alliance page, public view, applications and search. The movement tabs keep their larger empty blocks with a button-styled call to action (045); detail-panel placeholders (« Chargement du bâtiment… »), the map and one-off dialogs keep their own wording.
- **Guard**: besides the spec's `transformDecimals` rule, `ui/consistency-guard.test.ts` fails on the other removed number helpers (rule 6), on bare integer formatting outside `helpers/number.ts` (rule 7: `toLocaleString('fr-FR')`, `toLocaleString()`, `Intl.NumberFormat('fr-FR')`), on the removed duration helpers (rule 8) and on `formatDate` in player screens (rule 9).
- **Tests**: `helpers/number.test.ts`, `helpers/duration.test.ts` (days from 24 h, the three styles), `ui/game-time.test.tsx` (relative and clock wording around midnight, `title`, `dateTime`, one shared timer), `ui/entity-link.test.tsx`, `modules/alliance/link.test.tsx`, `ui/state.test.tsx`, `modules/admin/format.test.ts`; the tests that read the old formats now read the new ones.

## Halte, redirection et interception (slice 068)

« Halte » uses `ConfirmButton` with its consequence lines; current positions, meeting cells and post cells use the coordinate link. See [`068`](../068-halt-and-interception/spec.md).

## Liens d'objectifs et notification de recrutement (slice 078)

§3.7 places using `EntityLink`: the objective target line (« À atteindre ») on the Guide card, and the targets after the step title in the dashboard « Objectifs » strip. See [`078`](../078-objective-links-and-recruit-notice/spec.md).

## Readable reports (slice 075)

Reports share one troop list (`ReportTroopList`: thumb, `EntityLink` for the reader's own units, plain name for foreign ones, « × N ») and one detail layout (`ReportView`). No guard changed. See [`075`](../075-reports-readability/spec.md).
