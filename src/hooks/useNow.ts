import { useEffect, useState } from "react";

/** Aktuelle Zeit in ms, die regelmäßig neu rendert (für „in 3 Min“-Angaben). */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
