import type { StopsProgress } from "../lib/stops";
import type { StopSource } from "../lib/types";
import { cn } from "../utils/cn";
import { LoadingStatus } from "./LoadingStatus";
import { MAP_CREDIT } from "./map/attribution";

/** Herkunft der Haltestellen: grün „Live: BVG“, gelb „Offline: …“. */
export function SourceLabel({
  source,
  asOf,
  className,
}: {
  source: StopSource | null;
  asOf: string | null;
  className?: string;
}) {
  return (
    <p
      className={cn("flex items-center gap-1.5 text-[10px] text-slate-400", className)}
      title={
        source === "bvg"
          ? undefined
          : "BVG-Schnittstelle nicht erreichbar – es werden Offline-Daten angezeigt"
      }
    >
      <span
        aria-hidden
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          source === "bvg" ? "bg-emerald-500" : "bg-amber-400",
        )}
      />
      {source === "bvg"
        ? "Live: BVG"
        : source === "vbb"
          ? `Offline: VBB-Fahrplan${asOf ? `, Stand ${new Date(asOf).toLocaleDateString("de-DE")}` : ""}`
          : "Offline: OpenStreetMap"}
    </p>
  );
}

export function ErrorBox({ children }: { children: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
    >
      {children}
    </div>
  );
}

export function EmptyState({ pickVerb }: { pickVerb: "klicken" | "tippen" }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
      <p className="text-3xl" aria-hidden>
        🗺️
      </p>
      <p className="mt-2 text-sm font-medium text-slate-700">
        Adresse eingeben oder auf die Karte {pickVerb}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Du erhältst alle U-Bahn-, S-Bahn-, Tram- und Bushaltestellen in der Nähe – inklusive
        Fußweg-Route und Live-Abfahrten.
      </p>
    </div>
  );
}

export function LoadingSkeleton({
  progress,
  statusKey,
}: {
  progress: StopsProgress | null;
  statusKey: string;
}) {
  return (
    <div className="space-y-2">
      <LoadingStatus key={statusKey} progress={progress} />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-[72px] animate-pulse rounded-xl bg-slate-100" />
      ))}
    </div>
  );
}

export const CREDITS =
  `Karten © ${MAP_CREDIT} · Haltestellen: VBB (CC BY 4.0) · Geocoding: Nominatim, Photon · Routing: OSRM · Abfahrten: BVG/VBB über transport.rest`;
