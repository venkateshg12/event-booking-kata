/// <reference types="vite/client" />

// The VITE_ variables the app reads (.env.example). Never secrets.
interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
