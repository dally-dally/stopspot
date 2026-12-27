import { useNow } from "../hooks/useNow";
import { usePinnedDestinations } from "../hooks/usePinnedDestinations";
import {
  departureTimes,
  groupByDestination,
  hasDeparted,
  hasLiveDepartures,
  nextDepartures,
  viaStop,
} from "../lib/departures";
import { pinnedFirst } from "../lib/pins";
import { PRODUCTS, type Departure, type Product, type Route, type Stop } from "../lib/types";
import {
  PRODUCT_META,
  formatDistance,
  formatDuration,
  lineStyle,
  primaryProduct,
} from "../lib/products";
import { cn } from "../utils/cn";
import ProductFilter from "./ProductFilter";

const CLOCK_TICK_MS = 10_000;
const DEPARTURES_PER_DESTINATION = 3;

export default function StopDetail({
  stop,
  route,
  loadingRoute,
  departures,
  departureProducts,
  departuresStale,
  loadingDepartures,
  departureError,
  filters,
  onToggleFilter,
  onResetFilters,
  onClose,
  onOpenLine,
}: {
  stop: Stop;
  route: Route | null;
  loadingRoute: boolean;
  departures: Departure[];
  departureProducts: Product[];
  departuresStale: boolean;
  loadingDepartures: boolean;
  departureError: string | null;
  /** Active product filters; departures then contains only these */
  filters: Product[];
  /** If set, filter buttons are shown here (mobile, where the filter panel is hidden) */
  onToggleFilter?: (p: Product) => void;
  onResetFilters: () => void;
  onClose: () => void;
  onOpenLine: (departure: Departure) => void;
}) {
  const meta = PRODUCT_META[primaryProduct(stop.products)];
  const now = useNow(CLOCK_TICK_MS);
  const upcoming = departures.filter((d) => !hasDeparted(d, now));
  const { pins, togglePin } = usePinnedDestinations();
  const groups = pinnedFirst(groupByDestination(upcoming, stop), pins);
  const filterLabel = filters.map((p) => PRODUCT_META[p].label).join(", ");
  // Active filters stay visible, so that they can be turned off even if the stop lacks them.
  const filterOptions = PRODUCTS.filter((p) =>
    [stop.products, departureProducts, filters].some((products) => products.includes(p)),
  );
  const showFilter = onToggleFilter && hasLiveDepartures(stop.id) && filterOptions.length > 1;

  return (
    <section
      aria-label={`Details zu ${stop.name}`}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-start gap-3 border-b border-slate-100 p-4">
        <div
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
          style={{ backgroundColor: meta.color }}
        >
          {meta.symbol}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-slate-900">{stop.name}</p>
          <p className="text-xs text-slate-500">
            {stop.products.map((p) => PRODUCT_META[p].label).join(" · ")}
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 max-lg:-mr-2 max-lg:-mt-2 max-lg:flex max-lg:h-11 max-lg:w-11 max-lg:items-center max-lg:justify-center max-lg:text-base"
          aria-label="Schließen"
        >
          ✕
        </button>
      </div>

      <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 bg-slate-50/60 text-center">
        <div className="px-2 py-3">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Fußweg</p>
          <p className="text-sm font-semibold text-slate-900">
            {loadingRoute ? "…" : route ? formatDistance(route.distance) : "–"}
          </p>
        </div>
        <div className="px-2 py-3">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Dauer</p>
          <p className="text-sm font-semibold text-slate-900">
            {loadingRoute ? "…" : route ? formatDuration(route.duration) : "–"}
          </p>
        </div>
        <div className="px-2 py-3">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Luftlinie</p>
          <p className="text-sm font-semibold text-slate-900">{formatDistance(stop.distance)}</p>
        </div>
      </div>

      {route?.fallback && (
        <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-[11px] text-amber-700">
          Routing-Dienst nicht erreichbar – Luftlinie wird angezeigt.
        </p>
      )}

      <div className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Nächste Abfahrten
          </h4>
          {loadingDepartures && <span className="text-[11px] text-slate-400">lädt…</span>}
        </div>

        {showFilter && (
          <ProductFilter
            className="mb-3"
            available={filterOptions}
            filters={filters}
            onToggle={onToggleFilter}
            onReset={onResetFilters}
          />
        )}

        {!showFilter && filters.length > 0 && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-blue-50 py-1 pl-3 pr-1 text-xs text-blue-900">
            <span className="min-w-0">Nur {filterLabel}</span>
            <button
              type="button"
              onClick={onResetFilters}
              className="shrink-0 rounded-md px-2 py-1 font-medium text-blue-700 transition hover:bg-blue-100 max-lg:min-h-11 max-lg:px-3"
            >
              Filter zurücksetzen <span aria-hidden>✕</span>
            </button>
          </div>
        )}

        {departureError && !loadingDepartures && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            {departureError}
          </p>
        )}

        {departuresStale && (
          <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {upcoming.length > 0
              ? "Aktualisierung fehlgeschlagen – Zeiten sind evtl. veraltet."
              : "Live-Abfahrten derzeit nicht verfügbar."}
          </p>
        )}

        {!departureError && !departuresStale && !loadingDepartures && upcoming.length === 0 && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Keine Abfahrten{filterLabel && ` für ${filterLabel}`} in den nächsten 45 Minuten gefunden.
          </p>
        )}

        {/* On mobile the sheet scrolls as a whole – no nested scroll area */}
        <div className="max-h-80 space-y-3 overflow-y-auto pr-1 max-lg:max-h-none max-lg:overflow-visible max-lg:pr-0">
          {groups.map((group) => (
            <div key={group.name}>
              <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                <h5 className="min-w-0 text-[11px] font-semibold text-slate-500">
                  {group.arrow && <span aria-hidden>{group.arrow} </span>}
                  {group.label}
                </h5>
                {group.name && (
                  <PinButton
                    label={group.label}
                    pinned={pins.includes(group.name)}
                    onToggle={() => togglePin(group.name)}
                  />
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {nextDepartures(group.departures, DEPARTURES_PER_DESTINATION).map((d, i) => {
                  const via = viaStop(d.direction);
                  const { clock, countdown } = departureTimes(d, now);
                  const row = (
                    <>
                        <span
                          className="w-12 shrink-0 truncate rounded px-1.5 py-[3px] text-center text-[11px] font-bold"
                          style={lineStyle(d.line, d.product)}
                        >
                          {d.line}
                        </span>
                        <span
                          className={cn(
                            "w-[4.5rem] shrink-0 text-xs tabular-nums",
                            d.cancelled ? "text-slate-400 line-through" : "text-slate-600",
                          )}
                        >
                          {clock}
                          {!d.cancelled && d.delay != null && d.delay > 0 && (
                            <span className="ml-1 text-rose-600">+{d.delay}</span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                          {d.cancelled && <span className="text-rose-600">fällt aus </span>}
                          {via && `via ${via}`}
                        </span>
                        <span className="shrink-0 text-right text-xs font-semibold tabular-nums text-slate-900">
                          {countdown}
                        </span>
                    </>
                  );
                  return (
                    <li key={i} className="text-sm">
                      {d.trip ? (
                        <button
                          type="button"
                          onClick={() => onOpenLine(d)}
                          title="Linienverlauf anzeigen"
                          className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-slate-100 active:bg-slate-200 max-lg:min-h-10"
                        >
                          {row}
                          <span aria-hidden className="shrink-0 text-base text-slate-500">
                            ›
                          </span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2.5 py-1.5 max-lg:min-h-10">{row}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PinButton({
  label,
  pinned,
  onToggle,
}: {
  label: string;
  pinned: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={pinned}
      aria-label={`${label} oben anpinnen`}
      title={pinned ? "Nicht mehr anpinnen" : "Oben anpinnen"}
      // On mobile, the negative margins keep the 44px tap area from stretching the heading.
      className={cn(
        "-my-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-sm leading-none transition max-lg:-my-3.5 max-lg:-mr-3 max-lg:h-11 max-lg:w-11 max-lg:text-lg",
        pinned ? "text-amber-500" : "text-slate-400 hover:text-amber-500",
      )}
    >
      <span aria-hidden>{pinned ? "★" : "☆"}</span>
    </button>
  );
}
