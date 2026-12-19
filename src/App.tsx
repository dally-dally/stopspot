import { useCallback, useRef, useState } from "react";
import FilterPanel from "./components/FilterPanel";
import { LoadingStatus, MapLoadingBar } from "./components/LoadingStatus";
import MapView from "./components/MapView";
import SearchBox from "./components/SearchBox";
import StopDetail from "./components/StopDetail";
import StopList from "./components/StopList";
import { useAddressSearch } from "./hooks/useAddressSearch";
import { useNearbyStops } from "./hooks/useNearbyStops";
import { useStopDetails } from "./hooks/useStopDetails";
import { reverseGeocode } from "./lib/geocoding";
import { PRODUCT_ORDER } from "./lib/products";
import type { GeoPoint, Place, Product, Stop } from "./lib/types";
import { cn } from "./utils/cn";

const EXAMPLES = [
  "Alexanderplatz 1",
  "Bergmannstraße 5, Kreuzberg",
  "Schlossstraße 34, Steglitz",
  "Kastanienallee 12",
];

export default function App() {
  const [origin, setOrigin] = useState<Place | null>(null);
  const [radius, setRadius] = useState(800);
  const [filters, setFilters] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Stop | null>(null);
  // Fehler aus Adresssuche/Standort; Fehler beim Laden der Haltestellen kommen aus dem Hook
  const [inputError, setInputError] = useState<string | null>(null);

  const changeOrigin = useCallback((place: Place) => {
    setOrigin(place);
    setSelected(null);
    setInputError(null);
  }, []);

  const changeRadius = (r: number) => {
    setRadius(r);
    setSelected(null);
    setInputError(null);
  };

  const search = useAddressSearch({ onPlace: changeOrigin, onError: setInputError });
  const nearby = useNearbyStops(origin, radius);
  const details = useStopDetails(origin, selected);

  // Bei schnellen Klicks auf die Karte gewinnt der letzte, nicht die langsamste Antwort.
  const pickSeq = useRef(0);
  const { showPlace } = search;
  const pickOnMap = useCallback(
    async (p: GeoPoint) => {
      const seq = ++pickSeq.current;
      const place = await reverseGeocode(p);
      if (seq !== pickSeq.current) return;
      showPlace(place);
      changeOrigin(place);
    },
    [showPlace, changeOrigin],
  );

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => pickOnMap({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setInputError("Standort konnte nicht ermittelt werden."),
    );
  };

  const toggleFilter = (p: Product) =>
    setFilters((f) => (f.includes(p) ? f.filter((x) => x !== p) : [...f, p]));

  const { stops, source, asOf, loading: loadingStops, progress } = nearby;
  const error = inputError ?? nearby.error;
  const available = PRODUCT_ORDER.filter((p) => stops.some((s) => s.products.includes(p)));
  const visibleStops = filters.length
    ? stops.filter((s) => s.products.some((p) => filters.includes(p)))
    : stops;

  return (
    <div className="flex h-dvh flex-col bg-slate-100 lg:flex-row">
      {/* Sidebar – auf Mobilgeräten scrollt sie als Ganzes, damit die Karte sichtbar bleibt */}
      <aside className="z-[1100] flex min-h-0 w-full flex-1 flex-col overflow-y-auto border-slate-200 bg-white shadow-xl lg:h-full lg:w-[420px] lg:flex-none lg:overflow-visible lg:border-r">
        <header className="border-b border-slate-100 p-5 pb-4">
          <div className="flex items-center gap-3">
            <div
              aria-hidden
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg shadow-lg shadow-blue-200"
            >
              🚇
            </div>
            <div>
              <h1 className="flex items-baseline gap-2 text-lg font-semibold tracking-tight text-slate-900">
                StopSpot
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tracking-normal text-slate-500">
                  Berlin
                </span>
              </h1>
              <p className="text-xs text-slate-500">
                Adresse eingeben – nächste Bus- &amp; Bahnhaltestellen mit Fußweg
              </p>
            </div>
          </div>

          <SearchBox search={search} />

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              onClick={locateMe}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-700"
            >
              <span aria-hidden>📍</span> Mein Standort
            </button>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => search.runSearch(ex)}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 transition hover:bg-slate-200"
              >
                {ex}
              </button>
            ))}
          </div>
        </header>

        <FilterPanel
          radius={radius}
          onRadius={changeRadius}
          available={available}
          filters={filters}
          onToggleFilter={toggleFilter}
          onResetFilters={() => setFilters([])}
        />

        {/* Ergebnisse */}
        <div className="space-y-3 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {selected && (
            <StopDetail stop={selected} {...details} onClose={() => setSelected(null)} />
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
            >
              {error}
            </div>
          )}

          {!origin && !loadingStops && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <p className="text-3xl" aria-hidden>
                🗺️
              </p>
              <p className="mt-2 text-sm font-medium text-slate-700">
                Adresse eingeben oder auf die Karte klicken
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Du erhältst alle U-Bahn-, S-Bahn-, Tram- und Bushaltestellen in der Nähe –
                inklusive Fußweg-Route und Live-Abfahrten.
              </p>
            </div>
          )}

          {loadingStops && (
            <div className="space-y-2">
              <LoadingStatus key={`${origin?.id}|${radius}`} progress={progress} />
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          )}

          {!loadingStops && visibleStops.length > 0 && (
            <>
              <div className="flex items-center justify-between px-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {visibleStops.length} Haltestellen
                </p>
                <p
                  className="flex items-center gap-1.5 text-[10px] text-slate-400"
                  title={
                    source === "bvg"
                      ? undefined
                      : "BVG-Schnittstelle nicht erreichbar – es werden Offline-Daten angezeigt"
                  }
                >
                  <span
                    aria-hidden
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      source === "bvg" ? "bg-emerald-500" : "bg-amber-400",
                    )}
                  />
                  {source === "bvg"
                    ? "Live: BVG"
                    : source === "vbb"
                      ? `Offline: VBB-Fahrplan${asOf ? `, Stand ${new Date(asOf).toLocaleDateString("de-DE")}` : ""}`
                      : "Offline: OpenStreetMap"}
                </p>
              </div>
              <StopList stops={visibleStops} selected={selected} onSelect={setSelected} />
            </>
          )}
        </div>

        <footer className="border-t border-slate-100 px-5 py-2 text-[10px] leading-relaxed text-slate-400">
          Karten © OpenStreetMap-Mitwirkende &amp; CARTO · Haltestellen: VBB (CC BY 4.0) ·
          Geocoding: Nominatim, Photon · Routing: OSRM · Abfahrten: v6.bvg.transport.rest
        </footer>
      </aside>

      {/* Karte */}
      <main className="relative h-[52dvh] min-h-[320px] shrink-0 lg:h-full lg:flex-1">
        <MapView
          origin={origin}
          stops={visibleStops}
          selected={selected}
          route={details.route}
          radius={radius}
          onSelect={setSelected}
          onPick={pickOnMap}
        />
        {loadingStops && <MapLoadingBar />}
        <div className="pointer-events-none absolute left-3 top-3 z-[1000] rounded-xl bg-white/90 px-3 py-2 text-[11px] font-medium text-slate-600 shadow-md backdrop-blur">
          Tipp: Klick auf die Karte setzt den Startpunkt
        </div>
      </main>
    </div>
  );
}
