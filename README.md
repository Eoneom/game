# Eoneom game

Proof-of-concept web strategy game. This repository is a **Yarn 4** monorepo: the HTTP API lives in `apps/server` (`@eoneom/server`), the React client in `apps/web` (`@eoneom/web`), and the shared TypeScript client in `packages/api-client`.

## Prerequisites

- **Node.js** ≥ 22.12 (pg-boss requirement; LTS recommended)
- **Yarn 4** — the repo pins Yarn via Corepack (see root `package.json` `packageManager` field)
- **Docker** — for local Postgres (optional if you already run Postgres on `localhost:5432`)

Enable Corepack once so the correct Yarn version is used:

```bash
corepack enable
```

## Install dependencies

From the **repository root**:

```bash
yarn install
```

## Run API + web (one command)

From the repository root, after Postgres is running and migrated (see below):

```bash
yarn dev
```

This builds `@eoneom/api-client` and `@eoneom/server`, then starts the API and the Vite dev server in parallel (Ctrl+C stops both). It does **not** run `web:build` — local UI uses hot-reload via `web:start`. For a full production build of all workspaces, use `yarn build`.

| Service | Port |
| ------- | ---- |
| API (`@eoneom/server`) | **3000** |
| Web (`@eoneom/web`, Vite dev) | **3001** |

## Run Postgres locally

The server connects to Postgres via `DATABASE_URL` (default `postgres://eoneom:eoneom@localhost:5432/eoneom`).

From the repository root:

```bash
docker compose -f containers/docker-compose.yml up -d
yarn workspace @eoneom/server db:migrate
```

Data is stored under `containers/postgres-data`. To stop:

```bash
docker compose -f containers/docker-compose.yml down
```

(Legacy Docker Compose v1 users can run the same file with `docker-compose` instead of `docker compose`.)

## Launch the API server (from root scripts)

Root `package.json` exposes convenience scripts that delegate to the `@eoneom/server` workspace.

1. Build (TypeScript compile and dist layout):

   ```bash
   yarn server:build
   ```

2. Start (runs compiled output; pretty logs when stdout is a TTY, e.g. a dedicated terminal):

   ```bash
   yarn server:start
   ```

   `yarn dev` and other piped or multiplexed setups get raw JSON logs and do not require a TTY.

The API listens on **port 3000**, under `/api` (e.g. `POST /api/player/login`); health is `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (readiness), the game WebSocket is `/ws`. Endpoints are wired in `apps/server/src/web/router.ts`, mounted by `apps/server/src/web/http.ts` ([slice 062](specs/062-alpha-hardening/spec.md)).

### Environment variables

Copy [`apps/server/.env.example`](apps/server/.env.example) to `apps/server/.env` and edit there. The server loads that file on startup (before other modules read configuration).

| Variable | Description |
| -------- | ----------- |
| `GAME_TIME_SCALE` | Optional **speed multiplier** (`1` = default). For example `2` makes the game **twice as fast**: wait times (recruitment, building upgrades, technology research, troop movement) are shortened, and **production earnings** (`BuildingService` rates used for gathering and warehouse timers) are multiplied by the same factor. Invalid, empty, or non-positive values fall back to `1`. |
| `DATABASE_URL` | Postgres connection string (default `postgres://eoneom:eoneom@localhost:5432/eoneom`). |
| `HTTP_PORT` | API listen port (default `3000`). |
| `ADMIN_PLAYER_NAMES` | Comma-separated **human** commander names allowed to open the in-game system Player observability screen and receive the live WebSocket feed (empty = feature disabled for everyone). |
| `WEB_ORIGIN` | Origin(s) of the web app, comma-separated (default `http://localhost:3001`). CORS and the WebSocket `Origin` check accept only these. |
| `TRUST_PROXY` | Express `trust proxy` (empty = off, `1` behind one reverse proxy) so rate limits see the client IP. |
| `WEB_DIST_DIR` | When set, the server also serves this built web app (`apps/web/dist`) on the same origin. |
| `LOG_LEVEL` | Stdout log level: `trace`, `debug`, `info` (default), `warn`, `error` or `fatal`. `debug` adds the lines written on every pulse (gathering, ticks). Unknown values fall back to `info`. |

Set a password on an existing local account (typed without echo): `yarn workspace @eoneom/server admin:set-password <player_name>`.

Example from the repository root without a `.env` file:

```bash
GAME_TIME_SCALE=2 yarn server:start
```

### Tests

```bash
yarn server:test
```

### Workspace equivalents

The same commands can be run explicitly against the workspace:

```bash
yarn workspace @eoneom/server build
yarn workspace @eoneom/server start
yarn workspace @eoneom/server test
```

Additional scripts (`lint`, `lint:fix`, `typecheck`, watch build, coverage) are defined on `apps/server/package.json` — use `yarn workspace @eoneom/server <script>` for those. At the root, `yarn lint` runs the server and web `lint`, and `yarn typecheck` every package's `typecheck`.

## Launch the web app (from root scripts)

Root `package.json` exposes convenience scripts that delegate to the `@eoneom/web` workspace.

Start the development server (hot-reload, no automatic browser open):

```bash
yarn web:start
```

The React app listens on **port 3001** and expects the API on **port 3000** (`VITE_API_URL` overrides it at build time; a production build talks to the origin that served it).

Build a production bundle:

```bash
yarn web:build
```

### Tests

```bash
yarn web:test
```

### Workspace equivalents

```bash
yarn workspace @eoneom/web start
yarn workspace @eoneom/web build
yarn workspace @eoneom/web test:ci
```

Additional scripts (`lint`, `typecheck`, coverage, `budget`) are defined on `apps/web/package.json` — use `yarn workspace @eoneom/web <script>` for those.

## Other root scripts

| Script              | Purpose                                        |
| ------------------- | ---------------------------------------------- |
| `yarn dev`          | Build api-client + server, start API and web   |
| `yarn build`        | Production build: api-client, server, and web  |
| `yarn client:build` | Build `@eoneom/api-client` (shared package)    |
| `yarn typecheck`    | `tsc --noEmit` in api-client, server and web   |
| `yarn lint`         | ESLint on server and web (`eslint.config.js`)  |
| `yarn knip`         | Unused files, deps and exports (`knip.jsonc`)  |

### Continuous integration

GitHub Actions workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on pull requests and pushes to `main`: `yarn install`, `yarn client:build`, `yarn server:test`, `yarn web:test` (`test:ci`), and `yarn build`. Its `checks` job runs `yarn typecheck`, `yarn lint` and `yarn knip`, and fails on any type error, lint error or warning, or knip finding; deploy waits for it like the other jobs.

Typical full-stack local setup: Postgres running and migrated, then `yarn dev` (or `yarn server:start` and `yarn web:start` in separate terminals).

### Production deployment

The game runs at https://eoneom.kroustille.com from one Docker image (root [`Dockerfile`](Dockerfile)) with its own Postgres and nightly backups ([`deploy/docker-compose.yml`](deploy/docker-compose.yml)). Every push to `main` runs CI, then deploys it if CI passes ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)). One-time setup, logs, backups, world reset and rollback: [docs/deploy.md](docs/deploy.md).

## Interact with the server

With the server running, send HTTP commands and queries to port **3000** under `/api` (`Authorization: <session token>` from `POST /api/player/login`). See `apps/server/src/web/router.ts` for available routes.

## Architecture

### Adapter

Implements the application’s outbound ports: database, logging, locking, and the job queue.

#### Database

Postgres (Kysely) under `apps/server/src/adapter/database/`:

- Infra: `client.ts`, `types.ts`, `migrate.ts`, `migrations/`
- Domain repositories under `repository/` (`auth.ts`, `city.ts`, …) extend the generic Kysely repository
- Wired through `Factory.getRepository()` → `PostgresRepository`

#### Job queue

[pg-boss](https://github.com/timgit/pg-boss) under `apps/server/src/adapter/job-queue/`, using the same `DATABASE_URL` and a dedicated Postgres schema `pgboss` (created on `boss.start()`, not via Kysely migrations).

- Wired through `Factory.getJobQueue()`; started in `apps/server/src/index.ts` after the repository connects
- Workers are registered from `apps/server/src/app/job/register.ts`

**Building upgrades** and **technology research** finish via delayed jobs:

1. `upgradeBuilding` / `researchTechnology` debit resources and enqueue a delayed job (`building.upgrade.finish` with `singletonKey` = `city_id`, or `technology.research.finish` with `singletonKey` = `player_id`; `startAfter` = finish time)
2. The worker runs `finishBuildingUpgrade` (level bump, `building:upgrade-finished`) or `finishTechnologyResearch` (level bump, `technology:research-finished`)
3. Cancel cancels the pending job (buildings also refund resources; technology does not)
4. In-progress state lives in the queue (no timer columns on the building/technology rows). List/get still expose `upgrade_at` / `research_at` (and started-at) for the UI by reading the pending job

**City resource gathering** runs on a self-rescheduling `city.resources.gather` job (`singletonKey` = `global`, every 5 seconds). On each tick the worker gathers resources for all cities, then schedules the next run. The loop is ensured on server boot. City GET still applies a display-only virtual gather without writing the DB; the UI refreshes via `city:resources-gathered` WebSocket events.

**PvP combat rounds** (`combat.round.advance`, slice 024): when an `attack` movement arrives, the server snapshots the battle and schedules round **1** immediately; each worker runs `advanceCombatRound` and, if the fight continues, enqueues the next round with no delay (`COMBAT_ROUND_INTERVAL_MS` = 0), so the full fight resolves in one burst from the player’s perspective. `singletonKey` = `{battle_id}:{round}`.

### App

Features split into commands and queries.

#### Command

Commands brings modification to the API.

#### Port

Interfaces for repositories, logger, and lock implementations.

#### Query

Reads via application services or repositories.

#### Saga

Coordinates multiple commands when a use case spans several commands.

#### Service

Higher-level use cases for player-facing behavior.

### Core

Domain logic and mostly pure functions. Each module is organized as:

- `constant`, `value`, `entity`, `error`, `service`, `type` as needed for that bounded context

### Shared

Small helpers and types that avoid heavy port indirection.

### Event bus

`apps/server/src/app/event-bus.ts` exposes `AppEventBus`, a typed `EventEmitter` singleton (accessed via `Factory.getEventBus()`). Commands and sagas emit domain events after persisting their side-effects; the Web layer subscribes to those events to push real-time updates to connected clients.

Current events (`apps/server/src/core/events.ts`):

| Event | Emitted by | Payload |
| ----- | ---------- | ------- |
| `city:resources-gathered` | `gather` command (via 5s `city.resources.gather` job) | `city_id`, `player_id` |
| `building:upgrade-finished` | `finish-upgrade` command (via pg-boss worker) | `city_id`, `player_id` |
| `technology:research-finished` | `finish-research` command (via pg-boss worker) | `player_id` |
| `troop:movement-finished` | `finish/movement` saga | `player_id` |
| `outpost:created` | `finish/movement` saga | `player_id` |
| `outpost:deleted` | `troop/movement/create` command | `player_id`, `outpost_id` |

### Web

`http` boots Express, middleware, and the router. **Handlers** map routes to command/query behavior.

`ws.ts` opens a WebSocket server on the same port. After a player authenticates via the token query parameter, their connection is stored in memory. The server subscribes to all `AppEventBus` events and forwards the relevant payload to the matching player's socket. The React client (`apps/web/src/helpers/websocket.ts`) connects on login and invalidates React Query caches through per-module WS listeners (e.g. `registerBuildingWsListeners`) when messages arrive.
