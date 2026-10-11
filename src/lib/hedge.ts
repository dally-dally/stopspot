export type FallbackReason = "slow" | "failed";

/**
 * Startet `primary`; antwortet es nicht innerhalb von `delayMs` (oder schlägt es fehl),
 * läuft `fallback` parallel. Das erste erfolgreiche Ergebnis gewinnt – ein später doch
 * noch erfolgreiches `primary` wird also nicht abgewartet. Schlagen beide fehl, wird der
 * Fehler des Fallbacks weitergereicht.
 */
export function hedge<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  {
    delayMs,
    signal,
    onFallback,
  }: { delayMs: number; signal?: AbortSignal; onFallback?: (reason: FallbackReason) => void },
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let primaryFailed = false;
    let fallbackState: "idle" | "running" | "failed" = "idle";
    let fallbackError: unknown;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      fn();
    };
    const onAbort = () => settle(() => reject(signal?.reason));

    const startFallback = (reason: FallbackReason) => {
      if (settled || fallbackState !== "idle") return;
      fallbackState = "running";
      onFallback?.(reason);
      fallback().then(
        (value) => settle(() => resolve(value)),
        (e) => {
          fallbackState = "failed";
          fallbackError = e;
          if (primaryFailed) settle(() => reject(e));
        },
      );
    };

    if (signal?.aborted) return reject(signal.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => startFallback("slow"), delayMs);

    primary().then(
      (value) => settle(() => resolve(value)),
      () => {
        primaryFailed = true;
        if (fallbackState === "failed") settle(() => reject(fallbackError));
        else startFallback("failed");
      },
    );
  });
}
