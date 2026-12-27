import { useEffect, useState } from "react";
import { getDepartures, hasLiveDepartures } from "../lib/departures";
import { isAbortError } from "../lib/http";
import { getWalkingRoute } from "../lib/routing";
import type { Departure, Place, Product, Route, Stop } from "../lib/types";

const DEPARTURE_REFRESH_MS = 30_000;

interface RouteResult {
  originId: string;
  stopId: string;
  route: Route;
}

interface DepartureResult {
  /** Haltestelle und Filter, für die geladen wurde */
  key: string;
  departures: Departure[];
  error: string | null;
  /** Letzte Aktualisierung fehlgeschlagen, departures sind älter */
  stale: boolean;
}

const departureKey = (stopId: string, filters: Product[]) => `${stopId}|${filters.join()}`;

export function useStopDetails(origin: Place | null, selected: Stop | null, filters: Product[]) {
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
    const key = departureKey(stopId, filters);

    let ctrl = new AbortController();
    const load = () => {
      ctrl = new AbortController();
      getDepartures(stopId, ctrl.signal, filters)
        .then((departures) => setDepartureResult({ key, departures, error: null, stale: false }))
        .catch((e) => {
          if (isAbortError(e)) return;
          // Bei einem fehlgeschlagenen Refresh die letzten Daten stehen lassen
          setDepartureResult((prev) =>
            prev?.key === key && !prev.error
              ? { ...prev, stale: true }
              : {
                  key,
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
  }, [selected, filters]);

  // Bis die neue Route da ist, bleibt die vorige (gleicher Startpunkt) sichtbar.
  const routeForOrigin =
    selected && origin && routeResult?.originId === origin.id ? routeResult : null;
  const live = !!selected && hasLiveDepartures(selected.id);
  const departuresAreCurrent = live && departureResult?.key === departureKey(selected.id, filters);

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
