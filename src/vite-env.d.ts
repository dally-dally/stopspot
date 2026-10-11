/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API-Key für die CARTO-Basemaps (https://carto.com/basemaps/apikey) */
  readonly VITE_MAP_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
