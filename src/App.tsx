import { useCallback, useEffect, useRef, useState } from "react";
import MapView from "./components/MapView";
import StopList from "./components/StopList";
import StopDetail from "./components/StopDetail";
import {
  findStops,
  geocode,
  getDepartures,
  getWalkingRoute,
  reverseGeocode,
  type Departure,
  type GeoPoint,
  type Place,
  type Product,
  type Route,
  type Stop,
} from "./lib/api";
import { PRODUCT_META, PRODUCT_ORDER } from "./lib/products";
import { cn } from "./utils/cn";

const RADII = [400, 800, 1500, 3000];
const EXAMPLES = [
  "Alexanderplatz 1",
  "Bergmannstraße 5, Kreuzberg",
  "Schlossstraße 34, Steglitz",
  "Kastanienallee 12",
];

export default function App() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [openSuggest, setOpenSuggest] = useState(false);
  const [searching, setSearching] = useState(false);

  const [origin, setOrigin] = useState<Place | null>(null);
  const [radius, setRadius] = useState(800);
  const [stops, setStops] = useState<Stop[]>([]);
  const [source, setSource] = useState<"bvg" | "osm" | null>(null);
  const [loadingStops, setLoadingStops] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filters, setFilters] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Stop | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [loadingDepartures, setLoadingDepartures] = useState(false);
  const [departureError, setDepartureError] = useState<string | null>(null);

  const skipSuggest = useRef(false);
  const searchBoxRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node))
        setOpenSuggest(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* ------------------------------------------------- Adress-Autovervollst. */
  useEffect(() => {
    if (skipSuggest.current) {
      skipSuggest.current = false;
      return;
    }
    if (query.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setSearching(true);
        const res = await geocode(query.trim());
        setSuggestions(res);
        setOpenSuggest(true);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [query]);

  /* ------------------------------------------------------ Haltestellensuche */
  useEffect(() => {
    if (!origin) return;
    let cancelled = false;
    setLoadingStops(true);
    setError(null);
    setSelected(null);
    setRoute(null);
    findStops(origin, radius)
      .then(({ stops, source }) => {
        if (cancelled) return;
        setStops(stops);
        setSource(source);
        if (stops.length === 0)
          setError("Keine Haltestellen im gewählten Umkreis gefunden. Radius vergrößern?");
      })
      .catch(() => {
        if (!cancelled) {
          setStops([]);
          setError("Haltestellen konnten nicht geladen werden. Bitte erneut versuchen.");
        }
      })
      .finally(() => !cancelled && setLoadingStops(false));
    return () => {
      cancelled = true;
    };
  }, [origin, radius]);

  /* ----------------------------------------------- Route + Abfahrten laden */
  useEffect(() => {
    if (!origin || !selected) return;
    let cancelled = false;

    setLoadingRoute(true);
    getWalkingRoute(origin, selected)
      .then((r) => !cancelled && setRoute(r))
      .finally(() => !cancelled && setLoadingRoute(false));

    setLoadingDepartures(true);
    setDepartureError(null);
    setDepartures([]);
    getDepartures(selected.id)
      .then((d) => {
        if (cancelled) return;
        if (d.length === 0 && selected.id.startsWith("osm-"))
          setDepartureError("Für diese Haltestelle sind keine Live-Abfahrten verfügbar.");
        setDepartures(d);
      })
      .catch(() => !cancelled && setDepartureError("Live-Abfahrten derzeit nicht verfügbar."))
      .finally(() => !cancelled && setLoadingDepartures(false));

    return () => {
      cancelled = true;
    };
  }, [origin, selected]);

  const choosePlace = (p: Place) => {
    skipSuggest.current = true;
    setQuery(p.short);
    setOpenSuggest(false);
    setSuggestions([]);
    setOrigin(p);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = suggestions.length ? suggestions : await geocode(query.trim());
      if (res.length) choosePlace(res[0]);
      else setError("Adresse in Berlin nicht gefunden.");
    } catch {
      setError("Adresssuche nicht erreichbar.");
    } finally {
      setSearching(false);
    }
  };

  const pickOnMap = useCallback(async (p: GeoPoint) => {
    const place = await reverseGeocode(p);
    skipSuggest.current = true;
    setQuery(place.short);
    setOpenSuggest(false);
    setOrigin(place);
  }, []);

  const runSearch = async (text: string) => {
    skipSuggest.current = true;
    setQuery(text);
    setSearching(true);
    setError(null);
    try {
      const res = await geocode(text);
      if (res.length) choosePlace(res[0]);
      else setError("Adresse in Berlin nicht gefunden.");
    } catch {
      setError("Adresssuche nicht erreichbar.");
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => pickOnMap({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setError("Standort konnte nicht ermittelt werden."),
    );
  };

  const toggleFilter = (p: Product) =>
    setFilters((f) => (f.includes(p) ? f.filter((x) => x !== p) : [...f, p]));

  const available = PRODUCT_ORDER.filter((p) => stops.some((s) => s.products.includes(p)));
  const visibleStops = filters.length
    ? stops.filter((s) => s.products.some((p) => filters.includes(p)))
    : stops;

  return (
    <div className="flex h-screen flex-col bg-slate-100 lg:flex-row">
      {/* Sidebar */}
      <aside className="z-[1100] flex w-full shrink-0 flex-col border-slate-200 bg-white shadow-xl lg:h-full lg:w-[420px] lg:border-r">
        <header className="border-b border-slate-100 p-5 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg shadow-lg shadow-blue-200">
              🚇
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                ÖPNV-Finder Berlin
              </h1>
              <p className="text-xs text-slate-500">
                Adresse eingeben – nächste Bus- &amp; Bahnhaltestellen mit Fußweg
              </p>
            </div>
          </div>

          <form ref={searchBoxRef} onSubmit={submit} className="relative mt-4">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-blue-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100">
              <span className="text-slate-400">🔍</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => suggestions.length && setOpenSuggest(true)}
                placeholder="z. B. Torstraße 1, Berlin"
                className="w-full bg-transparent py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
              {searching && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
              )}
              <button
                type="submit"
                className="my-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                Suchen
              </button>
            </div>

            {openSuggest && suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-[1200] mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => choosePlace(s)}
                      className="block w-full px-3 py-2 text-left transition hover:bg-slate-50"
                    >
                      <p className="truncate text-sm font-medium text-slate-800">{s.short}</p>
                      <p className="truncate text-[11px] text-slate-400">{s.label}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              onClick={useMyLocation}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-700"
            >
              📍 Mein Standort
            </button>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => runSearch(ex)}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 transition hover:bg-slate-200"
              >
                {ex}
              </button>
            ))}
          </div>
        </header>

        {/* Radius + Filter */}
        <div className="border-b border-slate-100 px-5 py-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Umkreis
            </span>
            <div className="flex gap-1">
              {RADII.map((r) => (
                <button
                  key={r}
                  onClick={() => setRadius(r)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition",
                    radius === r
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  {r < 1000 ? `${r} m` : `${r / 1000} km`}
                </button>
              ))}
            </div>
          </div>

          {available.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {available.map((p) => {
                const on = filters.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => toggleFilter(p)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                      on
                        ? "border-transparent text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                    )}
                    style={on ? { backgroundColor: PRODUCT_META[p].color } : undefined}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: on ? "#fff" : PRODUCT_META[p].color }}
                    />
                    {PRODUCT_META[p].label}
                  </button>
                );
              })}
              {filters.length > 0 && (
                <button
                  onClick={() => setFilters([])}
                  className="rounded-full px-2 py-1 text-[11px] text-slate-400 underline-offset-2 hover:underline"
                >
                  zurücksetzen
                </button>
              )}
            </div>
          )}
        </div>

        {/* Ergebnisse */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {selected && (
            <StopDetail
              stop={selected}
              route={route}
              loadingRoute={loadingRoute}
              departures={departures}
              loadingDepartures={loadingDepartures}
              departureError={departureError}
              onClose={() => {
                setSelected(null);
                setRoute(null);
              }}
            />
          )}

          {error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {error}
            </div>
          )}

          {!origin && !loadingStops && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <p className="text-3xl">🗺️</p>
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
                <p className="text-[10px] text-slate-400">
                  {source === "bvg" ? "Daten: BVG/VBB" : "Daten: OpenStreetMap"}
                </p>
              </div>
              <StopList stops={visibleStops} selected={selected} onSelect={setSelected} />
            </>
          )}
        </div>

        <footer className="border-t border-slate-100 px-5 py-2 text-[10px] leading-relaxed text-slate-400">
          Karten © OpenStreetMap-Mitwirkende &amp; CARTO · Geocoding: Nominatim · Routing:
          OSRM · Abfahrten: v6.bvg.transport.rest
        </footer>
      </aside>

      {/* Karte */}
      <main className="relative h-[52vh] min-h-[320px] flex-1 lg:h-full">
        <MapView
          origin={origin}
          stops={visibleStops}
          selected={selected}
          route={route}
          radius={radius}
          onSelect={setSelected}
          onPick={pickOnMap}
        />
        <div className="pointer-events-none absolute left-3 top-3 z-[1000] rounded-xl bg-white/90 px-3 py-2 text-[11px] font-medium text-slate-600 shadow-md backdrop-blur">
          Tipp: Klick auf die Karte setzt den Startpunkt
        </div>
      </main>
    </div>
  );
}
