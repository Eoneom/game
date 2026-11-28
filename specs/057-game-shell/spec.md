# Slice 057 — Game shell: the world map with panels, HUD and dock

**Status**: Planned.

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
│ D  │                                   ┌──────────────┐ ┌──────────────────────────┐ │
│ O  │            WORLD (map, 044)       │ Detail panel │ │ Main panel               │ │
│ C  │   tokens moving along paths       │ 420 px       │ │ 640 px (wide: 960 px)    │ │
│ K  │                                   │              │ │                          │ │
│    │                                   └──────────────┘ └──────────────────────────┘ │
│ 64 │  [minimap]                       radio messages ▲                              │
│ px ├─────────────────────────────────────────────────────────────────────────────────┤
│    │ CHAT (collapsed to one line by default)                                       ▲ │
└────┴─────────────────────────────────────────────────────────────────────────────────┘
```

- **World**: the 044 map canvas fills everything under the HUD and right of the dock. Its toolbar (zoom, « Aller à », layers) becomes a slim floating strip at the top-left of the world; the legend and minimap stay floating at the bottom-left.
- **Main panel**: docked to the right edge, full height between HUD and chat bar. Default width 640 px; a « Élargir » toggle switches to 960 px (catalogues, Bourse, reports). The choice is remembered per screen.
- **Detail panel**: opens to the left of the main panel, 420 px, same height. It closes on its own « × », on Back, or when the main panel changes screen.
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
| Resources | Plastique, champignon, plasma, eau, énergie: icon, current amount (ticks every second from the production rate), hourly rate below in green (red if negative). A store at 100 % turns the counter red and blinks slowly; hovering shows capacity, rate and time to full (or « Plein »). The 041 expandable production breakdown opens from a click on any counter. |
| World event | Active world events affecting the player (053) as small badges with icon and remaining time (« Tempête · 3 h 12 », « Nuit des cendres · vague 3/6 »); click opens the Événements panel. Hidden when none. |
| Guild boost | Guild emblem and boost percentage with time to next fade (056); click opens Guildes. Hidden without a guild. |
| Incoming attacks | The 041 incoming-attack indicator (red, with countdown), moved into the HUD. |
| Clock | Server time and countdown to the daily reset (04:00 Paris). |

No sound toggle (no sound in this slice).

## 5. Dock

- 64 px column on the left, below the HUD, full height. Icons 28 px in 48 px framed buttons, grouped with thin separators: **colony** (Ville, Bâtiments, Technologies, Troupes, Défense, Déplacements), **empire** (Objectifs, Événements, Rapports, Journal, Alliance, Guildes, Classements, Profil, Bourse), then **Admin** (admins only) and **Se déconnecter** at the bottom.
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

- All toasts (react-toastify today) become radio messages: a framed strip at the bottom-left of the world, above the chat bar, with a small radio icon, a channel label and the text, in the terminal style (scanlines, a short flicker on arrival).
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

## Evidence index (expected paths)

| Area | Path |
| --- | --- |
| Shell | `apps/web/src/ui/shell/{world-layout,hud,dock,panel,detail-panel}.tsx` |
| Radio | `apps/web/src/ui/radio/*` (replaces direct `react-toastify` calls) |
| Tokens | `apps/web/src/modules/map/layers/movements.tsx` (tokens), `modules/map/token.ts` (interpolation) |
| Frames | `apps/web/public/frames/*` (9-slice art), `apps/web/src/ui/frame.tsx` |
| Routing | `apps/web/src/routes/__root.tsx`, layout route for the world, `detail` search param helpers |

## Assumptions (confirm on review)

1. Main panel **640 px**, wide mode **960 px**; detail panel **420 px**; detail overlays the main panel below **1440 px**.
2. Detail selection lives in a **`detail=<kind>:<id>`** search param; main panel paths keep today's routes.
3. The 044 toolbar becomes a **floating strip** at the top-left of the world; legend and minimap stay bottom-left.
4. **Badges** for catalogues count finished items not yet seen in that panel (reset when the panel is opened).
5. Radio messages fade after **6 s**, except errors and ALERTE, which stay until dismissed; at most **3** shown.
6. **Frame art** is generated with the 047 pipeline as 9-slice images; a CSS fallback (borders and brackets) ships first if the art is not ready.
7. A **stencil display face** is used for panel titles and the HUD location name only; body text stays on the 040 fonts.
8. No game rule, API or database change; the WebSocket and query sources of the 041 menu feed the dock badges.
