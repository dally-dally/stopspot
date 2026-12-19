// Kartennachweise; eigenes Modul, damit MapView sie anzeigen kann, ohne eine Karten-Bibliothek zu laden.

/**
 * Prototyp: MapLibre (Vektorkarte, OpenFreeMap) ist Standard, die bisherige Leaflet-Karte
 * zum Vergleich über ?map=leaflet erreichbar.
 */
export const MAP_ENGINE: "maplibre" | "leaflet" =
  new URLSearchParams(window.location.search).get("map") === "leaflet" ? "leaflet" : "maplibre";

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// CARTO liefert ohne Key nur ein „API KEY REQUIRED“-Platzhalterbild.
const CARTO_KEY = import.meta.env.VITE_MAP_API_KEY;
export const LEAFLET_TILES = CARTO_KEY
  ? {
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CARTO_KEY)}`,
      attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
      maxZoom: 20,
    }
  : {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    };

export const MAPLIBRE_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '&copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> ' +
  'Daten von <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** Kurzfassung für die Quellenzeile */
export const MAP_CREDIT =
  MAP_ENGINE === "leaflet"
    ? "OpenStreetMap-Mitwirkende & CARTO"
    : "OpenStreetMap-Mitwirkende, OpenMapTiles & OpenFreeMap";
