import type { Stop } from "../lib/types";
import { PRODUCT_META, PRODUCT_ORDER, formatDistance, walkMinutes } from "../lib/products";
import { cn } from "../utils/cn";

function ProductBadges({ stop }: { stop: Stop }) {
  const sorted = PRODUCT_ORDER.filter((p) => stop.products.includes(p));
  return (
    <div className="flex flex-wrap gap-1">
      {sorted.map((p) => (
        <span
          key={p}
          className="rounded px-1.5 py-[2px] text-[10px] font-bold tracking-wide text-white"
          style={{ backgroundColor: PRODUCT_META[p].color }}
        >
          {PRODUCT_META[p].short}
        </span>
      ))}
    </div>
  );
}

export default function StopList({
  stops,
  selected,
  onSelect,
}: {
  stops: Stop[];
  selected: Stop | null;
  onSelect: (s: Stop) => void;
}) {
  return (
    <ul className="space-y-2">
      {stops.map((stop, i) => {
        const active = selected?.id === stop.id;
        return (
          <li key={stop.id}>
            <button
              onClick={() => onSelect(stop)}
              aria-pressed={active}
              data-stop-id={stop.id}
              className={cn(
                "group w-full rounded-xl border p-3 text-left transition",
                active
                  ? "border-blue-500 bg-blue-50/80 shadow-sm ring-1 ring-blue-200"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50",
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    "mt-[2px] flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                    active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500",
                  )}
                >
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[15px] font-semibold text-slate-900">
                      {stop.name}
                    </p>
                    <span className="shrink-0 text-xs font-medium text-slate-500">
                      {formatDistance(stop.distance)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <ProductBadges stop={stop} />
                    <span className="text-[11px] text-slate-400">
                      ≈ {walkMinutes(stop.distance)} Min zu Fuß
                    </span>
                  </div>
                  {stop.lines.length > 0 && (
                    <p className="mt-1.5 truncate text-[11px] text-slate-500">
                      Linien: {stop.lines.join(", ")}
                    </p>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
