import type { Product } from "../lib/types";
import { cn } from "../utils/cn";
import ProductFilter from "./ProductFilter";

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
        <ProductFilter
          className="mt-3"
          available={available}
          filters={filters}
          onToggle={onToggleFilter}
          onReset={onResetFilters}
        />
      )}
    </div>
  );
}
