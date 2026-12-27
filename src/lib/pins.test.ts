import { expect, it } from "vitest";
import { parsePins, pinnedFirst } from "./pins";

it("moves pinned destinations to the top and keeps the order otherwise", () => {
  const groups = ["Pankow", "Ahrensfelde", "Potsdam", "Spandau"].map((name) => ({ name }));
  const names = (pins: string[]) => pinnedFirst(groups, pins).map((g) => g.name);
  expect(names(["Spandau", "Potsdam", "Wannsee"])).toEqual([
    "Potsdam",
    "Spandau",
    "Pankow",
    "Ahrensfelde",
  ]);
  expect(names([])).toEqual(["Pankow", "Ahrensfelde", "Potsdam", "Spandau"]);
});

it("ignores missing or broken stored pins", () => {
  expect(parsePins('["Potsdam"]')).toEqual(["Potsdam"]);
  expect(parsePins('["Potsdam", 1, null]')).toEqual(["Potsdam"]);
  for (const raw of [null, "", "{}", "not json"]) expect(parsePins(raw)).toEqual([]);
});
