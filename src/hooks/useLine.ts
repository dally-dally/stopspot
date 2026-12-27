import { useCallback, useEffect, useMemo, useState } from "react";
import { isAbortError } from "../lib/http";
import { lineStyle } from "../lib/products";
import { boardingIndex, boardingStatus, getTrip } from "../lib/trip";
import type { Departure, Stop, Trip, TripRef } from "../lib/types";

const TRIP_REFRESH_MS = 30_000;

/** A departure whose whole line is being shown. */
interface Opened {
  stop: Stop;
  departure: Departure & { trip: TripRef };
}

export interface LineView {
  departure: Departure;
  trip: Trip | null;
  /** Index of the boarding stop in trip.stops */
  boarding: number;
  /** Departure time at the boarding stop, refreshed with the trip */
  boardingTime: string | null;
  cancelled: boolean;
  color: string;
  error: string | null;
}

export function useLine(selected: Stop | null) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [result, setResult] = useState<{ id: string; trip: Trip | null } | null>(null);

  // Another stop (or none) closes the line. State adjustment during render, not in an effect.
  if (opened && opened.stop.id !== selected?.id) setOpened(null);
  const current = opened && opened.stop.id === selected?.id ? opened : null;
  const ref = current?.departure.trip ?? null;

  useEffect(() => {
    if (!ref) return;
    let ctrl = new AbortController();
    const load = () => {
      ctrl = new AbortController();
      getTrip(ref, ctrl.signal)
        .then((trip) => setResult({ id: ref.id, trip }))
        .catch((e) => {
          if (isAbortError(e)) return;
          // Keep the last data if a refresh fails
          setResult((prev) => (prev?.id === ref.id && prev.trip ? prev : { id: ref.id, trip: null }));
        });
    };
    load();
    const timer = setInterval(() => {
      ctrl.abort();
      load();
    }, TRIP_REFRESH_MS);
    return () => {
      clearInterval(timer);
      ctrl.abort();
    };
  }, [ref]);

  const loaded = ref && result?.id === ref.id ? result : null;
  const trip = loaded?.trip ?? null;
  const line = useMemo((): LineView | null => {
    if (!current) return null;
    const { departure, stop } = current;
    const boarding = trip
      ? boardingIndex(trip.stops, departure.trip.boardingId, departure.plannedWhen, stop)
      : 0;
    const { when: boardingTime, cancelled } = boardingStatus(departure, trip, boarding);
    return {
      departure,
      trip,
      boarding,
      boardingTime,
      cancelled,
      color: lineStyle(departure.line, departure.product).backgroundColor,
      error: loaded && !trip ? "Der Linienverlauf ist gerade nicht verfügbar." : null,
    };
  }, [current, trip, loaded]);

  const openLine = useCallback(
    (departure: Departure) => {
      const { trip } = departure;
      if (!selected || !trip) return;
      // A failed earlier attempt should not show up again while retrying
      setResult((prev) => (prev?.trip ? prev : null));
      setOpened({ stop: selected, departure: { ...departure, trip } });
    },
    [selected],
  );
  const closeLine = useCallback(() => setOpened(null), []);

  return { line, openLine, closeLine };
}
