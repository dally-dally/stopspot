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
| Haltestellen, Abfahrten   | [v6.bvg.transport.rest](https://v6.bvg.transport.rest)                 | Community-Dienst ohne SLA, fällt öfter aus |
| Haltestellen (Fallback)   | [Overpass API](https://overpass-api.de) / OpenStreetMap                | ohne Live-Abfahrten |
| Fußweg-Routing            | [OSRM (FOSSGIS)](https://routing.openstreetmap.de)                     | Fallback: Luftlinie |

Ist die BVG-API nicht erreichbar, wird sie für 2 Minuten übersprungen und direkt OSM genutzt.

## Aufbau

```
src/
  lib/          Datenzugriff (ein Modul pro Dienst), reine Funktionen + Tests
  hooks/        Laden mit Abbruch veralteter Anfragen (Suche, Haltestellen, Details)
  components/   UI
```
