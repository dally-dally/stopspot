import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hedge } from "./hedge";

const after = <T>(ms: number, value: T) =>
  new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
const failAfter = (ms: number, msg: string) =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error(msg)), ms));

describe("hedge", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("startet den Fallback nicht, wenn primary rechtzeitig antwortet", async () => {
    const fallback = vi.fn(() => after(10, "osm"));
    const p = hedge(() => after(500, "bvg"), fallback, { delayMs: 1500 });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(p).resolves.toBe("bvg");
    expect(fallback).not.toHaveBeenCalled();
  });

  it("startet den Fallback nach delayMs, und das schnellere Ergebnis gewinnt", async () => {
    const onFallback = vi.fn();
    const p = hedge(() => after(8000, "bvg"), () => after(1000, "osm"), {
      delayMs: 1500,
      onFallback,
    });
    await vi.advanceTimersByTimeAsync(2600);
    await expect(p).resolves.toBe("osm");
    expect(onFallback).toHaveBeenCalledWith("slow");
  });

  it("primary gewinnt, wenn es vor dem laufenden Fallback fertig ist", async () => {
    const p = hedge(() => after(2000, "bvg"), () => after(5000, "osm"), { delayMs: 1500 });
    await vi.advanceTimersByTimeAsync(2100);
    await expect(p).resolves.toBe("bvg");
  });

  it("startet den Fallback sofort, wenn primary schnell fehlschlägt", async () => {
    const onFallback = vi.fn();
    const p = hedge(() => failAfter(100, "down"), () => after(200, "osm"), {
      delayMs: 1500,
      onFallback,
    });
    await vi.advanceTimersByTimeAsync(350);
    await expect(p).resolves.toBe("osm");
    expect(onFallback).toHaveBeenCalledWith("failed");
  });

  it("wartet auf primary, wenn der Fallback zuerst fehlschlägt", async () => {
    const p = hedge(() => after(4000, "bvg"), () => failAfter(500, "504"), { delayMs: 1500 });
    await vi.advanceTimersByTimeAsync(4100);
    await expect(p).resolves.toBe("bvg");
  });

  it("reicht den Fallback-Fehler weiter, wenn beide fehlschlagen", async () => {
    const p = hedge(() => failAfter(3000, "bvg"), () => failAfter(500, "osm"), { delayMs: 1500 });
    const check = expect(p).rejects.toThrow("osm");
    await vi.advanceTimersByTimeAsync(3100);
    await check;
  });

  it("bricht bei Abort sofort ab und startet keinen Fallback", async () => {
    const ctrl = new AbortController();
    const fallback = vi.fn(() => after(10, "osm"));
    const p = hedge(() => after(8000, "bvg"), fallback, { delayMs: 1500, signal: ctrl.signal });
    const check = expect(p).rejects.toThrow();
    ctrl.abort();
    await vi.advanceTimersByTimeAsync(2000);
    await check;
    expect(fallback).not.toHaveBeenCalled();
  });
});
