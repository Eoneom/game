# Production deployment

The game runs at **https://eoneom.kroustille.com** on the same VPS as the personal website.

## How it fits together

- **One container** (`server`) runs the Node server: the API, the WebSocket and the built web app (`WEB_DIST_DIR`), on port 3000 inside Docker only. Its image is built from the root [`Dockerfile`](../Dockerfile) and published as `ghcr.io/eoneom/game`.
- **The stack** ([`deploy/docker-compose.yml`](../deploy/docker-compose.yml), in `~/eoneom` on the VPS): `server`, its own Postgres 16 (`db`, no port on the host) and `backup`, a nightly `pg_dump` into `~/eoneom/backups` kept 7 days. Every service rotates its Docker logs (5 × 10 MB) and restarts unless stopped.
- **HTTPS** comes from the Caddy of the personal website stack (`~/kroustille`), which owns ports 80/443. That stack creates the Docker network `edge`; the game's server joins it under the name `eoneom`, and Caddy's `eoneom.{$DOMAIN}` block proxies to `eoneom:3000` (WebSocket included) with the security headers and `X-Robots-Tag: noindex, nofollow, noarchive`.
- **Migrations** run at every server boot. On an empty database the first boot also generates the world (from `WORLD_SEED` if set, random otherwise).
- **Deploys** ([`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)) start on every push to `main` that touches more than docs and specs (never from a pull request or a fork), or by hand from the Actions tab on `main`. The workflow first runs CI (`ci.yml`, called from the deploy) and stops if it fails; then it builds that commit, pushes the image tagged with that commit and `latest`, copies the compose file to the VPS, writes `IMAGE_TAG` into `~/eoneom/.env`, pulls and restarts, removes old images, then waits for `/api/v1/health/ready`.

## One-time setup, in order

### 1. DNS

At the DNS provider of kroustille.com, the same addresses as the main domain:

| Type | Name | Value |
|---|---|---|
| A | `eoneom` | `200.234.79.138` |
| AAAA | `eoneom` | `2001:1600:18:20d::151` |

Check with `dig +short eoneom.kroustille.com A` and `dig +short eoneom.kroustille.com AAAA`. Caddy obtains the certificate on its own once the records resolve (it retries in the background until then, without affecting kroustille.com).

### 2. Deploy the personal website change first

Push the personal website repository's change (its `docker-compose.yml` declares the `edge` network and attaches Caddy to it; its `Caddyfile` has the `eoneom.{$DOMAIN}` block). Its deploy creates the network, recreates Caddy and reloads it. Until the game runs, `https://eoneom.kroustille.com` answers 502 and kroustille.com is unaffected.

Do not create the `edge` network by hand: Compose must create it from the personal website stack.

### 3. GitHub settings for `Eoneom/game`

1. **Environment** — Settings → Environments → New environment `production`. Under *Deployment branches and tags*, choose *Selected branches and tags* and add `main`.
2. **Secrets** — in that `production` environment (environment secrets are only given to jobs running in it):
   - `DEPLOY_HOST`: the VPS address (`200.234.79.138`).
   - `DEPLOY_USER`: the SSH user on the VPS (in the `docker` group, the same as for the personal website).
   - `DEPLOY_SSH_KEY`: a private key authorized for that user. GitHub never shows a saved secret again, so either reuse the personal website's key if you kept it, or make a new deploy-only key:
     ```bash
     ssh-keygen -t ed25519 -N '' -C eoneom-deploy -f eoneom-deploy
     # On the VPS, append to ~/.ssh/authorized_keys of DEPLOY_USER:
     #   restrict ssh-ed25519 AAAA... eoneom-deploy
     ```
     Paste the content of `eoneom-deploy` (the private half) as the secret, then delete the local files.
3. **Fork pull requests** — Settings → Actions → General → *Fork pull request workflows*: keep *Require approval* for outside contributors. Deploys never run for pull requests anyway.
4. **Container package** — the first deploy creates the package `ghcr.io/eoneom/game` in the Eoneom organization, linked to this repository by the image's `org.opencontainers.image.source` label, so the workflow can push to it and the VPS can pull with the job's short-lived token. If the first push is refused, check Organization settings → Packages → *Package creation* allows the needed visibility, and in the package settings → *Manage Actions access* that `game` has the *Write* role.
   Recommended after the first deploy: package settings → *Change visibility* → **Public** (the code is public already). The VPS can then pull any tag without logging in, which makes a manual rollback a two-line command.

### 4. Prepare the VPS

```bash
ssh sacha
mkdir -p ~/eoneom && cd ~/eoneom
nano .env    # see deploy/.env.example
chmod 600 .env
```

`.env` holds:

```bash
POSTGRES_PASSWORD=...      # openssl rand -hex 32
ADMIN_PLAYER_NAMES=...     # your commander name(s), comma-separated
WORLD_SEED=                # optional integer; empty = random world
LOG_LEVEL=                 # optional; empty = info (see « Status and logs »)
```

The deploy adds `IMAGE_TAG` itself. The rest of the production settings (`WEB_ORIGIN=https://eoneom.kroustille.com`, `TRUST_PROXY=1`, `GAME_TIME_SCALE=1`, `NODE_ENV=production`, `HTTP_PORT=3000`, `WEB_DIST_DIR`) is in the compose file and the image.

### 5. First deploy

Actions → *Build and deploy* → *Run workflow* on `main` (or push to `main`: CI runs, then the deploy). The first boot runs every migration and generates the world, which takes a little while; the workflow waits up to five minutes for the readiness endpoint.

Then open https://eoneom.kroustille.com, sign up with the commander name listed in `ADMIN_PLAYER_NAMES`, and check:

```bash
curl -s https://eoneom.kroustille.com/api/v1/health/ready
curl -sI https://eoneom.kroustille.com/ | grep -i x-robots-tag    # noindex, nofollow, noarchive
```

## Day to day

All commands below run on the VPS in `~/eoneom`.

### Status and logs

```bash
docker compose ps                         # server shows (healthy) once it answers
docker compose logs -f --tail 100 server  # live server logs (JSON lines)
docker compose logs --since 1h server
docker compose logs backup                # "backup written: ..." once a day
cd ~/kroustille && docker compose logs --tail 100 caddy   # HTTPS, certificates, 502s
```

Docker keeps at most 50 MB of logs per service, oldest dropped first.

**Log level** (slice 072). The server writes `info` and above by default: state changes (battles, movements, upgrades, migrations, boot steps), warnings and errors, plus one `run` line per request. The lines written on every pulse (the 5-second gathering, the system player, world event, route, site and occupation ticks, their job and event-bus lines) are `debug`. To see them for a while, set `LOG_LEVEL=debug` in `~/eoneom/.env`, then `docker compose up -d server`; set it back (empty or `info`) afterwards, since `debug` fills the 50 MB in a few hours. Accepted values: `trace`, `debug`, `info`, `warn`, `error`, `fatal`; anything else means `info`.

At `info` the server writes about 2,000 lines per hour with the alpha's players (about 30,000 before slice 072), so the 50 MB keep about three days of history instead of six hours. Most of what remains is the `run` line of each request. Raising the rotation (`max-size`, `max-file` in `deploy/docker-compose.yml`) or shipping logs off the VPS is an ops choice; both are left as they are.

### Monitoring

- **Readiness** `GET /api/v1/health/ready`: 200 when the server is up and its database answers. Used by the deploy check; point any external monitor at it.
- **Liveness** `GET /api/v1/health`: the image's Docker `HEALTHCHECK`, visible in `docker compose ps`. Docker restarts the server when the process exits; it does not restart an unhealthy one by itself.

### Search engines

No robot may index any part of the game: Caddy adds `X-Robots-Tag: noindex, nofollow, noarchive` to every response (pages, API, pictures), the web app's `robots.txt` disallows everything and `index.html` carries a `noindex, nofollow` meta tag.

### Backups

`~/eoneom/backups/eoneom-YYYY-MM-DD.sql.gz`, written once a day after 03:00 UTC (and on the first start), the last 7 days kept. Copy them off the VPS from time to time: `scp 'sacha:eoneom/backups/*.sql.gz' .`

A backup right now (before a risky change):

```bash
docker compose exec -T db pg_dump -U eoneom eoneom | gzip > backups/manual-$(date +%F-%H%M).sql.gz
```

### Restore a backup

This replaces the whole game database with the dump.

```bash
docker compose stop server
docker compose exec -T db dropdb -U eoneom --force eoneom
docker compose exec -T db createdb -U eoneom eoneom
gunzip -c backups/eoneom-2026-11-29.sql.gz | docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U eoneom -d eoneom
docker compose start server
```

### Reset the alpha world

Deletes every account, city and the world itself; the next boot generates a fresh world. Take a manual backup first if in doubt.

```bash
docker compose down -v      # removes the containers and the database volume (backups/ stays)
# optionally set a new WORLD_SEED in .env
docker compose up -d
docker compose logs -f server   # "world generated", then "listening"
```

### Roll back to an earlier version

Images are tagged with the full commit hash. The VPS keeps only the running one, so the image is pulled again.

- **From GitHub (simplest)**: Actions → *Build and deploy* → open the run of the commit to go back to (GitHub allows re-runs for 30 days) → *Re-run all jobs*. It rebuilds that commit (from cache) and deploys it. The next push to `main` deploys forward again.
- **By hand on the VPS** (package public, or after `docker login ghcr.io` with a token that has `read:packages`):
  ```bash
  sed -i '/^IMAGE_TAG=/d' .env && echo "IMAGE_TAG=<commit hash>" >> .env
  docker compose pull server && docker compose up -d
  ```

Migrations only go forward: an older image refuses to start on a database already migrated by a newer one. To go back across a migration, restore the backup taken before that deploy along with the older image.

### Run without GitHub

From a checkout on the VPS: `docker build -t ghcr.io/eoneom/game:local .`, then in `~/eoneom`: `IMAGE_TAG=local docker compose up -d`.
