/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Server origin (slice 062), e.g. `https://eoneom.example`; defaults to localhost:3000 in dev, the page origin in builds. */
  readonly VITE_API_URL?: string
}
