/** Data checks (NFR-MNT-02, NFR-ACC-04). Returns error messages; empty = valid. */
import { findRoute } from "./route/astar.ts";
import type { FareData, Station, Text, Trip } from "./types.ts";

const REQUIRED_LANGS = ["en", "zh-Hant"] as const;

function missingLangs(text: Text | undefined, where: string, errors: string[]): void {
  for (const l of REQUIRED_LANGS) if (!text?.[l]) errors.push(`${where}: missing ${l} text`);
}

export function validateStation(st: Station): string[] {
  const errors: string[] = [];
  const at = (s: string) => `${st.id}: ${s}`;
  const ids = new Set<string>();

  missingLangs(st.name, at("station name"), errors);
  for (const n of st.nodes) {
    if (ids.has(n.id)) errors.push(at(`duplicate node id "${n.id}"`));
    ids.add(n.id);
    missingLangs(n.name, at(`node "${n.id}" name`), errors);
    // A station with a VPS map is navigated in AR end to end, so every node needs map coordinates.
    if (st.vpsMapId && !(Array.isArray(n.pos) && n.pos.length === 3 && n.pos.every(Number.isFinite))) {
      errors.push(at(`node "${n.id}" has no valid pos (station has VPS map ${st.vpsMapId})`));
    }
  }
  for (const e of st.edges) {
    const edge = `edge ${e.from}->${e.to}`;
    if (!ids.has(e.from)) errors.push(at(`${edge}: unknown node "${e.from}"`));
    if (!ids.has(e.to)) errors.push(at(`${edge}: unknown node "${e.to}"`));
    if (typeof e.photo !== "string" || !e.photo) errors.push(at(`${edge}: missing photo`));
    if (e.via && !e.via.every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) {
      errors.push(at(`${edge}: via has an invalid point`));
    }
    if (!(e.seconds > 0)) errors.push(at(`${edge}: seconds must be > 0`));
  }
  for (const d of st.destinations) {
    if (!ids.has(d.exitNodeId)) errors.push(at(`destination "${d.name.en}": unknown exit node "${d.exitNodeId}"`));
    missingLangs(d.name, at(`destination "${d.exitNodeId}" name`), errors);
  }

  const platforms = st.nodes.filter((n) => n.type === "platform");
  const exits = st.nodes.filter((n) => n.type === "exit");
  for (const p of platforms) {
    for (const x of exits) {
      if (!findRoute(st, p.id, x.id)) errors.push(at(`exit "${x.id}" unreachable from platform "${p.id}"`));
    }
  }
  return errors;
}

export function validateTrips(trips: Trip[], stations: Record<string, Station>): string[] {
  const errors: string[] = [];
  for (const trip of trips) {
    missingLangs(trip.origin, `trip ${trip.id} origin`, errors);
    if (!stations[trip.destinationStationId]) errors.push(`trip ${trip.id}: unknown station "${trip.destinationStationId}"`);
    for (const leg of trip.legs) {
      if (leg.kind === "ride") continue;
      const st = stations[leg.stationId];
      const to = leg.kind === "transfer" ? leg.toNodeId : leg.exitNodeId;
      if (!st) errors.push(`trip ${trip.id}: unknown station "${leg.stationId}"`);
      else if (!findRoute(st, leg.fromNodeId, to)) errors.push(`trip ${trip.id}: no route ${leg.stationId} ${leg.fromNodeId}->${to}`);
    }
  }
  return errors;
}

export function validateFares(fares: FareData): string[] {
  const errors: string[] = [];
  for (const o of fares.options) {
    for (const f of ["name", "requirements", "howToPay"] as const) missingLangs(o[f], `fare ${o.id} ${f}`, errors);
    if (!o.source) errors.push(`fare ${o.id}: missing source`);
  }
  return errors;
}

export function validateAll(stations: Record<string, Station>, trips: Trip[], fares: FareData): string[] {
  return [...Object.values(stations).flatMap(validateStation), ...validateTrips(trips, stations), ...validateFares(fares)];
}
