import { PRODUCT_META } from "../lib/products";
import type { Product } from "../lib/types";
import { cn } from "../utils/cn";

/** Toggle buttons for the products, shared by the filter panel and the departures. */
export default function ProductFilter({
  available,
  filters,
  onToggle,
  onReset,
  className,
}: {
  available: Product[];
  filters: Product[];
  onToggle: (p: Product) => void;
  onReset: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="group" aria-label="Verkehrsmittel">
      {available.map((p) => {
        const on = filters.includes(p);
        return (
          <button
            type="button"
            key={p}
            onClick={() => onToggle(p)}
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
          type="button"
          onClick={onReset}
          className="rounded-full px-2 py-1 text-[11px] text-slate-400 underline-offset-2 hover:underline max-lg:min-h-11 max-lg:px-3 max-lg:text-xs"
        >
          zurücksetzen
        </button>
      )}
    </div>
  );
}
