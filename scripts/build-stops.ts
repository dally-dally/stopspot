/**
 * Generates src/data/stops-berlin.json from the VBB GTFS timetable.
 *
 *   npm run data:stops                 # downloads https://www.vbb.de/gtfs
 *   npm run data:stops -- gtfs.zip     # uses an already downloaded ZIP
 *
 * Requires `unzip` (preinstalled on macOS/Linux).
 * Data: VBB Verkehrsverbund Berlin-Brandenburg GmbH, CC BY 4.0.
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

// Berlin plus a margin of about 3 km, so that stops just outside the city limits show up too
const BBOX = { west: 13.04, south: 52.31, east: 13.81, north: 52.71 };

const inBbox = (lat: number, lon: number) =>
  lat >= BBOX.south && lat <= BBOX.north && lon >= BBOX.west && lon <= BBOX.east;

/** Reads a file from the ZIP line by line as objects (columns taken from the header). */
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
  /** route_id → number of stop events in the timetable period */
  routes: Map<string, number>;
}

const newStation = (): Station => ({ platforms: [], routes: new Map() });

async function main() {
  const given = process.argv[2];
  const { zip, cleanup } = given
    ? { zip: given, cleanup: async () => {} }
    : await download();

  try {
    // 1. Stops in the Berlin area, grouped by station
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
      if (type !== "0" && type !== "1") continue; // Ignore entrances, nodes etc.
      const lat = Number(s.stop_lat);
      const lon = Number(s.stop_lon);
      if (!inBbox(lat, lon)) continue;
      const name = displayName(s.stop_name);
      // Platforms belong to the station of their parent_station – its DHID may differ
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

    // Platforms without a DHID: attach to a nearby station of the same name, else a stop of their own
    const candidates = [...stations].map(([key, st]) => {
      const p = st.parent ?? st.platforms[0];
      return { key, name: p.name, lat: p.lat, lon: p.lon };
    });
    let attached = 0;
    for (const o of orphans) {
      const key = matchOrphan(o, candidates);
      if (key) attached++;
      // As a new station, also a candidate for further poles of the same name
      else candidates.push({ key: o.id, name: o.name, lat: o.lat, lon: o.lon });
      addPlatform(key ?? o.id, o.id, o);
    }
    console.log(
      `${stations.size} Stationen im Umkreis (${orphans.length} Steige ohne DHID, ${attached} davon zugeordnet)`,
    );

    // 2. Lines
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

    // 3. Which line stops where? stop_times.txt is large, so no object per row.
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

    // 4. Compact output: [id, name, lat, lon, product codes, lines separated by "|"]
    const round = (n: number) => Math.round(n * 1e5) / 1e5;
    const rows: [string, string, number, number, string, string][] = [];
    for (const [key, st] of stations) {
      if (st.routes.size === 0) continue; // not served (any more)
      const lines = stationLines(
        [...st.routes].map(([id, stops]) => ({ route: routes.get(id)!, stops })),
        sev,
      );
      if (lines.length === 0) continue; // only short-term replacement service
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

    // One stop per line, so that updates stay readable in the Git diff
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
