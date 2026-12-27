import { useEffect, useState } from "react";
import {
  addProducts,
  filterByProducts,
  getDepartures,
  hasLiveDepartures,
} from "../lib/departures";
import { isAbortError } from "../lib/http";
import { getWalkingRoute } from "../lib/routing";
import { useLine } from "./useLine";
import type { Departure, Place, Product, Route, Stop } from "../lib/types";

const DEPARTURE_REFRESH_MS = 30_000;

interface RouteResult {
  originId: string;
  stopId: string;
  route: Route;
}

interface DepartureResult {
  /** Stop and filters this was loaded for */
  stopId: string;
  filters: Product[];
  departures: Departure[];
  error: string | null;
  /** Last refresh failed, departures are older */
  stale: boolean;
}

interface SeenProducts {
  stopId: string;
  products: Product[];
}

/** Whether departures loaded with one filter contain everything for another one. */
const covers = (loaded: Product[], wanted: Product[]) =>
  loaded.length === 0 || (wanted.length > 0 && wanted.every((p) => loaded.includes(p)));

export function useStopDetails(origin: Place | null, selected: Stop | null, filters: Product[]) {
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [departureResult, setDepartureResult] = useState<DepartureResult | null>(null);
  const [seenProducts, setSeenProducts] = useState<SeenProducts | null>(null);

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
      getDepartures(stopId, ctrl.signal, filters)
        .then((departures) => {
          setDepartureResult({ stopId, filters, departures, error: null, stale: false });
          setSeenProducts((prev) => ({
            stopId,
            products: addProducts(prev?.stopId === stopId ? prev.products : [], departures),
          }));
        })
        .catch((e) => {
          if (isAbortError(e)) return;
          // Keep the last data if a refresh fails
          setDepartureResult((prev) =>
            prev?.stopId === stopId && !prev.error && covers(prev.filters, filters)
              ? {
                  ...prev,
                  filters,
                  departures: filterByProducts(prev.departures, filters),
                  stale: true,
                }
              : {
                  stopId,
                  filters,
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

  const line = useLine(selected);

  // Until the new route arrives, the previous one (same origin) stays visible.
  const routeForOrigin =
    selected && origin && routeResult?.originId === origin.id ? routeResult : null;
  const live = !!selected && hasLiveDepartures(selected.id);
  const departuresForStop =
    live && departureResult?.stopId === selected.id ? departureResult : null;
  const departuresAreCurrent = departuresForStop?.filters.join() === filters.join();

  return {
    ...line,
    route: routeForOrigin?.route ?? null,
    loadingRoute: !!selected && routeForOrigin?.stopId !== selected.id,
    // After a filter change, show the matching departures we already have until the rest arrives.
    departures: departuresForStop ? filterByProducts(departuresForStop.departures, filters) : [],
    /**
     * Products seen in the departures of this stop, whatever the filter. At interchanges the API
     * returns departures of neighboring stops too, so there can be more than in stop.products.
     */
    departureProducts: selected && seenProducts?.stopId === selected.id ? seenProducts.products : [],
    departuresStale: departuresAreCurrent && !!departuresForStop?.stale,
    loadingDepartures: live && !departuresAreCurrent,
    departureError:
      selected && !live
        ? "Für diese Haltestelle sind keine Live-Abfahrten verfügbar."
        : departuresAreCurrent
          ? (departuresForStop?.error ?? null)
          : null,
  };
}
