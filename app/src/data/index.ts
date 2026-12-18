// Bundled sample data. FICTIONAL placeholders until the field survey (see `_note` in each file).
// One file per station (NFR-MNT-01). fares.json is meant to move to static hosting (FR-TICKET-04).
import type { FareData, Station, Trip } from "../core/types.ts";
import faresJson from "./fares.json";
import s06Json from "./s06.json";
import sasangJson from "./sasang.json";
import seomyeonJson from "./seomyeon.json";
import seomyeon3DemoAJson from "./seomyeon3-demo-a.json";
import seomyeon3DemoBJson from "./seomyeon3-demo-b.json";
import tripsJson from "./trips.json";

export const stations: Record<string, Station> = {
  seomyeon: seomyeonJson as unknown as Station,
  sasang: sasangJson as unknown as Station,
  s06: s06Json as unknown as Station, // campus VPS demo (see _note)
  seomyeon3a: seomyeon3DemoAJson as unknown as Station, // Seomyeon demo route A on map seomyeon3-b1 (B1 only, see _note)
  seomyeon3b: seomyeon3DemoBJson as unknown as Station, // Seomyeon route B, Line 2 platform → Lotte, on map seomyeon3-full-all (see _note)
};
export const trips = tripsJson.trips as unknown as Trip[];
export const fares = faresJson as unknown as FareData;
