import { useCallback, useState } from "react";
import FilterPanel from "./components/FilterPanel";
import { MapLoadingBar } from "./components/LoadingStatus";
import MapView from "./components/MapView";
import MobileLayout from "./components/MobileLayout";
import { CREDITS, EmptyState, ErrorBox, LoadingSkeleton, SourceLabel } from "./components/Results";
import SearchBox from "./components/SearchBox";
import DetailView from "./components/DetailView";
import StopList from "./components/StopList";
import { useAddressSearch } from "./hooks/useAddressSearch";
import { DESKTOP_QUERY, PHONE_LANDSCAPE_QUERY, useMediaQuery } from "./hooks/useMediaQuery";
import { useNearbyStops } from "./hooks/useNearbyStops";
import { useStopDetails } from "./hooks/useStopDetails";
import { PRODUCT_META } from "./lib/products";
import { PRODUCTS, type Place, type Product, type Stop } from "./lib/types";

const EXAMPLES = [
  "Alexanderplatz 1",
  "Bergmannstraße 5, Kreuzberg",
  "Schlossstraße 34, Steglitz",
  "Kastanienallee 12",
];

export default function App() {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const isPhoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [radius, setRadius] = useState(800);
  const [filters, setFilters] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Stop | null>(null);
  // Errors from address search/geolocation; errors while loading stops come from the hook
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
  const details = useStopDetails(origin, selected, filters);

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => search.pickPoint({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setInputError("Standort konnte nicht ermittelt werden."),
    );
  };

  const toggleFilter = (p: Product) =>
    setFilters((f) => (f.includes(p) ? f.filter((x) => x !== p) : [...f, p]));

  const resetFilters = () => setFilters([]);

  const { stops, source, asOf, loading: loadingStops, progress } = nearby;
  // Active filters stay visible even if there is no matching stop at the new location.
  const available = PRODUCTS.filter(
    (p) => filters.includes(p) || stops.some((s) => s.products.includes(p)),
  );
  const visibleStops = filters.length
    ? stops.filter((s) => s.products.some((p) => filters.includes(p)))
    : stops;
  // The selected stop stays on the map even if the filter excludes it.
  const mapStops =
    selected && !visibleStops.some((s) => s.id === selected.id)
      ? [...visibleStops, selected]
      : visibleStops;
  const filterHint =
    !loadingStops && stops.length > 0 && visibleStops.length === 0
      ? `Keine Haltestelle für ${filters.map((p) => PRODUCT_META[p].label).join(", ")} im Umkreis. Filter zurücksetzen oder Umkreis vergrößern.`
      : null;
  const error = inputError ?? nearby.error ?? filterHint;

  const filterPanel = (
    <FilterPanel
      radius={radius}
      onRadius={changeRadius}
      available={available}
      filters={filters}
      onToggleFilter={toggleFilter}
      onResetFilters={resetFilters}
    />
  );

  if (!isDesktop) {
    return (
      <MobileLayout
        landscape={isPhoneLandscape}
        search={search}
        origin={origin}
        radius={radius}
        stops={mapStops}
        selected={selected}
        onSelect={setSelected}
        details={details}
        filters={filters}
        onToggleFilter={toggleFilter}
        onResetFilters={resetFilters}
        error={error}
        loading={loadingStops}
        progress={progress}
        source={source}
        asOf={asOf}
        filterPanel={filterPanel}
        onPick={search.pickPoint}
        onLocate={locateMe}
        examples={EXAMPLES}
      />
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-slate-100 lg:flex-row">
      {/* Desktop layout (from lg up); below that, MobileLayout renders */}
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

        {filterPanel}

        {/* Results */}
        <div data-scroll className="space-y-3 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {selected && (
            <DetailView
              key={selected.id}
              stop={selected}
              {...details}
              filters={filters}
              onResetFilters={resetFilters}
              onClose={() => setSelected(null)}
            />
          )}

          {error && <ErrorBox>{error}</ErrorBox>}

          {!origin && !loadingStops && <EmptyState pickVerb="klicken" />}

          {loadingStops && (
            <LoadingSkeleton progress={progress} statusKey={`${origin?.id}|${radius}`} />
          )}

          {!loadingStops && visibleStops.length > 0 && (
            <>
              <div className="flex items-center justify-between px-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {visibleStops.length} Haltestellen
                </p>
                <SourceLabel source={source} asOf={asOf} />
              </div>
              <StopList stops={visibleStops} selected={selected} onSelect={setSelected} />
            </>
          )}
        </div>

        <footer className="border-t border-slate-100 px-5 py-2 text-[10px] leading-relaxed text-slate-400">
          {CREDITS}
        </footer>
      </aside>

      {/* Map */}
      <main className="relative h-[52dvh] min-h-[320px] shrink-0 lg:h-full lg:flex-1">
        <MapView
          origin={origin}
          stops={mapStops}
          selected={selected}
          route={details.route}
          line={details.line}
          radius={radius}
          onSelect={setSelected}
          onPick={search.pickPoint}
        />
        {loadingStops && <MapLoadingBar />}
        {!details.line?.trip && (
          <div className="pointer-events-none absolute left-3 top-3 z-[1000] rounded-xl bg-white/90 px-3 py-2 text-[11px] font-medium text-slate-600 shadow-md backdrop-blur">
            Tipp: Klick auf die Karte setzt den Startpunkt
          </div>
        )}
      </main>
    </div>
  );
}
