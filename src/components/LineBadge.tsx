import { lineStyle } from "../lib/products";
import type { Departure } from "../lib/types";
import { cn } from "../utils/cn";

/** Line name on its color. */
export default function LineBadge({
  departure,
  className,
}: {
  departure: Pick<Departure, "line" | "product">;
  className?: string;
}) {
  return (
    <span
      className={cn("shrink-0 rounded px-2 py-1 text-xs font-bold", className)}
      style={lineStyle(departure.line, departure.product)}
    >
      {departure.line}
    </span>
  );
}
