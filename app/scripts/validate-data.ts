// Data validation CLI (NFR-MNT-02). Run: npm run validate-data
// Runs on Node's built-in TypeScript type stripping (Node >= 22.18), so every runtime import
// on this path must use an explicit .ts extension.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validateAll } from "../src/core/validate.ts";
import type { FareData, Station, Trip } from "../src/core/types.ts";

const dataDir = join(import.meta.dirname, "..", "src", "data");
const load = <T>(file: string): T => JSON.parse(readFileSync(join(dataDir, file), "utf8")) as T;

// Every station file in src/data (any JSON with `nodes`), so a newly added station is never skipped.
const stations: Record<string, Station> = {};
for (const file of readdirSync(dataDir).filter((f) => f.endsWith(".json")).sort()) {
  const data = load<Partial<Station>>(file);
  if (Array.isArray(data.nodes)) stations[data.id!] = data as Station;
}
const trips = load<{ trips: Trip[] }>("trips.json").trips;
const fares = load<FareData>("fares.json");

const errors = validateAll(stations, trips, fares);
for (const e of errors) console.error(`ERROR ${e}`);
const nodes = Object.values(stations).reduce((s, st) => s + st.nodes.length, 0);
const edges = Object.values(stations).reduce((s, st) => s + st.edges.length, 0);
console.log(
  `${errors.length ? "FAILED" : "OK"}: ${Object.keys(stations).length} stations, ${nodes} nodes, ${edges} edges, ` +
    `${trips.length} trips, ${fares.options.length} fare options, ${errors.length} errors`,
);
process.exitCode = errors.length ? 1 : 0;
