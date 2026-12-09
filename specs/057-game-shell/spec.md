# Slice 057 — Game shell: the world map with panels, HUD and dock

**Status**: Implemented on `main` (slice 057): the world map is the layout of every player screen with a main panel (640 / 960 px, remembered per screen) and a detail panel (420 px, `detail=<kind>:<id>`), the HUD, the icon dock with badges, radio messages instead of every toast, movement tokens along their path, completion bursts on the dock, salvaged-metal CSS frames and the Saira Stencil One face for titles. No server, API or database change. See [Implementation notes](#implementation-notes).

**Index**: Game shell: world map with panels, HUD and dock

## Summary

Today the web app reads as a website: a text menu on the left, a location column on the right, and pages that replace each other. This slice turns it into a game screen:

- The **world map** ([`044`](../044-world-map-revamp/spec.md)) is **always on screen**, full size. It is the game world.
- Everything else opens as **framed panels over the map**: a **main panel** and, next to it, a **detail panel**. Closing them brings the player back to the world, never to a blank page.
- A **HUD bar** across the top shows resources with live rates and full-store alerts, the location switcher, world events, the guild boost and the game clock.
- A **left icon dock** with badges replaces the text menu.
- Alerts arrive as **radio messages** instead of web toasts.
- Movements travel on the map as **tokens along their real path** ([`055`](../055-world-generation/spec.md)), and finished work triggers **completion effects**.
- Frames use a **salvaged metal** look with **terminal** touches on alerts and the radio.

No game rule changes: every screen keeps its content and behaviour; only where and how it is shown changes.

**Depends on**: [`040`](../040-readability-typography-theme/spec.md), [`041`](../041-app-shell-navigation/spec.md), [`042`](../042-city-dashboard/spec.md), [`043`](../043-catalogue-card-grids/spec.md), [`044`](../044-world-map-revamp/spec.md), [`045`](../045-movements-revamp/spec.md), [`047`](../047-original-artwork/spec.md), [`053`](../053-world-events/spec.md), [`055`](../055-world-generation/spec.md), [`056`](../056-guilds/spec.md).

## Decisions (locked)

Outcome of an interview with the player (2026-11-28), after a mockup of the layout.

| Topic | Decision |
| --- | --- |
| World | **Map only**: the world map is always behind the panels. The city is a panel (the 042 dashboard), not a scene. |
| Panels | **Main panel + side detail panel** (e.g. building list and the selected building). |
| Dock | **Left, vertical**, icons with badges, labels on hover. |
| Style | **Salvaged metal + terminal**: rusted metal and worn plastic frames, corner brackets, stencilled titles; scanlines and flicker only on alerts and the radio. |
| HUD | Resources with **hourly rates** and **full-store alert**; **location switcher**; **world event** and **guild boost** badges; **game clock**. |
| Sound | **None** for now. |
| Alerts | **Radio style, no character**: toasts become radio messages, without a named advisor or portrait. |
| Motion | **Moving troop tokens** along their path; **completion effects**. (No floating gains, no animated battle replay in this slice.) |
| Landing | **Map + city panel**: after login, the map centred on the current city with the city dashboard open in the main panel. |
| Chat | **Bottom bar, collapsible**, restyled; radio messages stack just above it. |
| URLs | **Each panel has a URL**; Back closes the last panel or detail; the map position stays in the URL. |
| Admin | **Stays as full pages** in the current style, reached from an admin-only dock icon. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning |
| --- | --- |
| **World** | The full-screen world map behind every panel. |
| **Main panel** | The framed panel showing a screen (Bâtiments, Bourse, Rapports…). One at a time. |
| **Detail panel** | The framed panel next to the main panel showing one selected item (a building, a report, a cell, a movement). |
| **HUD** | The bar across the top of the screen. |
| **Dock** | The vertical icon bar on the left. |
| **Radio message** | An alert or confirmation shown as an intercepted radio transmission. Replaces toasts. |

## 1. Screen layout (1920 × 1080 target, [`040`](../040-readability-typography-theme/spec.md))

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ HUD  [Ville-Mère ▾]  plastique 48 210 +640/h  champignon …  plasma …  eau …  énergie │  56 px
│      … [⚠ Tempête 3 h 12] [⚒ Élan 150 %]                          12:04 · reset 15:56 │
├────┬─────────────────────────────────────────────────────────────────────────────────┤
│ D  │┌──────────────────────────┐ ┌──────────────┐                     [toolbar] │
│ O  ││ Main panel               │ │ Detail panel │   WORLD (map, 044)            │
│ C  ││ 640 px (wide: 960 px)    │ │ 420 px       │   tokens moving along paths   │
│ K  ││                          │ │              │                               │
│    │└──────────────────────────┘ └──────────────┘                               │
│ 64 │                               radio messages ▲                   [minimap] │
│ px ├─────────────────────────────────────────────────────────────────────────────────┤
│    │ CHAT (collapsed to one line by default)                                       ▲ │
└────┴─────────────────────────────────────────────────────────────────────────────────┘
```

- **World**: the 044 map canvas fills everything under the HUD and right of the dock. Its toolbar (zoom, « Aller à », layers) becomes a slim floating strip at the **top-right** of the world; the legend and minimap float at the **bottom-right**, so they stay put when panels open.
- **Main panel**: opens **right next to the dock** (player decision after the first test, 2026-11-28: what the dock opens appears beside it), full height between HUD and chat bar. Default width 640 px; a « Élargir » toggle switches to 960 px (catalogues, Bourse, reports). The choice is remembered per screen.
- **Detail panel**: opens to the **right of the main panel** (or beside the dock when no main panel is open), 420 px, same height. It closes on its own « × », on Back, or when the main panel changes screen.
- When both panels are open, the visible world is at least 1920 − 64 − 960 − 420 ≈ 470 px wide; the map recentres so the current selection stays visible.
- The right-hand « Emplacements » column of 041 and the left text menu are removed (their content moves to the HUD switcher and the dock).
- Below 1440 px wide, the detail panel overlays the main panel instead of sitting next to it.

## 2. Panels

### Behaviour

- One main panel at a time. Opening another dock entry replaces it; the previous one is in browser history.
- A panel has a frame ([§6](#6-visual-style)), a stencilled title, optional tabs (e.g. Rapports / Courrier), « Élargir » and « × ». Its body scrolls; the frame does not.
- Panels open with a short slide from the right (150 ms) and close the same way; `prefers-reduced-motion` turns it into a fade.
- `Escape` closes the detail panel first, then the main panel.
- Clicking the world does not close panels; map clicks (cell, marker, movement) open or replace the **detail panel**.

### Screens and where they open

| Dock entry | Main panel | Detail panel |
| --- | --- | --- |
| Ville (city or outpost) | City dashboard (042) / outpost dashboard | — |
| Bâtiments | Building catalogue (043) | Selected building |
| Technologies | Technology catalogue | Selected technology |
| Troupes | Troop catalogue | Selected troop |
| Défense | Defense catalogue | Selected defense |
| Déplacements | Movement list (045) and « Envoyer » wizard | Selected movement |
| Objectifs | Objectives (052) | — |
| Événements | World events (053) | Selected event |
| Rapports / Courrier | Reports and mail (012, 032) as tabs | Opened report or mail |
| Journal | Journal (049–051) | Opened fragment or chain |
| Alliance | Alliance (033) | Member profile |
| Guildes | Guilds and board (056) | Job details |
| Classements | Rankings (034) | Player profile (054) |
| Profil | Own profile (054) | — |
| Bourse | Bourse (035, 046) | — |
| Map cell / marker / movement click | — (main panel unchanged) | Cell drawer, send wizard, movement details (today's 044 drawer) |

The 044 map drawer becomes the detail panel: same content, new frame. The send wizard (045) opens in the detail panel when started from the map, in the main panel when started from « Déplacements ».

## 3. Routing

- The world is the layout route; panels are child routes rendered over it. The map's `x`, `y`, `zoom`, `layers` stay search params (044).
- Main panel path = the current screen paths, kept as they are where possible (`/city/$cityId/base/building`, `/exchange`, `/inbox/report`…), so existing links and the alliance « voir sur la carte » keep working.
- Detail = a search param `detail=<kind>:<id>` (e.g. `detail=building:solar_panel`, `detail=report:<id>`, `detail=cell:120:88`, `detail=movement:<id>`), so it combines with any main panel and survives reload.
- Back pops the last change (detail first, then panel). A route with no panel shows the bare world.
- Login lands on `/city/$cityId` (city dashboard in the main panel) with the map centred on that city.
- Admin routes (`/admin/*`) keep their full-page layout and do not render the world.

## 4. HUD

Left to right, one 56 px bar (two lines allowed at the right end):

| Element | Content |
| --- | --- |
| Location switcher | Current city or outpost name and coordinates; dropdown of all cities and outposts with their coordinates; choosing one switches location and recentres the map. Replaces 041's « Emplacements » column. |
| Resources | Plastique, champignon, plasma, eau, énergie: icon, current amount (ticks every second from the production rate) with the compact warehouse capacity and a thin fill gauge for stored resources, hourly rate below in green (red if negative). A store at 100 % turns the counter red and blinks slowly; hovering shows capacity, rate and time to full (or « Plein »). The 041 expandable production breakdown opens from a click on any counter. |
| World event | Active world events affecting the player (053) as small badges with icon and remaining time (« Tempête · 3 h 12 », « Nuit des cendres · vague 3/6 »); click opens the Événements panel. Hidden when none. |
| Guild boost | Guild emblem and boost percentage with time to next fade (056); click opens Guildes. Hidden without a guild. |
| Incoming attacks | The 041 incoming-attack indicator (red, with countdown), moved into the HUD. |
| Clock | Server time and countdown to the daily reset (04:00 Paris). |
| Player menu | ([`066`](../066-first-steps/spec.md)) After the clock: the player's name (a profile glyph below 1440 px) opening a menu with Profil, Revoir le tutoriel, Console opérateur (admins only) and Se déconnecter. |

No sound toggle (no sound in this slice).

## 5. Dock

- 64 px column on the left, below the HUD, full height. Icons 28 px in 48 px framed buttons, grouped with thin separators: **colony** (Ville, Bâtiments, Technologies, Troupes, Défense, Déplacements), **empire** (Objectifs, Événements, Rapports, Journal, Alliance, Guildes, Classements, Profil, Bourse), then **Admin** (admins only) and **Se déconnecter** at the bottom. Since [`066`](../066-first-steps/spec.md): three named groups « Ville », « Suivi », « Monde », entries revealed progressively with a « Nouveau » plate, and Profil, Console opérateur and Se déconnecter moved to the HUD player menu.
- Outpost locations show only the entries an outpost has (Ville, Troupes, Déplacements), as 041 does today.
- Hover shows the label (French) in a framed tooltip; keyboard focus shows it too.
- **Badges** (small red counters): Bâtiments, Technologies, Troupes, Défense = finished items not yet seen; Déplacements = movements in progress, red when an attack is incoming; Objectifs = claimable rewards (052); Rapports = unread reports and mail; Guildes = jobs needing action; Événements = an active event. Counts come from the queries and WebSocket events that already feed the 041 menu.
- The active entry is lit (brighter frame and icon).
- Icons: the existing icon set where it fits; missing ones are drawn with the 047 pipeline in the same style.

## 6. Visual style

- **Frames**: dark worn-metal panels with a thin rust edge, riveted **corner brackets**, and a darker title plate with **stencilled** uppercase titles (letter-spaced). Frame art is a small set of 9-slice images (corners, edges, fill) generated with the 047 pipeline, so panels of any size use them.
- **Palette**: the 040 palette stays (ink, muted, edge, label, amber accents, danger red); frames add rust and steel tones. Text contrast keeps 040's rules (body ≥ 4.5:1).
- **Type**: 040 tokens unchanged; titles use a stencil display face for panel titles and the HUD location name only.
- **Terminal touches**: scanlines and a brief flicker only on radio messages, the incoming-attack indicator and full-store alerts. No CRT effect on panel bodies.
- **World under panels**: the map stays fully visible next to panels; panels are opaque (no blur).

## 7. Radio messages

- All toasts (react-toastify today) become radio messages: a framed strip at the bottom of the world, just right of the open panels, above the chat bar, with a small radio icon, a channel label and the text, in the terminal style (scanlines, a short flicker on arrival).
- Channels by kind: **ALERTE** (incoming attack, horde, city captured, error), **RAPPORT** (battle or spy report arrived), **CHANTIER** (building, research, recruitment, defense finished or dropped), **MONDE** (world event, story event), **GUILDE** (job taken, delivered, failed), **INFO** (confirmations).
- Up to 3 stacked; older ones slide out. Errors and ALERTE stay until dismissed or clicked; the others fade after 6 s. Clicking a message opens the related panel or detail (report, movement, event).
- No named advisor and no portrait.

## 8. Motion and feedback

### Moving troop tokens

- On the world, each visible movement is a **token** (a small faction-coloured disc with an icon for the action: attack, reinforcement, transport, expedition, return…) travelling **along its stored path** (055) at its real speed, interpolated every animation frame from `started_at` / `arrival_at`.
- The path ahead is drawn as a thin dashed line; the path behind is not drawn.
- Incoming attacks seen with Détection keep their red style and pulsing target ring (044).
- Hovering a token shows its tooltip (origin, destination, ETA); clicking opens it in the detail panel.
- The token layer replaces the 044 straight arrows. It stays inside the Konva layer budget (four layers): tokens draw in the movements layer.

### Completion effects

- When a building, research, recruitment or defense build finishes (existing WebSocket events), the matching dock icon plays a short burst and glow (the 040 `FxLayer` burst), and if its panel is open, the finished row glows once.
- An expedition resolved, a relic gained or a job delivered gets the same burst on its dock icon.
- `prefers-reduced-motion` disables the bursts and token interpolation (tokens jump once per second).

## 9. Chat

- The 032 chat bar stays along the bottom, restyled with the frames, **collapsed to one line** by default (last message preview and unread count); it expands upward to 320 px.
- Radio messages stack above it and never cover the expanded chat input.

## 10. Testing

| Area | Tests |
| --- | --- |
| Routing | Each dock entry opens its main panel URL; `detail=` opens the detail panel and survives reload; Back closes detail then panel; bare world route; login lands on the city panel centred on the city; admin routes render without the world. |
| Panels | One main panel at a time; detail closes on main panel change; « Élargir » remembered per screen; Escape order; narrow screens overlay the detail. |
| HUD | Counters tick from rates; full store turns red; location switch recentres the map; world event and boost badges appear and hide; clock and reset countdown. |
| Dock | Entries per location kind; badges from their sources; active state; admin-only icon; labels on hover and focus. |
| Radio | Every former toast call goes through the radio; channels; persistence rules; click opens the related item; stack of 3. |
| Tokens | Position interpolated along a path at a given time; dashed path ahead only; click opens the movement detail; reduced motion. |
| Effects | Burst on the right dock icon for each completion event; reduced motion. |
| Visual | Playwright screenshots at 1920 × 1080 of: landing, building catalogue with a selected building, Bourse wide, a report open in detail, map with moving tokens and a radio alert. Contrast tests of 040 still pass. |

## Out of scope

- Sound and music.
- An illustrated city scene (the city stays a panel).
- A named advisor with portraits.
- Floating gain numbers and animated battle replays.
- Mobile layout (below 1280 px).
- Admin pages restyle.

## Implementation notes

- **Layout** (`ui/shell/world-layout.tsx`, rendered by `App` for every authenticated non-admin route; its own chunk since [`072`](../072-performance-and-quality/spec.md) §5, loaded with the session): HUD on top, dock on the left, then the world area `main#workspace` (the World under a left-aligned panel rail, next to the dock) above the chat bar. The rail holds the main panel then the detail slot; below 1440 px the slot is absolutely positioned over the main panel. The shell context (`ui/shell/detail-panel.tsx`) exposes the detail slot, a detail registration counter and `occludedLeft` (pixels of the world covered by panels on the dock side). Radio messages sit just right of the open panels. Admin routes keep their `AdminShell` page; login and admin get their own radio stack at the bottom-left of the page.
- **Main panel** (`ui/shell/panel.tsx`): `screenOf(pathname)` (`ui/shell/screens.ts`) maps today's routes to a screen (title, lit dock entry, key for « Élargir »); a route that is no screen (`…/world/map`, `/`) shows the bare world. The panel is a `Frame` section with the stencilled title, « Élargir » / « Réduire » (`localStorage` `eoneom.panel.wide`, per screen key) and « × » (back to the bare world of the current location, map position kept). It slides in (150 ms, `panel-enter`) and fades under reduced motion; it closes without an exit animation (see Follow-ups). Rapports / Courrier keep their tabs with unread counts at the top of the panel body (`InboxTabs`) rather than in the title plate.
- **Detail panel**: `DetailPanel` portals a framed aside into the slot (inline outside the shell, so pages and the map stay testable alone). `detail` is validated on the root route (`ui/shell/search.ts`, kinds `building`, `technology`, `troop`, `defense`, `report`, `mail`, `movement`, `incoming`, `cell`, `send`, `targets`, `player`) and not retained, so a new screen closes it. `useDetail` opens with a new history entry when none is open and replaces it otherwise, so Back closes the detail then the panel; « × » and Escape close with a new history entry (Back then reopens what was closed). Owners: catalogues, reports and letters through `LayoutPage detail={{ title, open }}`; the world for the map kinds (044 drawer contents, the send wizard keyed by its destination); the shell for `player` (`ui/shell/player-detail.tsx`, `PlayerLink` opens it). Older links redirect: `?code=` on the catalogues, `?report_id=` on Rapports, `…/world/movement/$movementId`; `mail_id` is still read.
- **Escape**: one document listener closes the detail, then the main panel; it skips prevented events, menus, dialogs, the resource panel, the location list and the send wizard (it has « Annuler »). The map's own Escape (menu, selection) prevents the event when it handles it.
- **Routing**: the root route validates `x`, `y`, `zoom`, `layers`, `detail` and retains the first four (`retainSearchParams`); the map routes render nothing. `x` / `y` are also the send wizard's destination (045): the wizard route reads them only next to `step` or `action`, and writes `step` with a destination. Login navigates to `/` (map position cleared), whose `SharedRoot` lands on `/city/<last city or first>/base`.
- **World** (`modules/map/world.tsx`): its own chunk with Konva since [`072`](../072-performance-and-quality/spec.md) §5 (« Chargement de la carte… » while it loads, the HUD, dock and panels do not wait). The 044 `MapPage` with the current location as origin, mounted once (no remount on location switch: the last home is kept while the next loads). The toolbar is a floating framed strip at the top-right, capped to the visible width, with the layers behind « Calques » (« Mes emplacements » moved to the HUD switcher); legend and minimap stack at the bottom-right. Jumps (« Aller à », « Recentrer », landing, a URL focus, a location switch) centre the target in the part the panels leave visible (`centerForVisibleArea`), and a cell opened in the detail panel that ends up under the panels recentres the map.
- **Tokens** (`modules/map/token.ts`, `layers/movements.tsx`): position = share of the path length at `(now − departure_at) / (arrive_at − departure_at)` along the stored turn points (straight segment for older rows); only the path ahead is drawn (thin dashed line, thicker red for incoming attacks, pulsing end dot). Disc = the viewer's faction colour (red for incoming), ring = the action colour, a vector glyph per action (blades, plus, crate, eye, diamond, chevron, bars). The movements layer redraws on `requestAnimationFrame` (one shape, still four Konva layers) or once per second under reduced motion. Hit tests use the token then each segment ahead.
- **HUD** (`ui/shell/hud.tsx`, `hud-resources.tsx`, `location-switcher.tsx`, `clock.ts`): stocks tick every second from `earnings_per_second` since the query's `dataUpdatedAt` (the city / outpost GET returns the stock as of the request), capped by the warehouse; a store with a capacity shows it in compact form next to the amount (« 1.24k / 5k », the « / 5k » smaller in `text-label`, `formatCompactAmount`) and a 2 px fill gauge along the bottom of the counter (amber, red from `WAREHOUSE_WARN_RATIO` and when full, `aria-hidden`); a full store gets `text-danger`, a red frame, scanlines and a slow blink, the title gives capacity, rate and time to full or « Plein ». Any counter toggles the 041 resource panel. The switcher keeps the screen when the other location has it (`switchLocationPath`) and sets `x` / `y` to the new location. Event badges: active events, top two by `bannerPriority`; guild badge with the boost and the time to the 04:00 fade; incoming attacks with the earliest arrival and a flicker; clock in Paris time and the countdown to 04:00 (daylight saving handled). No sound toggle.
- **Dock** (`ui/shell/dock.tsx`, `dock-icons.tsx`): 48 px framed links (40 px under 860 px of height) with inline SVG pictograms, `role="tooltip"` labels on hover and focus, badges with screen reader words. Badges: catalogues = finished not seen (`ui/shell/completion.ts`, incremented by the WebSocket listeners, reset when the panel opens); Déplacements = movements of the location (red with an incoming attack); Objectifs = claimable; Rapports = unread reports + letters; Journal = unread fragments; Guildes = taken jobs to deliver; Événements = dot while an event is active.
- **Radio** (`ui/radio/store.ts`, `stack.tsx`): a module store with `useSyncExternalStore`; channels ALERTE, RAPPORT, CHANTIER, MONDE, GUILDE, INFO; ALERTE and errors stay until dismissed or clicked, the others fade after 6 s; three at most (the oldest fading one leaves first, the newest always stays); the same id replaces in place. Every `react-toastify` call site moved (dependency removed); the toast content components are deleted. Errors (`radioError`) are ALERTE; dropped queue items are CHANTIER errors; a lost defense battle report is an ALERTE, other battle reports RAPPORT; a waiting expedition is ALERTE; fragments, world events and relic world lines are MONDE. CHANTIER « terminé » messages read the finished item from the cached location activity (the WebSocket payloads carry only the city); recruitment and fortification are announced at the end of their batch only.
- **Completion**: building, research, recruitment and defense events burst on their dock icon through the FxLayer (throttled to one per 3 s per icon) with a glow, and the finished card glows once when its panel is open; an expedition resolved bursts on Déplacements, a relic gained on Journal, a delivered job on Guildes. Nothing under `prefers-reduced-motion`.
- **Frames and type**: `.frame` (worn plate, rust edge, steel corner brackets and rivets drawn with gradients), `.frame--compact` (short brackets, no rivets) and `.frame-title` (darker `plate` tone, stencilled uppercase) in `index.css`; new tokens `--color-plate`, `--color-steel` (contrast cases added) and `--font-stencil`. Saira Stencil One (SIL OFL, latin and latin-ext woff2 committed under `src/font/saira-stencil-one` with `OFL.txt`) for panel titles and the HUD location name only (assumption 7). Terminal touches (`terminal-lines` overlay, `radio-in`, `terminal-flicker`, `full-blink`) only on radio messages, the incoming-attack indicator and full stores; the class is not called `scanlines` so the 040 guard keeps forbidding textures behind panel text.
- **Chat**: collapsed to one line with the last message heard on any channel and the unread count; 320 px open.
- **Removed**: `ui/header/{index,title,incoming}`, `ui/header/resources/{index,item}` (formatting helpers moved to `resources/format.ts`), `ui/nav`, `ui/world-event-banner`, `modules/map/drawer/index.tsx`, the battle / expedition / objective toast components, `useInvalidateLocationActivity`, `CityItem`, `OutpostItem`.
- **Visual check**: run against a scratch copy of the database (server on 3100, Vite on 3101) with a throwaway player; screenshots below.

## Follow-ups

- **Frame art and dock icons**: the 047 pipeline needs `NANOBANANA_API_KEY` or `GEMINI_API_KEY`; generate the 9-slice frame images (`public/frames/*`) and the dock icon set when a key is available, then swap `.frame` to `border-image`.
- **Detail panels of Événements, Journal, Guildes**: the selected event, the opened fragment or chain and job details still render inside their main panel; move them to `detail=event:`, `fragment:`, `job:`.
- **Panel exit animation**: panels slide in but close at once.
- **Activity lines**: the queue progress lines of the 041 left column are gone; the dashboard cards and the dock badges cover them, a hover card on the dock entries could bring the countdowns back.
- **Upcoming events**: the HUD shows active events only; announced ones reach the player as a MONDE radio message and on Événements.
- **Server clock**: the HUD uses the client clock in Paris time; no server offset is exposed.
- **Short screens**: under about 700 px of height the dock may still overflow (mobile and small screens are out of scope). Resolved for 720 px by [`066`](../066-first-steps/spec.md): the dock lost three buttons and a new player starts with three entries.

## Journal discovery ([`059`](../059-journal-discovery/spec.md))

The « Journal » dock entry is hidden until the Journal is visible (first fragment or first « Chroniques du monde » entry). When it appears during the session, its icon plays the completion burst once drawn and a MONDE radio message « Un carnet s'ouvre. Vos éclaireurs y ont glissé ce qu'ils ont trouvé. » with « Lire » opens the opening page (`modules/journal/appearance.ts`); later fragments keep the « Nouveau fragment » message.

## Resource routes ([`061`](../061-resource-routes/spec.md))

New detail kind `route` (`route:<id>`, `route:new`, `route:new:<kind>:<id>`, `route:edit:<id>`), drawn by the movements panel in the detail panel. Radio: ALERTE « Convoi perdu sur la route … » (« Voir le rapport » when a battle report exists, otherwise the route), INFO for the other pauses by the game, and INFO « Livraison de [TAG] Joueur : … » to the ally on a delivery (`modules/route/ws-listener.ts`). « Créer une route » sits in the movements card of the city dashboard and of a permanent outpost's dashboard.

## Terraforming ([`060`](../060-terraforming/spec.md))

The Station de terraformation's detail panel lists the four tracks with their three tiers and the running project (`modules/terraform/city-panel.tsx`); the city dashboard gets a « Terraformation » card once the city has a station or a project, the outpost dashboard an « Aménagements » card (convoy form, running order). Radio: CHANTIER « Terraformation terminée : … » and ALERTE when a capture cancels a run (`modules/terraform/ws-listener.ts`); terraform convoys show as « Aménagement » with their own token glyph.

## Feedback pass (2026-11-29)

- **Layering**: the HUD is `z-50`, above the dock (`z-40`) and the panel rail (`z-20`), so the location list (`#hud-locations`) and the resource panel drop over the dock instead of under it. Dock labels still overflow onto the panels (they live in the dock's own layer, below the HUD bar only). Radio stack, detail slot and FxLayer unchanged.
- **Detail panel pictures**: the building, technology, troop and defense details, a site in the cell detail and a relic report show their picture across the panel (`ui/entity-hero.tsx`: full width, 288 px high, 224 px under 860 px of height, `sizes="400px"` so the 512 px file of 047 is used) above the name and effect. Lists, queues, cards and the Journal relic copies keep `EntityThumb`.
- **Lore text**: building, technology, troop and defense descriptions are flavour text in the detail panel (`ui/lore-text.tsx`): `text-meta`, italic, `text-label`, a rust rule on the left; an empty one is not drawn. Same place as before (after the action block).
- **« Nouvelle version disponible »**: a small HUD notice before the clock with « Recharger » and « × » when a newer build is deployed ([`062`](../062-alpha-hardening/spec.md) « Deploys »). Not a radio message: radio messages can be pushed out of the stack of three, the notice must stay.
- Tests: `ui/shell/hud.test.tsx` (HUD layer, version notice), `ui/entity-hero.test.tsx`.

## First steps ([`066`](../066-first-steps/spec.md))

- **Dock** (`ui/shell/dock.tsx`): groups « Ville » (Ville, Bâtiments, Technologies, Troupes, Défense, Déplacements), « Suivi » (Objectifs, Événements, Rapports, Journal) and « Monde » (Alliance, Guildes, Classements, Bourse), each a list named after the group, with a separator between drawn groups; an empty group is not drawn. An entry shows once revealed (`GET /player/onboarding`); while loading only Ville, Bâtiments and Objectifs, on an error every entry. A revealed entry not opened yet carries the « Nouveau » plate (`.dock-new`), « · Nouveau » in its tooltip and « nouveau » in its accessible name, before the badge part. Outposts keep Avant-poste, Troupes, Déplacements.
- **Reveal during a session**: the completion burst on the icon (nothing under reduced motion) and an INFO radio « Nouvel accès dans le dock : <label>. » with « Ouvrir »; the Journal keeps its 059 MONDE message instead. Quiet on the first answer of a session.
- **HUD**: `PlayerMenu` after `HudClock`; the bug-report button and the version notice stay before the clock.
- **Tutorial**: a portal overlay above the shell; the shell root is `inert` while it is open. Escape inside the tutorial is a skip and never reaches the panels' Escape listener (a capture listener stops it).
- **Screens**: `profile` left `DockEntryKey`; the own profile keeps the title « Profil » with `entry: null`.

## Evidence index

| Area | Paths |
| --- | --- |
| Shell | `apps/web/src/App.tsx`, `apps/web/src/ui/shell/{world-layout,panel,detail-panel,detail,search,screens,player-detail}.ts(x)`, `apps/web/src/ui/layout/page.tsx`, `apps/web/src/modules/shared/root.tsx`, `apps/web/src/routes/_shared/index.tsx` |
| HUD | `apps/web/src/ui/shell/{hud,hud-resources,location-switcher,clock}.ts(x)`, `apps/web/src/ui/header/resources/{panel,format}.ts(x)`, `apps/web/src/modules/guild/emblem.tsx` |
| Dock | `apps/web/src/ui/shell/{dock,dock-icons,completion}.ts(x)` |
| Radio | `apps/web/src/ui/radio/{store,stack}.ts(x)`, `apps/web/src/modules/location/worksite.ts`, every former toast caller (`modules/*/hooks.ts`, `modules/*/ws-listener.ts`, `helpers/query-client.ts`, `modules/auth/*-form.tsx`, `modules/admin/*`, `modules/outpost/root.tsx`) |
| Tokens | `apps/web/src/modules/map/token.ts`, `modules/map/layers/movements.tsx`, `modules/map/{movements,geometry,viewport}.ts` |
| World | `apps/web/src/modules/map/{world,page,toolbar,legend,minimap}.tsx`, `modules/map/drawer/movement.tsx` |
| Routing | `apps/web/src/routes/__root.tsx`, `routes/city/$cityId/base/{building,technology,troop,defense}.tsx`, `routes/outpost/$outpostId/troop.tsx`, `routes/{city/$cityId,outpost/$outpostId}/world/{map,movement/$movementId}.tsx`, `routes/inbox/{report,mail}.tsx`, `modules/movement/{page,send/route}.tsx`, `modules/communication/mail/page.tsx`, `modules/player/{link,profile/page}.tsx` |
| Frames and type | `apps/web/src/ui/frame.tsx`, `apps/web/src/index.css`, `apps/web/src/font/saira-stencil-one/*` |
| Chat | `apps/web/src/modules/communication/chat/panel.tsx` |
| Tests | `apps/web/src/App.test.tsx`, `ui/shell/{detail,screens,clock,completion,location-switcher,use-detail}.test.ts(x)`, `ui/shell/{hud,dock}.test.tsx`, `ui/radio/{store,stack}.test.ts(x)`, `modules/map/token.test.ts`, `modules/location/worksite.test.ts`, updated `modules/map/{page,layers,movements,overlays}.test.ts(x)`, `modules/movement/page.test.tsx`, `modules/communication/chat/panel.test.tsx`, `modules/world-event/{page,translations}.test.ts(x)`, `ui/catalogue/url.test.tsx`, `ui/layout/page.test.tsx`, `ui/palette-contrast.test.ts` |
| Screenshots | 1920 × 1080 (scratch database, throwaway player): landing, building catalogue with a selected building, Bourse wide, a report in the detail panel, map with moving tokens and radio messages; plus a cell detail on the bare world, the detail overlay at 1366 × 768, the location switcher and a dock label |
| Specs | `specs/{032,041,042,043,044,045,047,053,054,056}-*/spec.md` (« Game shell » sections), `specs/README.md`, `CONTEXT.md` |

## Assumptions (confirm on review)

1. Main panel **640 px**, wide mode **960 px**; detail panel **420 px**; detail overlays the main panel below **1440 px**.
2. Detail selection lives in a **`detail=<kind>:<id>`** search param; main panel paths keep today's routes.
3. The 044 toolbar becomes a **floating strip** at the top-right of the world; legend and minimap sit bottom-right (panels open on the left, next to the dock).
4. **Badges** for catalogues count finished items not yet seen in that panel (reset when the panel is opened).
5. Radio messages fade after **6 s**, except errors and ALERTE, which stay until dismissed; at most **3** shown.
6. **Frame art** is generated with the 047 pipeline as 9-slice images; a CSS fallback (borders and brackets) ships first if the art is not ready.
7. A **stencil display face** is used for panel titles and the HUD location name only; body text stays on the 040 fonts.
8. No game rule, API or database change; the WebSocket and query sources of the 041 menu feed the dock badges.

## UI consistency (slice 067)

§3 Routing: coordinates links push `x`, `y` and `detail=cell:x:y` on the current path (Back returns to the previous detail); radio messages keep coordinates as text; the location switcher uses « (x, y) » and sorts numerically.

Part 2: HUD counters use the French compact numbers (« 12,4 k / 50 k », « +3,6 k/h »); the reset countdown reads « reset 15 h 56 »; the incoming-attack badge keeps its « 12:04 » clock.

## Fog and reconnaissance (slice 064)

The HUD location switcher lists the player's reconnaissances (« Éclaireurs (12, 40) »), each opening the « Avancer vers… » mode of the world; new radio lines (first contact, sites found, end of a reconnaissance, the one-time « Le brouillard est tombé »). See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

New ALERTE radio line « Passage hostile sur votre territoire : [TAG] Joueur — Attaque, 14:02 » (grouped passages replace it in place with « — N passages »), with « Lire » to the report and a second action « Voir sur la carte » that turns disabled once the movement has left the land. Radio messages can carry such a second action (`extra`). See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

Radio lines for halts, expiries, losses and interceptions waiting or missed (with « Lire »), and the stationing ALERTE with « Voir sur la carte ». See [`068`](../068-halt-and-interception/spec.md).

## Liens d'objectifs et notification de recrutement (slice 078)

**Completion** and **Radio**: recruitment and fortification feedback come from their finish events (`troop:recruitment-finished`, `defense:build-finished`), once per batch: one CHANTIER message with the count and the city (« Recrutement terminé : 40 explorateurs à <ville> »), one burst, and the « Troupes » / « Défense » badges count finished batches. The per-unit progress events only refresh. `BATCH_END_MARGIN_MS` and the cache-based guess are removed. See [`078`](../078-objective-links-and-recruit-notice/spec.md).

## Readable reports (slice 075)

Dock « Rapports et courrier » opens `/inbox/mail` when no report is unread and at least one letter is; otherwise `/inbox/report`, which lists unread reports first. See [`075`](../075-reports-readability/spec.md).

## Entretien des troupes (slice 077)

The HUD mushroom rate is net of the city's Upkeep share once charged, with the breakdown in the tooltip; a full store goes down when the net rate is negative. A badge (« Réserves 9 h », « Pénurie », « Désertions ») links to the « Entretien de l'armée » card, and the radio carries the upkeep lines (INFO, ALERTE, RAPPORT). See [`077`](../077-troop-upkeep/spec.md).
