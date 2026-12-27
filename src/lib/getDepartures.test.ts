import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const STOP = "900100003";
const answer = (line: string) =>
  new Response(JSON.stringify({ departures: [{ line: { name: line, product: "tram" } }] }));

describe("getDepartures", () => {
  let bvg: () => Promise<Response>;
  let vbb: () => Promise<Response>;
  let hosts: string[];
  let urls: URL[];

  // Fresh module state per test (the BVG cooldown lives in the module and in sessionStorage)
  const load = async () => {
    vi.resetModules();
    return import("./departures");
  };

  beforeEach(() => {
    globalThis.sessionStorage?.clear();
    hosts = [];
    urls = [];
    bvg = async () => answer("BVG");
    vbb = async () => answer("VBB");
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      urls.push(new URL(url));
      const host = new URL(url).host.split(".")[1];
      hosts.push(host);
      return host === "bvg" ? bvg() : vbb();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks only BVG as long as it responds – even with an empty result", async () => {
    const { getDepartures } = await load();
    expect((await getDepartures(STOP))[0].line).toBe("BVG");
    bvg = async () => new Response('{"departures":[]}');
    expect(await getDepartures(STOP)).toEqual([]);
    expect(hosts).toEqual(["bvg", "bvg"]);
  });

  it("falls back to VBB on an outage and asks it first afterwards", async () => {
    bvg = async () => new Response("", { status: 503 });
    const { getDepartures } = await load();
    expect((await getDepartures(STOP))[0].line).toBe("VBB");
    expect((await getDepartures(STOP))[0].line).toBe("VBB");
    expect(hosts).toEqual(["bvg", "vbb", "vbb"]);
  });

  it("does not start the BVG cooldown if BVG just does not know the stop", async () => {
    bvg = async () => new Response("", { status: 404 });
    const { getDepartures } = await load();
    await getDepartures(STOP);
    await getDepartures(STOP);
    expect(hosts).toEqual(["bvg", "vbb", "bvg", "vbb"]);
  });

  it("tries BVG despite the cooldown if VBB fails", async () => {
    bvg = async () => Promise.reject(new TypeError("Failed to fetch"));
    const { getDepartures } = await load();
    await getDepartures(STOP);
    bvg = async () => answer("BVG");
    vbb = async () => new Response("", { status: 503 });
    expect((await getDepartures(STOP))[0].line).toBe("BVG");
  });

  it("lets the API filter by product, on the fallback too", async () => {
    bvg = async () => new Response("", { status: 503 });
    const { getDepartures } = await load();
    await getDepartures(STOP, undefined, ["suburban"]);
    for (const url of urls) {
      expect(url.searchParams.get("suburban")).toBe("true");
      expect(url.searchParams.get("bus")).toBe("false");
    }
    expect(hosts).toEqual(["bvg", "vbb"]);
    await getDepartures(STOP);
    expect(urls.at(-1)!.searchParams.has("bus")).toBe(false);
  });

  it("reports an error if both fail", async () => {
    bvg = vbb = async () => new Response("", { status: 503 });
    const { getDepartures } = await load();
    await expect(getDepartures(STOP)).rejects.toThrow("HTTP 503");
  });

  it("does not go on to ask VBB after an abort", async () => {
    const { getDepartures } = await load();
    await expect(getDepartures(STOP, AbortSignal.abort())).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(hosts).toEqual([]);
  });
});
