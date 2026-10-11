# ÖPNV-Finder Berlin

Adresse in Berlin eingeben (oder auf die Karte klicken) und die nächsten U-Bahn-, S-Bahn-,
Tram- und Bushaltestellen sehen – mit Fußweg-Route und Live-Abfahrten.

## Start

```sh
cp .env.example .env.local   # CARTO-Key eintragen, siehe unten
npm install
npm run dev
```

| Script              | Zweck                                   |
| ------------------- | --------------------------------------- |
| `npm run dev`       | Dev-Server (auch im LAN erreichbar)     |
| `npm run build`     | Typecheck + Produktions-Build nach `dist/` |
| `npm run lint`      | ESLint inkl. React-Hooks-Regeln         |
| `npm test`          | Unit-Tests (Vitest)                     |
| `npm run data:stops` | Haltestellen aus dem VBB-Fahrplan neu erzeugen (siehe unten) |

## Kartenkacheln / API-Key

Der Kartenstil kommt von CARTO („Voyager“). CARTO liefert ohne Key nur ein
„API KEY REQUIRED“-Platzhalterbild. Den Key als `VITE_MAP_API_KEY` in `.env.local` eintragen.
Fehlt er, nutzt die App die OSM-Standardkacheln und warnt in der Konsole.

Der Key ist **nicht geheim**: Vite schreibt `VITE_`-Variablen in das ausgelieferte JavaScript.
Beschränke ihn deshalb im CARTO-Dashboard auf deine Domain.

## Datenquellen

| Zweck                     | Dienst                                                                 | Hinweis |
| ------------------------- | ---------------------------------------------------------------------- | ------- |
| Adressvorschläge (Tippen) | [Photon](https://photon.komoot.io)                                     | für Search-as-you-type gedacht |
| Adresssuche, Kartenklick  | [Nominatim](https://nominatim.org)                                     | [Usage Policy](https://operations.osmfoundation.org/policies/nominatim/): kein Autocomplete, max. 1 Anfrage/s |
| Haltestellen (live)       | [v6.bvg.transport.rest](https://v6.bvg.transport.rest)                 | Community-Dienst ohne SLA, fällt öfter aus |
| Haltestellen (offline)    | [VBB-Fahrplandaten (GTFS)](https://www.vbb.de/vbb-services/api-open-data/datensaetze/), mitgeliefert | CC BY 4.0, © VBB Verkehrsverbund Berlin-Brandenburg GmbH |
| Haltestellen (Reserve)    | [Overpass API](https://overpass-api.de) / OpenStreetMap                | nur wenn die Offline-Datei nicht lädt; ohne Live-Abfahrten |
| Live-Abfahrten            | [v6.bvg.transport.rest](https://v6.bvg.transport.rest)                 | |

Reihenfolge der Haltestellensuche (`findStops` in `src/lib/stops.ts`):

1. BVG-Schnittstelle, höchstens 3 s (`BVG_TIMEOUT_MS`).
2. Bei Timeout, Fehler oder leerem Ergebnis sofort die Offline-Daten. Die BVG wird danach
   2 Minuten übersprungen, damit nicht jede Suche erneut wartet.
3. Nur wenn die Offline-Datei nicht lädt: OpenStreetMap.

Unter der Liste steht, woher die Daten kommen (grün „Live: BVG“, gelb „Offline: …“).
| Fußweg-Routing            | [OSRM (FOSSGIS)](https://routing.openstreetmap.de)                     | Fallback: Luftlinie |

## Haltestellen-Daten aktualisieren

Die Offline-Haltestellen liegen als `src/data/stops-berlin.json` im Repo (~300 KB, ~90 KB
gzip) und werden beim Start als eigener Chunk geladen, damit sie beim Ausfall der BVG sofort
bereitstehen.

```sh
npm run data:stops               # lädt den aktuellen Fahrplan (~65 MB) von vbb.de
npm run data:stops -- gtfs.zip   # oder ein bereits geladenes ZIP verwenden
```

Benötigt `unzip` (macOS/Linux vorinstalliert), dauert ca. 10 s. Sinnvoll etwa zum
Fahrplanwechsel im Dezember oder wenn Linien sich ändern.

Was das Script macht (`scripts/build-stops.ts`, Logik in `scripts/lib/gtfs.ts`):

- nimmt alle Haltestellen im Berliner Stadtgebiet plus ca. 3 km Rand,
- fasst Steige und Masten über `parent_station` bzw. die DHID zu einer Station zusammen
  (die ID ist die HAFAS-Nummer, mit der die BVG-API Live-Abfahrten liefert),
- ermittelt Verkehrsmittel und Linien aus `stop_times.txt`,
- ordnet die wenigen Steige ohne DHID einer gleichnamigen Station im Umkreis von 300 m zu,
  sonst werden sie eigene Haltestellen (ohne Live-Abfahrten, da keine HAFAS-ID),
- behandelt Schienenersatzverkehr (Busse mit dem Namen der ersetzten Linie, z. B. „U6“):
  Hält die echte Linie an der Station, wird der Ersatzbus ausgeblendet. Fährt sie dort gerade
  nicht (gesperrter Abschnitt) und mindestens 100 Halte im Fahrplanzeitraum, erscheint er als
  „SEV U6“. Die Datei bildet also den Stand des jeweiligen Fahrplans ab, inkl. Baustellen,
- schreibt eine Haltestelle pro Zeile, damit Updates im Git-Diff lesbar bleiben.

## Aufbau

```
src/
  data/         stops-berlin.json (generiert)
  lib/          Datenzugriff (ein Modul pro Dienst), reine Funktionen + Tests
  hooks/        Laden mit Abbruch veralteter Anfragen (Suche, Haltestellen, Details)
  components/   UI
scripts/        Generator für die Haltestellen-Daten
```
