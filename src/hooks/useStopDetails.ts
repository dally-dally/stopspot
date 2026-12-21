import { useEffect, useState } from "react";
import { getDepartures, hasLiveDepartures } from "../lib/departures";
import { isAbortError } from "../lib/http";
import { getWalkingRoute } from "../lib/routing";
import type { Departure, Place, Route, Stop } from "../lib/types";

const DEPARTURE_REFRESH_MS = 30_000;

interface RouteResult {
  originId: string;
  stopId: string;
  route: Route;
}

interface DepartureResult {
  stopId: string;
  departures: Departure[];
  error: string | null;
  /** Letzte Aktualisierung fehlgeschlagen, departures sind älter */
  stale: boolean;
}

export function useStopDetails(origin: Place | null, selected: Stop | null) {
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [departureResult, setDepartureResult] = useState<DepartureResult | null>(null);

  useEffect(() => {
    if (!origin || !selected) return;
    const ctrl = new AbortController();
    getWalkingRoute(origin, selected, ctrl.signal)
      .then((route) => setRouteResult({ originId: origin.id, stopId: selected.id, route }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [origin, selected]);

  useEffect(() => {
    if (!selected) return;
    const stopId = selected.id;
    if (!hasLiveDepartures(stopId)) return;

    let ctrl = new AbortController();
    const load = () => {
      ctrl = new AbortController();
      getDepartures(stopId, ctrl.signal)
        .then((departures) => setDepartureResult({ stopId, departures, error: null, stale: false }))
        .catch((e) => {
          if (isAbortError(e)) return;
          // Bei einem fehlgeschlagenen Refresh die letzten Daten stehen lassen
          setDepartureResult((prev) =>
            prev?.stopId === stopId && !prev.error
              ? { ...prev, stale: true }
              : {
                  stopId,
                  departures: [],
                  error: "Live-Abfahrten derzeit nicht verfügbar.",
                  stale: false,
                },
          );
        });
    };
    load();
    const timer = setInterval(() => {
      ctrl.abort();
      load();
    }, DEPARTURE_REFRESH_MS);
    return () => {
      clearInterval(timer);
      ctrl.abort();
    };
  }, [selected]);

  // Bis die neue Route da ist, bleibt die vorige (gleicher Startpunkt) sichtbar.
  const routeForOrigin =
    selected && origin && routeResult?.originId === origin.id ? routeResult : null;
  const live = !!selected && hasLiveDepartures(selected.id);
  const departuresAreCurrent = live && departureResult?.stopId === selected.id;

  return {
    route: routeForOrigin?.route ?? null,
    loadingRoute: !!selected && routeForOrigin?.stopId !== selected.id,
    departures: departuresAreCurrent ? departureResult.departures : [],
    departuresStale: departuresAreCurrent && departureResult.stale,
    loadingDepartures: live && !departuresAreCurrent,
    departureError:
      selected && !live
        ? "Für diese Haltestelle sind keine Live-Abfahrten verfügbar."
        : departuresAreCurrent
          ? departureResult.error
          : null,
  };
}
