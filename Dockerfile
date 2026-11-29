# Production image: one Node process serves the API, the WebSocket and the built web app.
# Built and pushed by .github/workflows/deploy.yml, run by deploy/docker-compose.yml.
FROM node:24-alpine AS base
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
# Only the manifests first, so dependency layers stay cached while the code changes.
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/releases .yarn/releases
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/

# Everything, dev tools included, to build the three workspaces.
FROM base AS build
RUN yarn install --immutable
COPY . .
# The deployed commit (build arg from the deploy workflow) becomes the web build id: open tabs compare it with
# /version.json to offer « Recharger » after a deploy. Without it the build time is used. Declared after the
# install so a new commit does not invalidate the dependency layer.
ARG VITE_BUILD_ID=""
ENV VITE_BUILD_ID=$VITE_BUILD_ID
RUN yarn build

# The server's runtime dependencies only. The api-client is bundled into the server build, so the
# workspace links Yarn leaves in node_modules/@eoneom are dropped.
FROM base AS prod-deps
RUN yarn workspaces focus @eoneom/server --production \
    && rm -rf node_modules/@eoneom \
    && mkdir -p apps/server/node_modules

FROM node:24-alpine AS run
# Links the GHCR package to the repository on its first push (and grants the repository access).
LABEL org.opencontainers.image.source=https://github.com/Eoneom/game \
      org.opencontainers.image.description="Eoneom game server and web app"
WORKDIR /app/apps/server
ENV NODE_ENV=production \
    HTTP_PORT=3000 \
    WEB_DIST_DIR=/app/apps/web/dist
RUN addgroup -S app && adduser -S app -G app
COPY --from=prod-deps /app/node_modules /app/node_modules
COPY --from=prod-deps /app/apps/server/node_modules ./node_modules
COPY --from=build /app/apps/server/package.json ./
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/web/dist /app/apps/web/dist
# The AI tick logger also copies its lines to logs/system-tick.log; they already reach stdout (and
# Docker's rotated logs), so the file copy is discarded instead of growing inside the container.
RUN mkdir logs && ln -s /dev/null logs/system-tick.log
USER app
EXPOSE 3000
# Liveness only: the server answers once migrations and the first-boot world generation are done.
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${HTTP_PORT}/api/v1/health" || exit 1
# Node runs directly (not scripts/start.mjs) so it receives Docker's stop signal and logs raw JSON.
CMD ["node", "--enable-source-maps", "dist/index.js"]
