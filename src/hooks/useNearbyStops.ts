import { useEffect, useState } from "react";
import { isAbortError } from "../lib/http";
import { findStops, type StopsProgress } from "../lib/stops";
import type { Place, Stop, StopSource } from "../lib/types";

interface Result {
  // Jede Auswahl (auch dieselbe Adresse erneut) ist ein neues Place-Objekt und lädt neu.
  origin: Place | null;
  radius: number;
  stops: Stop[];
  source: StopSource | null;
  asOf: string | null;
  error: string | null;
}

export function useNearbyStops(origin: Place | null, radius: number) {
  const [result, setResult] = useState<Result>({
    origin: null,
    radius,
    stops: [],
    source: null,
    asOf: null,
    error: null,
  });

  const [progress, setProgress] = useState<{
    origin: Place | null;
    radius: number;
    phase: StopsProgress;
  } | null>(null);

  useEffect(() => {
    if (!origin) return;
    const ctrl = new AbortController();
    findStops(origin, radius, {
      signal: ctrl.signal,
      onProgress: (phase) => setProgress({ origin, radius, phase }),
    })
      .then(({ stops, source, asOf }) =>
        setResult({
          origin,
          radius,
          stops,
          source,
          asOf: asOf ?? null,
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
          asOf: null,
          error: "Haltestellen konnten nicht geladen werden. Bitte erneut versuchen.",
        });
      });
    return () => ctrl.abort();
  }, [origin, radius]);

  const current = result.origin === origin && result.radius === radius;
  const loading = origin !== null && !current;
  return {
    // Während des Ladens bleiben die alten Marker auf der Karte stehen.
    stops: result.stops,
    source: result.source,
    asOf: result.asOf,
    loading,
    progress:
      loading && progress?.origin === origin && progress.radius === radius ? progress.phase : null,
    error: current ? result.error : null,
  };
}
