/// <reference types="vite/client" />
/** The version in package.json */
declare const __APP_VERSION__: string;
interface ImportMetaEnv {
  /** Optional Audius API key, see src/data/audius.ts */
  readonly VITE_AUDIUS_API_KEY?: string;
  /** Turns on YouTube trending and search, see YOUTUBE-SETUP.md */
  readonly VITE_YOUTUBE_API_KEY?: string;
}
