export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`HTTP ${status} für ${new URL(url).host}`);
  }
}

/** Nur durch den Aufrufer abgebrochen – Timeouts zählen als echter Fehler. */
export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

export async function fetchJson<T>(
  url: string,
  { timeout = 10_000, signal, init }: { timeout?: number; signal?: AbortSignal; init?: RequestInit } = {},
): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(timeout);
  const res = await fetch(url, {
    ...init,
    signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
  });
  if (!res.ok) throw new HttpError(res.status, url);
  return (await res.json()) as T;
}
