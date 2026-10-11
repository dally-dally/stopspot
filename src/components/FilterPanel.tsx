import { PRODUCT_META } from "../lib/products";
import type { Product } from "../lib/types";
import { cn } from "../utils/cn";

export const RADII = [400, 800, 1500, 3000];

export default function FilterPanel({
  radius,
  onRadius,
  available,
  filters,
  onToggleFilter,
  onResetFilters,
}: {
  radius: number;
  onRadius: (r: number) => void;
  available: Product[];
  filters: Product[];
  onToggleFilter: (p: Product) => void;
  onResetFilters: () => void;
}) {
  return (
    <div className="border-b border-slate-100 px-5 py-3">
      <div className="flex items-center justify-between">
        <span
          id="radius-label"
          className="text-[11px] font-semibold uppercase tracking-wide text-slate-400"
        >
          Umkreis
        </span>
        <div className="flex gap-1" role="group" aria-labelledby="radius-label">
          {RADII.map((r) => (
            <button
              key={r}
              onClick={() => onRadius(r)}
              aria-pressed={radius === r}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition max-lg:min-h-11 max-lg:min-w-12 max-lg:px-2 max-lg:text-xs",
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
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Verkehrsmittel">
          {available.map((p) => {
            const on = filters.includes(p);
            return (
              <button
                key={p}
                onClick={() => onToggleFilter(p)}
                aria-pressed={on}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition max-lg:min-h-11 max-lg:px-3.5 max-lg:text-xs",
                  on
                    ? "border-transparent text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                )}
                style={on ? { backgroundColor: PRODUCT_META[p].color } : undefined}
              >
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: on ? "#fff" : PRODUCT_META[p].color }}
                />
                {PRODUCT_META[p].label}
              </button>
            );
          })}
          {filters.length > 0 && (
            <button
              onClick={onResetFilters}
              className="rounded-full px-2 py-1 text-[11px] text-slate-400 underline-offset-2 hover:underline max-lg:min-h-11 max-lg:px-3 max-lg:text-xs"
            >
              zurücksetzen
            </button>
          )}
        </div>
      )}
    </div>
  );
}
