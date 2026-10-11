/**
 * Erzeugt src/data/stops-berlin.json aus dem VBB-GTFS-Fahrplan.
 *
 *   npm run data:stops                 # lädt https://www.vbb.de/gtfs herunter
 *   npm run data:stops -- gtfs.zip     # nutzt ein bereits geladenes ZIP
 *
 * Benötigt `unzip` (macOS/Linux vorinstalliert).
 * Daten: VBB Verkehrsverbund Berlin-Brandenburg GmbH, CC BY 4.0.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { PRODUCT_CODES } from "../src/lib/productCodes.ts";
import type { Product } from "../src/lib/types.ts";
import {
  displayName,
  isHafasId,
  matchOrphan,
  parseCsvLine,
  productForRoute,
  replacementRoutes,
  sortLines,
  stationKey,
  stationLines,
  type GtfsRoute,
} from "./lib/gtfs.ts";

const GTFS_URL = "https://www.vbb.de/gtfs";
const OUT_FILE = new URL("../src/data/stops-berlin.json", import.meta.url);

// Berlin + ca. 3 km Rand, damit auch Haltestellen knapp hinter der Stadtgrenze im Umkreis auftauchen
const BBOX = { west: 13.04, south: 52.31, east: 13.81, north: 52.71 };

const inBbox = (lat: number, lon: number) =>
  lat >= BBOX.south && lat <= BBOX.north && lon >= BBOX.west && lon <= BBOX.east;

/** Liest eine Datei aus dem ZIP zeilenweise als Objekte (Spalten aus dem Header). */
async function* readCsv(zip: string, file: string): AsyncGenerator<Record<string, string>> {
  const unzip = spawn("unzip", ["-p", zip, file], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = new Promise<number>((resolve) => unzip.on("close", resolve));
  let header: string[] | null = null;
  for await (const raw of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
    const line = raw.replace(/^\uFEFF/, "");
    if (!line) continue;
    const cells = parseCsvLine(line);
    if (!header) {
      header = cells;
      continue;
    }
    const row: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) row[header[i]] = cells[i] ?? "";
    yield row;
  }
  if ((await exited) !== 0) throw new Error(`unzip ${file} fehlgeschlagen`);
}

async function download(): Promise<{ zip: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "vbb-gtfs-"));
  const zip = join(dir, "gtfs.zip");
  console.log(`Lade ${GTFS_URL} …`);
  const res = await fetch(GTFS_URL);
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as NodeReadableStream), createWriteStream(zip));
  return { zip, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

interface Station {
  parent?: { name: string; lat: number; lon: number };
  platforms: { name: string; lat: number; lon: number }[];
  /** route_id → Anzahl Halte im Fahrplanzeitraum */
  routes: Map<string, number>;
}

const newStation = (): Station => ({ platforms: [], routes: new Map() });

async function main() {
  const given = process.argv[2];
  const { zip, cleanup } = given
    ? { zip: given, cleanup: async () => {} }
    : await download();

  try {
    // 1. Haltestellen im Berliner Umkreis, gruppiert nach Station
    const stations = new Map<string, Station>();
    const stationOfStop = new Map<string, string>();
    const orphans: { id: string; name: string; lat: number; lon: number }[] = [];
    const addPlatform = (key: string, id: string, p: { name: string; lat: number; lon: number }) => {
      const station = stations.get(key) ?? newStation();
      stations.set(key, station);
      station.platforms.push(p);
      stationOfStop.set(id, key);
    };

    for await (const s of readCsv(zip, "stops.txt")) {
      const type = s.location_type || "0";
      if (type !== "0" && type !== "1") continue; // Eingänge, Knoten usw. ignorieren
      const lat = Number(s.stop_lat);
      const lon = Number(s.stop_lon);
      if (!inBbox(lat, lon)) continue;
      const name = displayName(s.stop_name);
      // Steige gehören zur Station ihres parent_station – deren DHID kann abweichen
      const key = stationKey(s.parent_station || s.stop_id);
      if (!key) {
        if (type === "0") orphans.push({ id: s.stop_id, name, lat, lon });
        continue;
      }
      if (type === "1") {
        const station = stations.get(key) ?? newStation();
        stations.set(key, station);
        station.parent = { name, lat, lon };
      } else {
        addPlatform(key, s.stop_id, { name, lat, lon });
      }
    }

    // Steige ohne DHID: an gleichnamige Station in der Nähe hängen, sonst eigene Haltestelle
    const candidates = [...stations].map(([key, st]) => {
      const p = st.parent ?? st.platforms[0];
      return { key, name: p.name, lat: p.lat, lon: p.lon };
    });
    let attached = 0;
    for (const o of orphans) {
      const key = matchOrphan(o, candidates);
      if (key) attached++;
      // Als neue Station auch Kandidat für weitere Masten gleichen Namens
      else candidates.push({ key: o.id, name: o.name, lat: o.lat, lon: o.lon });
      addPlatform(key ?? o.id, o.id, o);
    }
    console.log(
      `${stations.size} Stationen im Umkreis (${orphans.length} Steige ohne DHID, ${attached} davon zugeordnet)`,
    );

    // 2. Linien
    const allRoutes: GtfsRoute[] = [];
    for await (const r of readCsv(zip, "routes.txt")) {
      const product = productForRoute(Number(r.route_type), r.route_short_name);
      if (product)
        allRoutes.push({ id: r.route_id, agency: r.agency_id, name: r.route_short_name, product });
    }
    const sev = replacementRoutes(allRoutes);
    const routes = new Map(allRoutes.map((r) => [r.id, r]));
    console.log(`${routes.size} Linien, davon ${sev.size} Ersatzverkehre`);

    const routeOfTrip = new Map<string, string>();
    for await (const t of readCsv(zip, "trips.txt")) {
      if (routes.has(t.route_id)) routeOfTrip.set(t.trip_id, t.route_id);
    }

    // 3. Welche Linie hält wo? stop_times.txt ist groß – deshalb ohne Objekt pro Zeile.
    const unzip = spawn("unzip", ["-p", zip, "stop_times.txt"], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    let header: string[] | null = null;
    let tripCol = 0;
    let stopCol = 1;
    let count = 0;
    for await (const line of createInterface({ input: unzip.stdout, crlfDelay: Infinity })) {
      if (!header) {
        header = parseCsvLine(line.replace(/^\uFEFF/, ""));
        tripCol = header.indexOf("trip_id");
        stopCol = header.indexOf("stop_id");
        continue;
      }
      const cells = parseCsvLine(line);
      const key = stationOfStop.get(cells[stopCol]);
      if (!key) continue;
      const route = routeOfTrip.get(cells[tripCol]);
      if (route) {
        const counts = stations.get(key)!.routes;
        counts.set(route, (counts.get(route) ?? 0) + 1);
      }
      if (++count % 1_000_000 === 0) process.stdout.write(".");
    }
    process.stdout.write("\n");

    // 4. Kompakte Ausgabe: [id, name, lat, lon, Verkehrsmittel-Codes, Linien mit "|" getrennt]
    const round = (n: number) => Math.round(n * 1e5) / 1e5;
    const rows: [string, string, number, number, string, string][] = [];
    for (const [key, st] of stations) {
      if (st.routes.size === 0) continue; // nicht (mehr) bedient
      const lines = stationLines(
        [...st.routes].map(([id, stops]) => ({ route: routes.get(id)!, stops })),
        sev,
      );
      if (lines.length === 0) continue; // nur kurzzeitiger Ersatzverkehr
      const products = new Set(lines.map((l) => l.product));
      const point = st.parent ?? {
        name: st.platforms[0].name,
        lat: st.platforms.reduce((sum, p) => sum + p.lat, 0) / st.platforms.length,
        lon: st.platforms.reduce((sum, p) => sum + p.lon, 0) / st.platforms.length,
      };
      rows.push([
        isHafasId(key) ? key : `vbb-${key}`,
        point.name,
        round(point.lat),
        round(point.lon),
        (Object.keys(PRODUCT_CODES) as Product[])
          .filter((p) => products.has(p))
          .map((p) => PRODUCT_CODES[p])
          .join(""),
        sortLines(lines).join("|"),
      ]);
    }
    rows.sort((a, b) => a[0].localeCompare(b[0]));

    // Eine Haltestelle pro Zeile, damit Updates im Git-Diff lesbar bleiben
    const json =
      `{"generated":${JSON.stringify(new Date().toISOString().slice(0, 10))},` +
      `"source":"VBB GTFS (CC BY 4.0)",\n"stops":[\n` +
      rows.map((r) => JSON.stringify(r)).join(",\n") +
      `\n]}\n`;
    await writeFile(OUT_FILE, json);
    console.log(`${rows.length} Haltestellen → ${OUT_FILE.pathname} (${Math.round(json.length / 1024)} KB)`);
  } finally {
    await cleanup();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
