# Slice 062 — Alpha hardening: passwords, sessions, one origin

**Status**: Implemented.

**Index**: Alpha hardening: passwords, sessions, one origin

## Summary

The game opens as an alpha at https://eoneom.kroustille.com, served from **one origin**: the Node server serves the built web app, the API and the WebSocket on the same host, behind a reverse proxy (HTTPS). This slice is the reduced, launch-blocking part of the security pass [`038`](../038-security-pass/spec.md):

- **Passwords** instead of name-only login (no email for now).
- **Sessions** with hashed tokens and expiry.
- **WebSocket** without the token in the URL, with an `Origin` check and size limit.
- **HTTP hardening**: CORS limited to the web origin, security headers, body limit, masked internal errors, rate limits, proxy-aware client IP.
- **Readiness** health check.
- **Same origin**: API under `/api`, built web app served by the server, no hard-coded `localhost` in the web build.

**Depends on**: [`002`](../002-player-session-auth/spec.md) (session, signup), [`017`](../017-realtime-websocket/spec.md) (WebSocket), [`021`](../021-admin-operator-tools/spec.md) (admin socket), [`001`](../001-health-api/spec.md) (health), [`032`](../032-messaging/spec.md) (rate limiter).

## Decisions

| Topic | Decision |
| --- | --- |
| **Credentials** | Player name + **password** (8–128 characters). No email: the owner does not want email login for the alpha. 038's email magic links stay planned. |
| **Hashing** | Node's built-in `crypto.scrypt` (N 16384, r 8, p 1, 64-byte key, random 16-byte salt), stored as one string `scrypt$N$r$p$<salt>$<hash>` (base64url) in `player.password_hash`; compared with `timingSafeEqual`. The password is NFKC-normalised before hashing. No new dependency. |
| **Enumeration** | Unknown name, wrong password, system-controlled player and player without password all answer `auth:invalid-credentials` after **one scrypt verification** (a fixed dummy hash when there is no real one), so the code and the timing look the same. |
| **Existing players** | Their `password_hash` is `null`: they cannot log in until the operator sets one with `admin:set-password` (local), or the player signs up again on a fresh database (production). |
| **Session transport** | Bearer token kept: returned by `POST /api/player/login`, stored by the web app in `localStorage`, sent in `Authorization` (raw or `Bearer <token>`). Cookies (038) are not needed while the web app and the API share one origin and no third-party script runs; CSRF does not apply to a header token. |
| **WebSocket auth** | First client message `{ "type": "auth", "token": "…" }` within 5 s, rather than `Sec-WebSocket-Protocol`: the token then appears in no URL and no request header, so proxy access logs cannot hold it. |
| **API prefix** | Every API route moved under `/api` so the web app's own routes (`/city/…`, `/ranking`, `/admin/…`) never collide with API paths on the shared origin. Health stays `/api/v1/health`. |
| **Admins** | Still `ADMIN_PLAYER_NAMES` (names). On a fresh database the owner signs up first with those names. `ADMIN_EMAILS` waits for email accounts (038). |
| **Rate limit store** | The in-memory sliding window of slice 032 (`RateLimiterInMemory`), with a sweep of idle keys; one server process. |

## Passwords

| Flow | Rule |
| --- | --- |
| `POST /api/player/signup` | `{ player_name, city_name, faction_code, password }`. Missing or non-string `password` → `400 password:not-found`; length out of range → `auth:password-too-short` / `auth:password-too-long`. The hash is computed before the bootstrap transaction and written with `player.setPasswordHash`. The web app logs in right after with the same password. |
| `POST /api/player/login` | `{ player_name, password }` → `{ token }`. Failure → `auth:invalid-credentials` (HTTP 200 + `nok`, like other domain errors). The check runs outside the transaction; only the session insert is transactional. |
| Operator CLI | `yarn workspace @eoneom/server admin:set-password <player_name>` reads the password twice without echo (or the first line of a piped stdin), refuses system-controlled players and lengths out of range, stores the hash and **deletes every session** of that player. Uses `DATABASE_URL` from `apps/server/.env` or the environment. |

The hash never leaves the repository layer: `PlayerEntity` has no password field; only `getPasswordHash` / `setPasswordHash` read and write it.

## Sessions

| Topic | Rule |
| --- | --- |
| Token | `crypto.randomBytes(32)` base64url (43 characters), returned once. |
| Storage | `auth.token_hash` = SHA-256 hex (unique index); `auth.created_at`, `auth.expires_at` (= created + **30 days**), `auth.last_action_at`. |
| Check | `authorizeAuth` looks the session up by hash; past `expires_at` or idle **7 days** since `last_action_at` → `auth:not-found`, the code the web app already treats as an invalid session (`isInvalidSessionError` clears the token, sockets and caches). `last_action_at` is written at most once a minute. |
| Logout | `POST /api/player/logout` deletes the session; missing header → `401 token:not-found` (was an assertion crash). |
| Purge | pg-boss job `auth.session.purge`, singleton, ensured at boot (runs at once) then every 24 h: deletes sessions past `expires_at` or idle 7 days. |
| Migration | `00036_alpha_hardening`: adds `player.password_hash`, **deletes every session** (everyone logs in again), replaces `auth.token` with `token_hash`, adds `created_at`, `expires_at`, index on `player_id`. |

Session lifetimes and rate limits use real time, never `GAME_TIME_SCALE`.

## WebSocket ([`017`](../017-realtime-websocket/spec.md))

| Topic | Rule |
| --- | --- |
| Paths | Game socket **`/ws`** (was any path); admin socket `/admin/observability/ws`. Upgrades on other paths get `404`. |
| Origin | `Origin` must be one of `WEB_ORIGIN`, else close **`4003 origin:forbidden`** (also when missing). |
| Auth | First message `{ "type": "auth", "token" }` within `WS_AUTH_TIMEOUT_MS` (5 s). No token, a different first message or the timeout → `4001 token:not-found`; invalid or expired session → `4001 unauthorized`. Success → server sends `{ "type": "auth:ok" }`. Admin socket: then `4003 forbidden` when not admin. |
| Client messages | Every message after the auth one is ignored. `maxPayload` 4 KB: a bigger frame closes the socket with `1009`. Each socket has an `error` listener, so protocol errors close the socket instead of crashing the process (found by the live check). |
| Web client | `wsClient` opens `webSocketUrl('/ws')` and sends the auth message on `open`; idempotent connect and reconnect with backoff (1 s → 30 s, none after `4001`) unchanged. The admin client does the same on its path. |

## HTTP hardening

| Topic | Rule |
| --- | --- |
| Composition | `createHttpApp` (`web/http.ts`): `helmet` → `/api` router (CORS, JSON body, health, anonymous rate limit, game router, JSON 404 `request:not-found`) → `/health` redirect → web app (when `WEB_DIST_DIR`) or `/` redirect → error middleware. `x-powered-by` off. |
| CORS | Only `WEB_ORIGIN` (comma-separated list allowed); other origins get no `Access-Control-Allow-Origin`. |
| Headers | `helmet` with the web app's CSP: `default-src 'self'`, `script-src 'self'`, `script-src-attr 'none'`, `style-src 'self' 'unsafe-inline'` (React and Konva set inline styles), `img-src 'self' data: blob:`, `font-src 'self' data:`, `connect-src 'self'` + the `WEB_ORIGIN`s and their `ws(s)://` twins, `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `upgrade-insecure-requests` and HSTS (1 year) only when every `WEB_ORIGIN` is HTTPS; `Cross-Origin-Resource-Policy: same-site` so the dev web app (port 3001) keeps reading the API. The Vite build has no inline script and no `eval`. |
| Body | JSON limit **32 KB** → `413 request:too-large`; malformed JSON → `400 request:invalid-json`. |
| Errors | The error middleware sends `error_code` only for **registered domain codes** (`web/known-error-codes.ts`: `RequestError` and every `core/*/error.ts` enum, 29 enums); anything else → `500 internal:error`, logged with its stack. Known codes are logged at `warn` without stack. A new error enum must be added to that registry. |
| Rate limits | Login/signup: **30 per hour per IP**, then **10 per 15 min per player name** (lowercased) → `429 request:rate-limited`, checked before the password. General API: **300 per minute per player** once the token is resolved; requests without token, and requests whose token fails, count **300 per minute per IP**. Health is not limited, static files neither. |
| Client IP | `TRUST_PROXY` → Express `trust proxy` (`1` behind the reverse proxy). |

## Health ([`001`](../001-health-api/spec.md))

- `GET /api/v1/health` — liveness, unchanged (`{ status: 'ok' }`), used by the Docker health check.
- `GET /api/v1/health/ready` — readiness: `repository.ping()` (`select 1`) and `jobQueue.isReady()` (pg-boss started and its schema reachable), 3 s timeout each. `200 { status: 'ok', checks: { database, job_queue } }` or `503` with `status: 'nok'`.
- `GET /health` still redirects (308) to the liveness path; `GET /` does so only when no web app is served.

## Same origin and the served web app

| Topic | Rule |
| --- | --- |
| Web URLs | `helpers/server-url.ts`: `VITE_API_URL` (server origin, build time) when set; otherwise `http://localhost:3000` in dev and `window.location.origin` in production builds. API base = origin + `/api`; WebSocket = origin with `ws`/`wss`. No `localhost` left in the production bundle. |
| `WEB_DIST_DIR` | The server serves the folder: `/assets/*` with `Cache-Control: public, max-age=31536000, immutable` (a missing asset → 404, never HTML), other files (pictures, favicon, manifest) `public, max-age=86400`, `index.html` `no-cache`. Any other `GET`/`HEAD` that is not under `/api`, not `/ws` or `/admin/observability/ws`, and has no file extension gets `index.html` (`no-cache`), so deep links work. A folder without `index.html` is logged and not served. Compression is left to the reverse proxy. |

## Web

- Login form: « Nom » and « Mot de passe » (`current-password`); « Le mot de passe est requis pour se connecter ».
- Signup form: « Mot de passe » and « Confirmer le mot de passe » (`new-password`), length checked client side with `PASSWORD_MIN_LENGTH` / `PASSWORD_MAX_LENGTH` (exported by the API client), a note that no email is asked and the password cannot be recovered automatically.
- New French messages: `auth:invalid-credentials` « Nom ou mot de passe incorrect », password length codes, `password:not-found`, `request:rate-limited`, `request:too-large`, `request:invalid-json`, `request:not-found`, `internal:error`; `auth:not-found` now reads « Session expirée : reconnectez-vous ».
- Tests: Node 25+ exposes an experimental global `localStorage` that is `undefined` without `--localstorage-file` and shadows jsdom's; `src/setupTests.ts` puts jsdom's `localStorage` / `sessionStorage` back when the global one is unusable (passes on Node 24 and 26).

## Environment

| Variable | Default | Production |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://eoneom:eoneom@localhost:5432/eoneom` | set by deploy |
| `HTTP_PORT` | `3000` | `3000` |
| `ADMIN_PLAYER_NAMES` | empty | owner's names |
| `WEB_ORIGIN` | `http://localhost:3001` | `https://eoneom.kroustille.com` |
| `TRUST_PROXY` | off | `1` |
| `WEB_DIST_DIR` | unset (API only) | path of `apps/web/dist` in the image |
| `GAME_TIME_SCALE` | `1` | `1` |
| `NODE_ENV` | unset | `production` (refuses `db:reset`) |
| `VITE_API_URL` (web build) | unset | unset (same origin) |
| `VITE_BUILD_ID` (web build) | build time | deployed commit sha (Docker build arg) |

All are documented in `apps/server/.env.example`.

## Deploys: « Nouvelle version disponible » (2026-11-29)

- **Build id**: `apps/web/vite.config.ts` takes `VITE_BUILD_ID` (else the build time), embeds it as `__EONEOM_BUILD_ID__` and writes `dist/version.json` (`{ "id": … }`) in builds only. The Dockerfile build stage has `ARG` / `ENV VITE_BUILD_ID` (after the install, so dependencies stay cached); `deploy.yml` passes `VITE_BUILD_ID=<commit sha>` through `build-args`.
- **Served**: `version.json` gets `Cache-Control: no-store` (the other files keep the rules above).
- **Web** (`ui/version/check.ts`, `notice.tsx`): the game shell fetches `/version.json` (`cache: 'no-store'`) every 5 minutes, when the tab becomes visible and when the game WebSocket reconnects (`wsClient.onReconnect`, a deploy restarts the server). A different id shows the HUD notice « Nouvelle version disponible » with « Recharger » (`location.reload()`) and « × »; it stays until then, and a later deploy shows it again after a dismissal. Off in development (`import.meta.env.DEV`, no `version.json`); an unreadable answer is ignored.
- Tests: server `web/router.spec.ts`; web `ui/version/check.test.tsx`, `helpers/websocket.test.ts`, `ui/shell/hud.test.tsx`.

## What stays for 038

Email magic links and `ADMIN_EMAILS`, cookie sessions, logout-all and closing sockets on logout or expiry, schema validation of every handler (`request:invalid`), a shared rate-limit store, moderation (reports, mutes, bans), `yarn npm audit` in CI, account deletion and privacy page.

## Evidence

Checks run on 2026-11-29.

| Check | Result |
| --- | --- |
| `yarn client:build`, `yarn build` | pass |
| `yarn server:test` | 287 files, 1912 tests pass |
| `yarn web:test` | 122 files, 697 tests pass, including `login-form`, `signup-form`, `unauthenticated` on Node 26.13 |
| `tsc --noEmit` | server 40 errors (baseline 40), web 60 (baseline 75) |

Live check on a copy of the game database (`eoneom_alpha_check`, dropped afterwards), server on port 3100 with `WEB_ORIGIN=http://localhost:3100`, `WEB_DIST_DIR=apps/web/dist`, `TRUST_PROXY=loopback`:

| Case | Observed |
| --- | --- |
| Migration | `00036_alpha_hardening` executed; the 1 existing session deleted. |
| Signup | without password `password:not-found`; `short` → `auth:password-too-short`; valid → `ok`; stored `scrypt$16384$8$1$…`. |
| Login | right password → 43-character token, row holds a 64-hex hash and `expires_at - created_at = 30 days`; wrong password, unknown name, existing player without password, AI player → all `auth:invalid-credentials`, each about 20 ms. |
| CLI | `admin:set-password Kroustille` (piped) updated the password, login then worked; too short and unknown names refused with clear messages. |
| Rate limits | 11th attempt on one name → `429 request:rate-limited`; 31st attempt from one IP (`X-Forwarded-For`) → 429; 301st anonymous request per IP and 301st request per player → 429. |
| Sessions | idle 8 days (faked `last_action_at`) → `auth:not-found`; past `expires_at` → `auth:not-found`; after logout → `auth:not-found`; purge job ran at boot, rescheduled +24 h, and deleted the 2 expired rows when brought forward. |
| WebSocket | right origin + token → `auth:ok`, stays open; foreign or missing Origin → `4003 origin:forbidden`; bad token → `4001 unauthorized`; first message not auth and no message in 5 s → `4001 token:not-found`; 5 KB frame → `1009` (the first run crashed the process: fixed with an `error` listener, rerun clean); old `/?token=` → HTTP 404; admin socket for a non-admin → `4003 forbidden`. |
| CORS | `Access-Control-Allow-Origin` only for `http://localhost:3100`, none for a foreign origin (preflight included). |
| Errors | `/api/city/not-a-uuid` → `500 internal:error`, Postgres message and stack only in the server log; malformed JSON → `400 request:invalid-json`. |
| Web app | `/` and `/index.html` `no-cache`; `/assets/index-*.js` `public, max-age=31536000, immutable`; pictures and favicon `public, max-age=86400`; `/city/abc/world/map`, `/admin/system-players`, `/ranking` → `index.html`; missing asset, `/missing.png`, `GET /ws` → 404; `/api/nope` → JSON 404; CSP header as above. |

Not checked in a real browser (no browser was available): CSP violations in the console, Konva map rendering and fonts under the CSP.

## Evidence index

| Area | Paths |
| --- | --- |
| Passwords | `apps/server/src/shared/password.ts`, `core/auth/{constant,password,error}.ts`, `app/command/auth/{signup,login,set-password}.ts`, `scripts/set-password.ts` |
| Sessions | `core/auth/entity.ts`, `shared/identification.ts`, `app/command/auth/{authorize,logout,purge}.ts`, `adapter/database/repository/auth.ts`, `adapter/job-queue/auth/purge-sessions.ts`, migration `00036_alpha_hardening.ts` |
| HTTP | `web/http.ts`, `web/config.ts`, `web/middleware/{auth,rate-limit,error}.ts`, `web/known-error-codes.ts`, `web/handler/health/ready.ts`, `adapter/rate-limiter.ts` |
| WebSocket | `web/ws.ts` |
| Web | `apps/web/src/helpers/{server-url,api,websocket,admin-observability-websocket,error-translations}.ts`, `modules/auth/{login-form,signup-form,hooks}.tsx`, `src/setupTests.ts` |
| Tests | `web/router.spec.ts` (composed app), `web/ws.spec.ts`, `web/middleware/{auth,error}.spec.ts`, `app/command/auth/*.spec.ts`, `shared/password.spec.ts`, `apps/web/src/modules/auth/auth-submit.test.tsx`, `helpers/server-url.test.ts` |
