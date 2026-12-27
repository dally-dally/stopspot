const STORAGE_KEY = "pinned-destinations";

export function parsePins(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function loadPins(): string[] {
  try {
    return parsePins(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

export function savePins(pins: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pins));
  } catch {
    // localStorage unavailable (e.g. private mode) – the pins last until the next reload
  }
}

/** Moves pinned destinations to the top; the order within both parts stays the same. */
export function pinnedFirst<T extends { name: string }>(groups: T[], pins: string[]): T[] {
  return [
    ...groups.filter((g) => pins.includes(g.name)),
    ...groups.filter((g) => !pins.includes(g.name)),
  ];
}
