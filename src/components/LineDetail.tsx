import { useState } from "react";
import type { LineView } from "../hooks/useLine";
import { shortDestination } from "../lib/departures";
import { lineStyle } from "../lib/products";
import { cn } from "../utils/cn";

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "–";

/** All stops of one trip. The stops before boarding are collapsed. */
export default function LineDetail({
  view,
  onClose,
}: {
  view: LineView;
  onClose: () => void;
}) {
  const [showEarlier, setShowEarlier] = useState(false);
  const { departure, trip, boarding, color, error } = view;
  const stops = trip?.stops ?? [];
  const first = showEarlier ? 0 : boarding;

  return (
    <section
      aria-label={`Linienverlauf ${departure.line}`}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex items-center gap-3 border-b border-slate-100 p-4 max-lg:hidden">
        <span
          className="shrink-0 rounded px-2 py-1 text-xs font-bold"
          style={lineStyle(departure.line, departure.product)}
        >
          {departure.line}
        </span>
        <p className="min-w-0 flex-1 text-[15px] font-semibold text-slate-900">
          {departure.direction}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 max-lg:min-h-11 max-lg:px-3"
        >
          ‹ Abfahrten
        </button>
      </div>

      <div className="p-4">
        {departure.cancelled && (
          <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            Diese Fahrt fällt aus.
          </p>
        )}
        {error && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">{error}</p>}
        {!error && !trip && <p className="text-xs text-slate-400">Linienverlauf lädt…</p>}

        {boarding > 0 && (
          <button
            type="button"
            onClick={() => setShowEarlier((v) => !v)}
            aria-expanded={showEarlier}
            className="mb-2 rounded-md py-1 text-xs font-medium text-blue-700 hover:underline max-lg:min-h-11"
          >
            {showEarlier
              ? "Frühere Halte ausblenden"
              : boarding === 1
                ? "1 Halt davor anzeigen"
                : `${boarding} Halte davor anzeigen`}
          </button>
        )}

        <ol>
          {stops.slice(first).map((stop, i) => {
            const index = first + i;
            const passed = index < boarding;
            const here = index === boarding;
            return (
              <li
                key={index}
                aria-current={here ? "location" : undefined}
                className="flex items-stretch gap-3 text-sm"
              >
                {/* Line with one dot per stop */}
                <span aria-hidden className="relative flex w-4 shrink-0 justify-center">
                  <span
                    className={cn(
                      "absolute w-1",
                      index === 0 ? "top-1/2" : "top-0",
                      index === stops.length - 1 ? "bottom-1/2" : "bottom-0",
                      passed && "opacity-30",
                    )}
                    style={{ backgroundColor: color }}
                  />
                  <span
                    className={cn(
                      "relative self-center rounded-full border-2 bg-white",
                      here ? "h-4 w-4 border-4" : "h-2.5 w-2.5",
                      passed && "opacity-40",
                    )}
                    style={{ borderColor: color }}
                  />
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 py-1.5",
                    passed ? "text-slate-400" : "text-slate-800",
                    here && "font-semibold",
                    stop.cancelled && "line-through",
                  )}
                >
                  {shortDestination(stop.name)}
                  {stop.cancelled && <span className="sr-only"> (entfällt)</span>}
                </span>
                <span
                  className={cn(
                    "shrink-0 self-center text-xs tabular-nums",
                    passed ? "text-slate-400" : "text-slate-600",
                    stop.cancelled && "line-through",
                  )}
                >
                  {/* When boarding, the departure counts, not the arrival */}
                  {clock(here ? (departure.when ?? departure.plannedWhen) : stop.when)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
