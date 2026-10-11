import { useEffect, useState } from "react";
import { isAbortError } from "../lib/http";
import { findStops } from "../lib/stops";
import type { Place, Stop, StopSource } from "../lib/types";

interface Result {
  // Jede Auswahl (auch dieselbe Adresse erneut) ist ein neues Place-Objekt und lädt neu.
  origin: Place | null;
  radius: number;
  stops: Stop[];
  source: StopSource | null;
  error: string | null;
}

export function useNearbyStops(origin: Place | null, radius: number) {
  const [result, setResult] = useState<Result>({
    origin: null,
    radius,
    stops: [],
    source: null,
    error: null,
  });

  useEffect(() => {
    if (!origin) return;
    const ctrl = new AbortController();
    findStops(origin, radius, ctrl.signal)
      .then(({ stops, source }) =>
        setResult({
          origin,
          radius,
          stops,
          source,
          error: stops.length
            ? null
            : "Keine Haltestellen im gewählten Umkreis gefunden. Radius vergrößern?",
        }),
      )
      .catch((e) => {
        if (isAbortError(e)) return;
        setResult({
          origin,
          radius,
          stops: [],
          source: null,
          error: "Haltestellen konnten nicht geladen werden. Bitte erneut versuchen.",
        });
      });
    return () => ctrl.abort();
  }, [origin, radius]);

  const current = result.origin === origin && result.radius === radius;
  return {
    // Während des Ladens bleiben die alten Marker auf der Karte stehen.
    stops: result.stops,
    source: result.source,
    loading: origin !== null && !current,
    error: current ? result.error : null,
  };
}
