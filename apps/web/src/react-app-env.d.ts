/// <reference types="vite/client" />

/** Id of this build (vite.config.ts): the deployed commit or the build time; `dist/version.json` holds the same. */
declare const __EONEOM_BUILD_ID__: string

interface ImportMetaEnv {
  /** Server origin (slice 062), e.g. `https://eoneom.example`; defaults to localhost:3000 in dev, the page origin in builds. */
  readonly VITE_API_URL?: string
}
