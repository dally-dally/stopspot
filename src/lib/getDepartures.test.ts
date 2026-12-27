import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const STOP = "900100003";
const answer = (line: string) =>
  new Response(JSON.stringify({ departures: [{ line: { name: line, product: "tram" } }] }));

describe("getDepartures", () => {
  let bvg: () => Promise<Response>;
  let vbb: () => Promise<Response>;
  let hosts: string[];
  let urls: URL[];

  // Frischer Modulzustand pro Test (die BVG-Sperre liegt im Modul und in sessionStorage)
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

  it("fragt nur die BVG, solange sie antwortet – auch bei leerem Ergebnis", async () => {
    const { getDepartures } = await load();
    expect((await getDepartures(STOP))[0].line).toBe("BVG");
    bvg = async () => new Response('{"departures":[]}');
    expect(await getDepartures(STOP)).toEqual([]);
    expect(hosts).toEqual(["bvg", "bvg"]);
  });

  it("weicht bei einem Ausfall auf den VBB aus und fragt ihn danach zuerst", async () => {
    bvg = async () => new Response("", { status: 503 });
    const { getDepartures } = await load();
    expect((await getDepartures(STOP))[0].line).toBe("VBB");
    expect((await getDepartures(STOP))[0].line).toBe("VBB");
    expect(hosts).toEqual(["bvg", "vbb", "vbb"]);
  });

  it("sperrt die BVG nicht, wenn sie nur die Haltestelle nicht kennt", async () => {
    bvg = async () => new Response("", { status: 404 });
    const { getDepartures } = await load();
    await getDepartures(STOP);
    await getDepartures(STOP);
    expect(hosts).toEqual(["bvg", "vbb", "bvg", "vbb"]);
  });

  it("versucht die gesperrte BVG doch, wenn der VBB ausfällt", async () => {
    bvg = async () => Promise.reject(new TypeError("Failed to fetch"));
    const { getDepartures } = await load();
    await getDepartures(STOP);
    bvg = async () => answer("BVG");
    vbb = async () => new Response("", { status: 503 });
    expect((await getDepartures(STOP))[0].line).toBe("BVG");
  });

  it("lässt die Schnittstelle nach Verkehrsmittel filtern, auch beim Ersatz", async () => {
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

  it("meldet einen Fehler, wenn beide ausfallen", async () => {
    bvg = vbb = async () => new Response("", { status: 503 });
    const { getDepartures } = await load();
    await expect(getDepartures(STOP)).rejects.toThrow("HTTP 503");
  });

  it("fragt nach einem Abbruch nicht noch den VBB", async () => {
    const { getDepartures } = await load();
    await expect(getDepartures(STOP, AbortSignal.abort())).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(hosts).toEqual([]);
  });
});
