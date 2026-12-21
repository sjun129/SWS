import { isLotteStore } from "./match.ts";

// Recently picked destinations for the Home story row (newest first). Pure: the provider persists the list.

/** A destination the user picked: a searched place, an app-data destination, an exit, or a whole station. */
export type RecentPlace = {
  key: string; // identity for de-duplication: "place:<kakao id>", "dest:<station>:<name>", "exit:…", "station:<id>"
  kind: "place" | "destination" | "exit" | "station";
  name: string;
  stationId: string;
  exitNodeId?: string; // absent for a station
  walkM?: number;
};

export const MAX_RECENT = 4;

/** `item` moved (or added) to the front, without duplicates, at most `max` long. */
export function addRecent(list: readonly RecentPlace[], item: RecentPlace, max = MAX_RECENT): RecentPlace[] {
  return [item, ...list.filter((r) => r.key !== item.key)].slice(0, max);
}

/** Stored JSON -> list; anything malformed (old versions, hand edits) is dropped rather than crashing Home. */
export function parseRecent(json: string | null, max = MAX_RECENT): RecentPlace[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const kinds = new Set(["place", "destination", "exit", "station"]);
  const ok = raw.filter(
    (r): r is RecentPlace =>
      !!r &&
      typeof r === "object" &&
      typeof r.key === "string" &&
      kinds.has(r.kind) &&
      typeof r.name === "string" &&
      typeof r.stationId === "string" &&
      (r.exitNodeId === undefined || typeof r.exitNodeId === "string") &&
      (r.walkM === undefined || typeof r.walkM === "number"),
  );
  // Upgrade previous store selections without changing explicit Exit 7 searches.
  for (const r of ok) {
    if (r.stationId === "seomyeon" && r.exitNodeId === "exit7" && r.kind !== "exit" && isLotteStore(r.name)) {
      r.exitNodeId = "lotte_entrance";
      delete r.walkM;
      if (r.kind === "destination") r.key = "dest:seomyeon:롯데백화점";
    }
  }
  // De-duplicate in stored order too, in case an older build wrote duplicates.
  return ok.filter((r, i) => ok.findIndex((x) => x.key === r.key) === i).slice(0, max);
}
