# Slice 069 — Landing page for logged-out visitors

**Status**: Implemented (2026-12-03).

**Index**: Landing page for logged-out visitors

## Summary

A logged-out visitor used to land straight on the login form. They now see a **landing page** (« page d'accueil ») that presents the game from what it does today and invites them to join the open alpha. Its buttons open the existing signup and login forms of the same screen, and each form has a link back to the landing page. Web only: no server, API or database change.

**Depends on**: [`002`](../002-player-session-auth/spec.md) (login and signup forms), [`040`](../040-readability-typography-theme/spec.md) (type tokens, palette, guard tests), [`047`](../047-original-artwork/spec.md) (pictures, `artImageProps`), [`057`](../057-game-shell/spec.md) (frames and title plates). Copy drawn from [`036`](../036-faction-symbiosis/spec.md), [`037`](../037-faction-bastion-order/spec.md), [`039`](../039-confederation-identity/spec.md), [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`051`](../051-lore-and-story-content/spec.md), [`055`](../055-world-generation/spec.md), [`056`](../056-guilds/spec.md), [`033`](../033-alliances/spec.md), [`024`](../024-player-combat-pvp/spec.md), [`060`](../060-terraforming/spec.md), [`061`](../061-resource-routes/spec.md), [`053`](../053-world-events/spec.md), [`063`](../063-bug-reports/spec.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Default view | Without a session, `AuthUnauthenticated` shows the landing page; « Rejoindre l'alpha » / « S'inscrire » open the signup form, « Se connecter » the login form. Each form shows « ← Découvrir le jeu ». |
| Direct links | `#inscription` opens the signup form, `#connexion` the login form, at load and on `hashchange`. Changing view rewrites the hash with `history.replaceState` (keeping the router's history state, no new entry). |
| Focus and scroll | A change of view scrolls the auth screen to the top and focuses the new view's `h1` (`tabIndex={-1}`). The first render keeps the browser's own focus. |
| Content | Only implemented features. Nothing about fog of war, territory, halts, interception or the tutorial (064–066, 068, all planned). The setting stays at Act I of the lore bible (051): no word on who caused the Collapse. No other game is named or alluded to. No promise on resets or release dates. |
| Time | « Temps réel » and « continue sans vous » hold because production runs with `GAME_TIME_SCALE: "1"` (`deploy/docker-compose.yml`). |
| Style | Same screen as the forms (`AuthScreen`, its metal backdrop and its own scroll container), each section a `Frame` with a `frame-title` plate; text only on solid surfaces, type tokens and palette tokens only. 360 px to 1920 px: one column on phones, 2–3 columns from `sm` / `md` / `lg`. |
| Pictures | Existing 512 px WebP art through `artImageProps` (256 px variant by `srcset`), `width` / `height` set, hero `loading="eager"` with `fetchPriority="high"`, every other picture `loading="lazy"`. Every picture has a descriptive `alt`. The repository has no game logo (`logo192.png` is a placeholder), so the name is a stencilled wordmark. |
| Indexing | Unchanged: `noindex, nofollow` meta, `robots.txt` disallowing all, Caddy's `X-Robots-Tag`. `index.html` gets a new title, description and Open Graph tags (title, description, image `/factions/the_confederation.webp`, path relative to the site) for link previews only. |

## Sections

1. **Header** (`banner`): « Eoneom » wordmark with an « Alpha » badge, « Se connecter », « S'inscrire » (hidden below `sm`, the hero carries it).
2. **Hero** (`h1` « Eoneom »): badge « Alpha ouverte », pitch « Rebâtissez une civilisation sur un continent ravagé par la chaleur. », a paragraph on the warmed continent, « Rejoindre l'alpha » and « Se connecter », « Gratuit, sans e-mail, dans votre navigateur. » Picture: `sites/tower`.
3. **Trois factions jouables**: hostility rule, then La Confédération, La Symbiose and L'Ordre du Bastion with their `factions/*` picture, an identity line and three traits (passive bonus, unit profile, exclusive defenses).
4. **Ce que vous ferez**: six cards — Bâtir et rechercher (`buildings/research_lab`), Produire et commercer (`buildings/trading_post`), Explorer les ruines (`sites/bunker`), Retrouver les reliques (`relics/mother_compass`), S'étendre et combattre (`troops/siege_tank`), Restaurer la terre (`buildings/terraforming_station`).
5. **Jouer ensemble**: alliances, guilds, shared world (chat, letters, rankings, achievements, world events). Picture: `guilds/the_symbiosis/merchants.caravan`.
6. **Un monde qui tourne sans vous**: persistent real-time world, a few minutes a few times a day, stances and routes that act while away.
7. **Une alpha ouverte**: free, open, no e-mail (name, password, city, faction), unrecoverable password, bugs reported in game with « Signaler un bug ».
8. **Le continent vous attend**: final call to action.
9. **Footer** (`contentinfo`): one line and « Déjà un commandant ? Se connecter ».

## Files

| Path | Role |
| --- | --- |
| `apps/web/src/modules/auth/landing.tsx` | `AuthLanding`: layout and sections |
| `apps/web/src/modules/auth/landing-content.ts` | All the copy, factions, cards and picture paths |
| `apps/web/src/modules/auth/unauthenticated.tsx` | Three views (landing, login, signup), hash, focus and scroll |
| `apps/web/src/modules/auth/screen.tsx` | `AuthScreen` gains `layout` (`centred` / `page`) and `scrollRef`; `AuthBackLink` |
| `apps/web/src/modules/auth/login-form.tsx`, `signup-form.tsx` | Optional `onBack` (« ← Découvrir le jeu »), focusable `h1` |
| `apps/web/index.html` | Title, description, Open Graph tags |

**Code splitting ([`072`](../072-performance-and-quality/spec.md) §5).** The landing page and the login are in the entry chunk, without the game shell, the map or the realtime listeners: at most 200 kB of gzipped JavaScript at first load, checked after every web build by `scripts/bundle-budget.mjs`. Opening the login or signup form (`onLoginIntent`) starts loading the game shell and the city dashboard.

## Tests

- `modules/auth/unauthenticated.test.tsx`: the landing page renders one `h1`, its landmarks, the three factions and the calls to action; the hero picture is eager and the others lazy, all with `alt`; « Rejoindre l'alpha » opens signup, « Se connecter » opens login (which still leads to signup), « Découvrir le jeu » comes back with the focus on the landing `h1`; `#inscription` / `#connexion` at load and on `hashchange`.
- `ui/a11y.test.tsx`: axe-core on the landing page with the `region` rule on.
- Unchanged and green: the login and signup form tests, `ui/a11y-guard.test.ts`, `ui/typography-guard.test.ts`.
