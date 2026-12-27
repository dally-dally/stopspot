import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VbbStopsFile } from "./vbbStops";

const offline: VbbStopsFile = {
  generated: "2026-10-11",
  source: "test",
  stops: [["900017101", "U Mehringdamm", 52.49357, 13.38814, "UB", "U6|U7"]],
};

vi.mock("./vbbStops", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./vbbStops")>()),
  loadVbbStops: () => Promise.resolve(offline),
}));

const bergmannstr5 = { lat: 52.4895356, lon: 13.3888764 };
const liveStop = {
  type: "stop",
  id: "900017101",
  name: "U Mehringdamm (Berlin)",
  distance: 450,
  location: { latitude: 52.49357, longitude: 13.38814 },
  products: { subway: true },
  lines: [{ name: "U6" }],
};

// Fresh module state per test (the BVG cooldown lives in the module)
const load = async () => {
  vi.resetModules();
  return { ...(await import("./stops")), ...(await import("./bvgStatus")) };
};

describe("findStops", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    // The BVG cooldown is also kept in sessionStorage, which is global from Node 25 on and
    // survives vi.resetModules().
    globalThis.sessionStorage?.clear();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses the live data if BVG responds", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify([liveStop])));
    const { findStops } = await load();
    const result = await findStops(bergmannstr5, 800);
    expect(result.source).toBe("bvg");
    expect(result.stops[0].name).toBe("U Mehringdamm");
  });

  it("falls back to the offline data immediately on an error", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    const { findStops } = await load();
    const result = await findStops(bergmannstr5, 800);
    expect(result).toMatchObject({ source: "vbb", asOf: "2026-10-11" });
    expect(result.stops.map((s) => s.id)).toEqual(["900017101"]);
  });

  it("also uses the offline data if BVG finds nothing", async () => {
    fetchMock.mockResolvedValue(new Response("[]"));
    const { findStops } = await load();
    expect((await findStops(bergmannstr5, 800)).source).toBe("vbb");
  });

  it(
    "waits at most BVG_TIMEOUT_MS and skips BVG afterwards",
    async () => {
      // hangs until the signal aborts – like the BVG API when it is down
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal!.addEventListener("abort", () => reject(init.signal!.reason)),
          ),
      );
      const { findStops, BVG_TIMEOUT_MS } = await load();

      const t0 = Date.now();
      const first = await findStops(bergmannstr5, 800);
      const waited = Date.now() - t0;
      expect(first.source).toBe("vbb");
      expect(waited).toBeGreaterThanOrEqual(BVG_TIMEOUT_MS - 50);
      expect(waited).toBeLessThan(BVG_TIMEOUT_MS + 1000);

      // second search: no new attempt, offline right away
      const t1 = Date.now();
      expect((await findStops(bergmannstr5, 800)).source).toBe("vbb");
      expect(Date.now() - t1).toBeLessThan(100);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
    10_000,
  );

  it("stops on abort instead of falling back to offline data", async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal!.addEventListener("abort", () => reject(init.signal!.reason)),
        ),
    );
    const { findStops } = await load();
    const ctrl = new AbortController();
    const p = findStops(bergmannstr5, 800, { signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });
});
