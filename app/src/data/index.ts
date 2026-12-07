// Bundled sample data. FICTIONAL placeholders until the field survey (see `_note` in each file).
// One file per station (NFR-MNT-01). fares.json is meant to move to static hosting (FR-TICKET-04).
import type { FareData, Station, Trip } from "../core/types.ts";
import faresJson from "./fares.json";
import s06Json from "./s06.json";
import sasangJson from "./sasang.json";
import seomyeonJson from "./seomyeon.json";
import tripsJson from "./trips.json";

export const stations: Record<string, Station> = {
  seomyeon: seomyeonJson as unknown as Station,
  sasang: sasangJson as unknown as Station,
  s06: s06Json as unknown as Station, // campus VPS demo (see _note)
};
export const trips = tripsJson.trips as unknown as Trip[];
export const fares = faresJson as unknown as FareData;
