import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { AddressSearch } from "../hooks/useAddressSearch";
import type { useStopDetails } from "../hooks/useStopDetails";
import { formatDuration, lineStyle, walkMinutes } from "../lib/products";
import type { StopsProgress } from "../lib/stops";
import type { GeoPoint, Place, Product, Stop, StopSource } from "../lib/types";
import { cn } from "../utils/cn";
import BottomSheet, { type Snap } from "./BottomSheet";
import { MapLoadingBar } from "./LoadingStatus";
import MapView, { MapAttribution } from "./MapView";
import { CREDITS, EmptyState, ErrorBox, LoadingSkeleton, SourceLabel } from "./Results";
import SearchBox from "./SearchBox";
import DetailView from "./DetailView";
import StopList from "./StopList";

type Details = ReturnType<typeof useStopDetails>;

interface Props {
  /** Phone in landscape: side panel instead of bottom sheet */
  landscape: boolean;
  search: AddressSearch;
  origin: Place | null;
  radius: number;
  stops: Stop[];
  selected: Stop | null;
  onSelect: (stop: Stop | null) => void;
  details: Details;
  filters: Product[];
  onToggleFilter: (p: Product) => void;
  onResetFilters: () => void;
  error: string | null;
  loading: boolean;
  progress: StopsProgress | null;
  source: StopSource | null;
  asOf: string | null;
  filterPanel: ReactNode;
  onPick: (p: GeoPoint) => void;
  onLocate: () => void;
  examples: string[];
}

/** Height/width of an element, updated on size changes. */
function useSize(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [size, setSize] = useState({ width: 0, bottom: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ width: Math.round(r.right), bottom: Math.round(r.bottom) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, active]);
  return size;
}

export default function MobileLayout(props: Props) {
  const { landscape, origin, selected, onSelect, details, stops, loading } = props;
  const [snap, setSnap] = useState<Snap>("half");
  const [heights, setHeights] = useState<Record<Snap, number>>({ peek: 0, half: 0, full: 0 });
  const scrollRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const topBar = useSize(topBarRef, !landscape);
  const panel = useSize(panelRef, landscape);

  // New origin → open the list halfway, so that both map and results are visible.
  // (State adjustment during render instead of an effect, avoids an intermediate frame.)
  const [prevOrigin, setPrevOrigin] = useState(origin);
  const listScroll = useRef(0);
  if (origin !== prevOrigin) {
    setPrevOrigin(origin);
    if (origin) setSnap(landscape ? "full" : "half");
  }

  const select = useCallback(
    (stop: Stop) => {
      if (!selected && scrollRef.current) listScroll.current = scrollRef.current.scrollTop;
      onSelect(stop);
      setSnap((s) => (s === "peek" ? (landscape ? "full" : "half") : s));
    },
    [selected, onSelect, landscape],
  );

  const returnFocus = useRef<string | null>(null);
  const back = useCallback(() => {
    returnFocus.current = selected?.id ?? null;
    onSelect(null);
  }, [selected, onSelect]);

  // Detail ↔ list: carry over scroll position and focus
  const shownId = selected?.id ?? null;
  const prevShown = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shownId === prevShown.current) return;
    const scroller = scrollRef.current;
    if (shownId) {
      if (scroller) scroller.scrollTop = 0;
      detailRef.current?.focus({ preventScroll: true });
    } else if (prevShown.current) {
      if (scroller) scroller.scrollTop = listScroll.current;
      if (returnFocus.current) {
        scroller
          ?.querySelector<HTMLElement>(`[data-stop-id="${CSS.escape(returnFocus.current)}"]`)
          ?.focus({ preventScroll: true });
      }
      returnFocus.current = null;
    }
    prevShown.current = shownId;
  }, [shownId]);

  // New origin: discard the old list position
  useEffect(() => {
    listScroll.current = 0;
  }, [origin]);

  // Opening a line → half height, so that the map with the line is visible
  const lineId = details.line?.departure.trip?.id ?? null;
  const [prevLineId, setPrevLineId] = useState(lineId);
  if (lineId !== prevLineId) {
    setPrevLineId(lineId);
    if (lineId) setSnap(landscape ? "full" : "half");
  }

  const insets = landscape ? { left: panel.width } : { bottom: heights[snap] };

  const summary = (
    <Summary
      {...props}
      onBack={back}
      // In landscape, the header doubles as the expand/collapse toggle
      landscapeToggle={
        landscape
          ? {
              expanded: snap !== "peek",
              onToggle: () => setSnap(snap === "peek" ? "full" : "peek"),
            }
          : undefined
      }
    />
  );

  const content = (
    <div
      className="pb-[calc(env(safe-area-inset-bottom)+16px)]"
      onKeyDown={(e) => {
        if (e.key === "Escape" && selected) {
          e.stopPropagation();
          back();
        }
      }}
    >
      {selected && (
        <div ref={detailRef} tabIndex={-1} className="p-4 pt-1 outline-none">
          <DetailView
            key={selected.id}
            stop={selected}
            {...details}
            filters={props.filters}
            onToggleFilter={props.onToggleFilter}
            onResetFilters={props.onResetFilters}
            onClose={back}
          />
        </div>
      )}
      {/* The list stays mounted to keep its scroll position */}
      <div hidden={!!selected}>
        <ListContent {...props} onSelect={select} />
      </div>
    </div>
  );

  const locateButton = (
    <button
      type="button"
      onClick={props.onLocate}
      aria-label="Mein Standort"
      className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-xl shadow-lg ring-1 ring-slate-900/5 transition active:scale-95 motion-reduce:transition-none"
    >
      <span aria-hidden>📍</span>
    </button>
  );

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-200">
      <div className="absolute inset-0">
        <MapView
          origin={origin}
          stops={stops}
          selected={selected}
          route={details.route}
          line={details.line}
          radius={props.radius}
          onSelect={select}
          onPick={props.onPick}
          insets={insets}
          touch
          showAttribution={landscape}
        />
      </div>
      {loading && <MapLoadingBar />}

      {landscape ? (
        <>
          <div
            ref={panelRef}
            className={cn(
              "fixed left-[max(8px,env(safe-area-inset-left))] top-[calc(env(safe-area-inset-top)+8px)] z-[1100] flex w-[min(360px,48vw)] flex-col overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-slate-900/5",
              snap !== "peek" && "bottom-[calc(env(safe-area-inset-bottom)+8px)]",
            )}
          >
            <div className="relative z-10 shrink-0 p-2 pb-0">
              <SearchBox search={props.search} variant="floating" className="mt-0" />
            </div>
            {summary}
            {snap !== "peek" && (
              <div
                ref={scrollRef}
                id="results-panel"
                data-scroll
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100"
              >
                {content}
              </div>
            )}
          </div>
          <div className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+28px)] right-[max(12px,env(safe-area-inset-right))] z-[1050]">
            {locateButton}
          </div>
        </>
      ) : (
        <>
          <div
            ref={topBarRef}
            className="pointer-events-none fixed inset-x-0 top-0 z-[1200] pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] pt-[calc(env(safe-area-inset-top)+8px)]"
          >
            <div className="pointer-events-auto">
              <SearchBox search={props.search} variant="floating" className="mt-0" />
            </div>
          </div>

          <BottomSheet
            snap={snap}
            onSnapChange={setSnap}
            topOffset={topBar.bottom + 8}
            label="Haltestellen"
            header={summary}
            scrollRef={scrollRef}
            onHeightsChange={setHeights}
            above={
              <div className="flex items-end justify-between gap-3 pb-3 pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))]">
                <MapAttribution className="pointer-events-auto rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] leading-tight text-slate-500 backdrop-blur [&_a]:text-slate-600" />
                {locateButton}
              </div>
            }
          >
            {content}
          </BottomSheet>
        </>
      )}
    </div>
  );
}

/** Header: the only part of the content visible in the collapsed state. */
function Summary({
  origin,
  radius,
  stops,
  selected,
  details,
  loading,
  error,
  source,
  asOf,
  onBack,
  landscapeToggle,
}: Props & {
  onBack: () => void;
  landscapeToggle?: { expanded: boolean; onToggle: () => void };
}) {
  let body: ReactNode;
  if (details.line) {
    const { departure } = details.line;
    body = (
      <>
        <button
          type="button"
          onClick={details.closeLine}
          aria-label="Zurück zu den Abfahrten"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl leading-none text-slate-500 transition hover:bg-slate-100 active:bg-slate-200"
        >
          <span aria-hidden>‹</span>
        </button>
        <span
          className="shrink-0 rounded px-2 py-1 text-xs font-bold"
          style={lineStyle(departure.line, departure.product)}
        >
          {departure.line}
        </span>
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-slate-900">
          {departure.direction}
        </p>
      </>
    );
  } else if (selected) {
    const walk = details.route
      ? formatDuration(details.route.duration)
      : `≈ ${walkMinutes(selected.distance)} Min`;
    body = (
      <>
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück zur Liste"
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl leading-none text-slate-500 transition hover:bg-slate-100 active:bg-slate-200"
        >
          <span aria-hidden>‹</span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-slate-900">{selected.name}</p>
          <p className="text-xs text-slate-500">
            {details.loadingRoute ? "Fußweg wird berechnet…" : `${walk} Fußweg`}
          </p>
        </div>
      </>
    );
  } else if (loading) {
    body = (
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-slate-900">Suche Haltestellen…</p>
        <p className="truncate text-xs text-slate-500">{origin?.short}</p>
      </div>
    );
  } else if (origin && stops.length) {
    body = (
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-slate-900">{stops.length} Haltestellen</p>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="shrink-0">
            im Umkreis von {radius < 1000 ? `${radius} m` : `${radius / 1000} km`}
          </span>
          <SourceLabel source={source} asOf={asOf} className="min-w-0 truncate text-[11px]" />
        </div>
      </div>
    );
  } else if (origin && error) {
    body = (
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-slate-900">Keine Haltestellen gefunden</p>
        <p className="truncate text-xs text-slate-500">{origin.short}</p>
      </div>
    );
  } else {
    body = (
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-slate-900">Haltestellen in der Nähe</p>
        <p className="truncate text-xs text-slate-500">U-, S-Bahn, Tram &amp; Bus mit Fußweg und Abfahrten</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-14 items-center gap-2 px-4 pb-3 pt-1">
      {body}
      {landscapeToggle && (
        <button
          type="button"
          onClick={landscapeToggle.onToggle}
          aria-expanded={landscapeToggle.expanded}
          aria-controls="results-panel"
          aria-label={landscapeToggle.expanded ? "Ergebnisse einklappen" : "Ergebnisse aufklappen"}
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
        >
          <span
            aria-hidden
            className={cn(
              "text-lg transition-transform motion-reduce:transition-none",
              landscapeToggle.expanded && "rotate-180",
            )}
          >
            ⌄
          </span>
        </button>
      )}
    </div>
  );
}

function ListContent({
  origin,
  radius,
  stops,
  selected,
  onSelect,
  error,
  loading,
  progress,
  source,
  asOf,
  filterPanel,
  onLocate,
  examples,
  search,
}: Omit<Props, "onSelect"> & { onSelect: (stop: Stop) => void }) {
  return (
    <>
      {!origin && (
        <div className="flex flex-wrap gap-2 px-4 pb-3" role="group" aria-label="Schnellauswahl">
          <button
            type="button"
            onClick={onLocate}
            className="min-h-11 rounded-full border border-slate-200 px-3.5 text-xs font-medium text-slate-700 transition active:bg-slate-100"
          >
            <span aria-hidden>📍</span> Mein Standort
          </button>
          {examples.map((ex) => (
            <button
              type="button"
              key={ex}
              onClick={() => search.runSearch(ex)}
              className="min-h-11 rounded-full bg-slate-100 px-3.5 text-xs text-slate-700 transition active:bg-slate-200"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {origin && filterPanel}

      <div className="space-y-3 p-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        {!origin && !loading && <EmptyState pickVerb="tippen" />}
        {loading && <LoadingSkeleton progress={progress} statusKey={`${origin?.id}|${radius}`} />}
        {!loading && stops.length > 0 && (
          <>
            <StopList stops={stops} selected={selected} onSelect={onSelect} />
            <div className="flex items-center justify-between px-1 pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {stops.length} Haltestellen
              </p>
              <SourceLabel source={source} asOf={asOf} />
            </div>
          </>
        )}
      </div>

      <p className="px-5 pt-2 text-[10px] leading-relaxed text-slate-400">{CREDITS}</p>
    </>
  );
}
