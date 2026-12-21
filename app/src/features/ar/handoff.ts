import { findRoute } from "../../core/route/astar.ts";
import type { Station } from "../../core/types.ts";
import { stations } from "../../data/index.ts";

// Seomyeon's estimated node positions (seomyeon.json) aren't in any VPS map frame, so live AR there runs on the
// map-aligned route B (data/seomyeon3-demo-b.json, map seomyeon3-full-all: B3 Line 2 platform → Lotte Dept. Store by
// exit 7), started where the rider gets off. The photo guide stays on seomyeon.json and is the fallback.
type Handoff = {
  exits: readonly string[]; // destination exits the AR route serves
  station: string;
  entries: Readonly<Record<string, string>>; // photo-route start (platform) → AR route start
  to: string;
  // AR node → photo-route nodes a rider there is at or about to reach, best first. The topologies differ (route B walks
  // Line 2 riders through the Line 1 platform), so falling back to photos resumes at the nearest photo step.
  photoNode: Readonly<Record<string, readonly string[]>>;
};
export const AR_HANDOFF: Readonly<Record<string, Handoff>> = {
  seomyeon: {
    exits: ["lotte_entrance"],
    station: "seomyeon3b",
    entries: { l2_platform: "b_l2_platform", l1_platform: "b_l1_platform" },
    to: "b_lotte",
    photoNode: {
      b_l2_platform: ["l2_platform"],
      b_b3_stairs: ["l2_platform_esc", "l2_platform"],
      b_l2_hall: ["l2_b2_hall", "l2_platform"],
      b_l1_stairs: ["l1_platform", "l2_b2_hall", "l2_platform"],
      b_l1_platform: ["l1_platform", "l2_b2_hall", "l2_platform"],
      b_b1_stairs: ["l1_platform", "l2_b2_hall", "l2_platform"],
      b_l1_concourse: ["b1_paid_area"],
      b_meet: ["b1_paid_area"],
      b_l2_concourse_w: ["b1_paid_area"],
      b_exit7_9: ["b1_west_hall"],
      b_brick: ["lotte_passage"],
      b_lotte: ["lotte_passage"],
    },
  },
};

export type ArTarget = { station: string; from: string; to: string };
type RouteParams = { station: string; from: string; to: string; noStairs?: string };

/** Live AR for the route `from → to` at `station`, or null when there is none (or not without stairs). */
export function arTarget(station: Station, from: string, to: string, avoidStairs = false): ArTarget | null {
  const target = station.vpsMapId ? { station: station.id, from, to } : handoffTarget(station.id, from, to);
  return target && findRoute(stations[target.station], target.from, target.to, { avoidStairs }) ? target : null;
}

function handoffTarget(stationId: string, from: string, to: string): ArTarget | null {
  const h = AR_HANDOFF[stationId];
  const start = h?.exits.includes(to) ? h.entries[from] : undefined;
  return start ? { station: h.station, from: start, to: h.to } : null;
}

/** AR route node to start from for a rider at photo-route node `photoNode` (switching mid-way), if one matches. */
export function arStartAt(photoStation: string, photoNode: string): string | undefined {
  const handoff = AR_HANDOFF[photoStation];
  // Several AR nodes share a photo fallback. Prefer the actual boarding platform.
  if (handoff?.entries[photoNode]) return handoff.entries[photoNode];
  const map = handoff?.photoNode ?? {};
  return Object.keys(map).find((arNode) => map[arNode][0] === photoNode);
}

/** /ar params for `target`. A handoff also carries the photo route (`resume`) for arrival and the photo fallback. */
export function arParams(target: ArTarget, photo: RouteParams): Record<string, string> {
  const noStairs: Record<string, string> = photo.noStairs ? { noStairs: photo.noStairs } : {};
  if (target.station === photo.station) return { station: photo.station, from: target.from, to: target.to, ...noStairs };
  const resume = JSON.stringify({ station: photo.station, from: photo.from, to: photo.to, ...noStairs });
  return { station: target.station, from: target.from, to: target.to, ...noStairs, resume };
}

/** Photo-guide step to resume at for a rider last seen at AR node `arNode` (0 when unknown). */
export function resumeStep(photo: RouteParams, arNode: string): number {
  const station = stations[photo.station];
  const route = station && findRoute(station, photo.from, photo.to, { avoidStairs: photo.noStairs === "1" });
  if (!route) return 0;
  for (const id of AR_HANDOFF[photo.station]?.photoNode[arNode] ?? []) {
    const i = route.findIndex((e) => e.from === id);
    if (i >= 0) return i;
  }
  return 0;
}
