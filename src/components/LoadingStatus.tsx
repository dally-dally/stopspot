import { useEffect, useState } from "react";
import type { StopsProgress } from "../lib/stops";

const MESSAGES: Record<StopsProgress | "start", string> = {
  start: "Suche Haltestellen in der Nähe…",
  "bvg-slow": "BVG antwortet langsam – frage parallel OpenStreetMap ab…",
  "bvg-down": "BVG-Daten nicht erreichbar – lade aus OpenStreetMap…",
  "osm-busy": "OpenStreetMap ist ausgelastet – neuer Versuch…",
};

/** Ab dieser Dauer wird die Wartezeit angezeigt. */
const SHOW_SECONDS_FROM = 2;

/** Mit `key` pro Suche einbinden, damit der Sekundenzähler neu startet. */
export function LoadingStatus({ progress }: { progress: StopsProgress | null }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-blue-800"
    >
      <span
        aria-hidden
        className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600"
      />
      <span className="min-w-0 flex-1">{MESSAGES[progress ?? "start"]}</span>
      {seconds >= SHOW_SECONDS_FROM && (
        <span className="shrink-0 tabular-nums text-blue-500">{seconds} s</span>
      )}
    </div>
  );
}

/** Dünner, durchlaufender Balken am oberen Kartenrand. */
export function MapLoadingBar() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-[1001] h-1 overflow-hidden bg-blue-100/70"
    >
      <div className="h-full w-1/3 rounded-full bg-blue-600 [animation:loadingBar_1.2s_ease-in-out_infinite]" />
    </div>
  );
}
