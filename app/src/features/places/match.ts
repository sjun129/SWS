// Place search → app data: which supported origin a place starts from, and which station exit a place is reached by.
// Pure functions (FR-TRIP-*): screens feed them Kakao results or the current location.
import { plainLabel, tx, type UiLang } from "../../core/i18n/index.ts";
import type { Destination, LatLon, Node, Station, Trip } from "../../core/types.ts";

export type Place = LatLon & { id: string; name: string; address: string; category: string };

/** A destination this far (m, straight line) from the nearest station is out of range for indoor guidance. */
export const MAX_DEST_M = 1000;
/** A start point this far (m) from every supported origin station isn't a supported origin. */
export const MAX_ORIGIN_M = 1500;

const R = 6_371_000;
export function distanceM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Place in a station's local frame (m): x east, z south, as node pos (ponytail: flat-earth, fine within a few km). */
function toLocal(origin: LatLon, p: LatLon): { x: number; z: number } {
  const mPerDegLat = (Math.PI / 180) * R;
  return { x: (p.lon - origin.lon) * mPerDegLat * Math.cos((origin.lat * Math.PI) / 180), z: -(p.lat - origin.lat) * mPerDegLat };
}

/**
 * How far place `p` is from exit node `exit` of `station` (m). The one place that decides "nearest exit": straight line
 * for now (ponytail: ignores streets and crossings; swap in a walking-distance lookup here when there is one).
 */
export function exitDistanceM(station: Station & { geo: LatLon }, exit: Node, p: LatLon): number {
  const { x, z } = toLocal(station.geo, p);
  return exit.pos ? Math.hypot(exit.pos[0] - x, exit.pos[2] - z) : Infinity;
}

/** Exit node of `station` nearest to `p` (by exitDistanceM), with that distance. */
export function nearestExit(station: Station, p: LatLon): { exitNodeId: string; distanceM: number } | null {
  if (!station.geo) return null;
  const geoStation = station as Station & { geo: LatLon };
  let best: { exitNodeId: string; distanceM: number } | null = null;
  for (const n of station.nodes) {
    if (n.type !== "exit" || !n.pos) continue;
    const d = exitDistanceM(geoStation, n, p);
    if (!best || d < best.distanceM) best = { exitNodeId: n.id, distanceM: d };
  }
  return best;
}

/** The exit a destination is guided to: nearest to its location, or its fallback exit when it has none. */
export function exitFor(station: Station, d: Destination): { exitNodeId: string; distanceM?: number } {
  if (d.exitNodeId === "lotte_entrance") return { exitNodeId: d.exitNodeId };
  return (d.geo && nearestExit(station, d.geo)) || { exitNodeId: d.exitNodeId };
}

export type DestMatch =
  | { kind: "ok"; stationId: string; exitNodeId: string; walkM?: number }
  | { kind: "unsupported"; nearestStationId: string; distanceM: number }
  | { kind: "none" };

/** Supported station + exit for a destination place. Use every station with coordinates. */
export function isLotteStore(name: string): boolean {
  return /롯데백화점|lottedep(?:artment|t)store|樂天百貨/i.test(plainLabel(name).replace(/[\s.]/g, ""));
}

export function matchDestination(p: LatLon & { name?: string }, stations: Record<string, Station>): DestMatch {
  const ids = Object.keys(stations).filter((id) => stations[id]?.geo);
  const ranked = ids.map((id) => ({ id, d: distanceM(stations[id].geo!, p) })).sort((a, b) => a.d - b.d);
  const near = ranked[0];
  if (!near) return { kind: "none" };
  const store = stations[near.id].destinations.find(d => d.exitNodeId === "lotte_entrance");
  if (store?.geo && p.name && isLotteStore(p.name) && distanceM(store.geo, p) < 300) {
    return { kind: "ok", stationId: near.id, exitNodeId: store.exitNodeId };
  }
  const exit = nearestExit(stations[near.id], p);
  if (!exit || near.d > MAX_DEST_M) return { kind: "unsupported", nearestStationId: near.id, distanceM: near.d };
  return { kind: "ok", stationId: near.id, exitNodeId: exit.exitNodeId, walkM: exit.distanceM };
}

export type OriginMatch = { kind: "ok"; originId: string } | { kind: "unsupported"; nearestOriginId: string; distanceM: number } | { kind: "none" };

/** Supported trip origin for a start place (current location or a searched place). */
export function matchOrigin(p: LatLon, trips: Trip[]): OriginMatch {
  const ranked = trips
    .filter((t) => t.originGeo)
    .map((t) => ({ id: t.originId, d: distanceM(t.originGeo!, p) }))
    .sort((a, b) => a.d - b.d);
  const near = ranked[0];
  if (!near) return { kind: "none" };
  return near.d <= MAX_ORIGIN_M ? { kind: "ok", originId: near.id } : { kind: "unsupported", nearestOriginId: near.id, distanceM: near.d };
}

/** Kakao Local keyword-search document → Place; null when it has no usable coordinates. */
export function fromKakao(doc: unknown): Place | null {
  if (!doc || typeof doc !== "object") return null;
  const d = doc as Record<string, unknown>;
  const lat = Number(d.y);
  const lon = Number(d.x);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0) || !str(d.place_name)) return null;
  return {
    id: str(d.id) || `${lat},${lon}`,
    name: str(d.place_name),
    address: str(d.road_address_name) || str(d.address_name),
    category: str(d.category_group_name) || str(d.category_name).split(" > ").pop() || "",
    lat,
    lon,
  };
}

export type LocalHit =
  | { kind: "destination"; stationId: string; exitNodeId: string; walkM?: number; label: string; sub: string; key: string }
  | { kind: "exit"; stationId: string; exitNodeId: string; label: string; sub: string }
  | { kind: "station"; stationId: string; label: string; sub: string };

/** Stable identity of a data destination (any UI language), for recents. */
export const destKey = (stationId: string, d: Destination) => `dest:${stationId}:${d.name.ko ?? d.name.en ?? d.exitNodeId}`;

const norm = (s: string) => s.toLowerCase().replace(/[\s·.()（）-]/g, "");

/** App-data matches for a typed query (destinations, exits, stations of trip-end stations), shown above search results. */
export function localMatches(query: string, stations: Record<string, Station>, lang: UiLang, limit = 5): LocalHit[] {
  const q = norm(query);
  if (!q) return [];
  const hit = (texts: (string | undefined)[]) => texts.some((t) => t && norm(t).includes(q));
  const out: LocalHit[] = [];
  for (const [id, st] of Object.entries(stations)) {
    const stName = tx(st.name, lang);
    const exitName = (exitId: string) => {
      const n = st.nodes.find((x) => x.id === exitId);
      return n ? tx(n.name, lang) : exitId;
    };
    if (hit([...Object.values(st.name), st.name.ko && `${st.name.ko}역`])) out.push({ kind: "station", stationId: id, label: stName, sub: st.lines.map((l) => `${l}`).join(" · ") });
    for (const d of st.destinations) {
      if (!hit([...Object.values(d.name), ...d.aliases])) continue;
      const exit = exitFor(st, d);
      out.push({ kind: "destination", stationId: id, exitNodeId: exit.exitNodeId, walkM: exit.distanceM, label: tx(d.name, lang), sub: `${stName} · ${exitName(exit.exitNodeId)}`, key: destKey(id, d) });
    }
    for (const n of st.nodes)
      if (n.type === "exit" && hit([...Object.values(n.name), n.id])) out.push({ kind: "exit", stationId: id, exitNodeId: n.id, label: `${stName} ${tx(n.name, lang)}`, sub: stName });
  }
  // Destinations first (what people type), then exits, then the station itself.
  const rank = { destination: 0, exit: 1, station: 2 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]).slice(0, limit);
}
