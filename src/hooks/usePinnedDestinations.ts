import { useState } from "react";
import { loadPins, savePins } from "../lib/pins";

/** Pinned destinations, valid at every stop and kept in this browser. */
export function usePinnedDestinations() {
  const [pins, setPins] = useState(loadPins);

  const togglePin = (name: string) => {
    const next = pins.includes(name) ? pins.filter((p) => p !== name) : [...pins, name];
    savePins(next);
    setPins(next);
  };

  return { pins, togglePin };
}
