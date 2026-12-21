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

// Frischer Modulzustand pro Test (die BVG-Sperre liegt im Modul)
const load = async () => {
  vi.resetModules();
  return { ...(await import("./stops")), ...(await import("./bvgStatus")) };
};

describe("findStops", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    // Die BVG-Sperre liegt auch in sessionStorage; das gibt es ab Node 25 global und
    // überlebt vi.resetModules().
    globalThis.sessionStorage?.clear();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("nutzt die Live-Daten, wenn die BVG antwortet", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify([liveStop])));
    const { findStops } = await load();
    const result = await findStops(bergmannstr5, 800);
    expect(result.source).toBe("bvg");
    expect(result.stops[0].name).toBe("U Mehringdamm");
  });

  it("fällt bei einem Fehler sofort auf die Offline-Daten zurück", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    const { findStops } = await load();
    const result = await findStops(bergmannstr5, 800);
    expect(result).toMatchObject({ source: "vbb", asOf: "2026-10-11" });
    expect(result.stops.map((s) => s.id)).toEqual(["900017101"]);
  });

  it("nimmt die Offline-Daten auch, wenn die BVG nichts findet", async () => {
    fetchMock.mockResolvedValue(new Response("[]"));
    const { findStops } = await load();
    expect((await findStops(bergmannstr5, 800)).source).toBe("vbb");
  });

  it(
    "wartet höchstens BVG_TIMEOUT_MS und überspringt die BVG danach",
    async () => {
      // hängt, bis das Signal abbricht – wie die BVG-API, wenn sie down ist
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

      // zweite Suche: kein erneuter Versuch, sofort offline
      const t1 = Date.now();
      expect((await findStops(bergmannstr5, 800)).source).toBe("vbb");
      expect(Date.now() - t1).toBeLessThan(100);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
    10_000,
  );

  it("bricht bei Abort ab statt auf Offline-Daten auszuweichen", async () => {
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
