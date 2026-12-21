/** Route geometry in the map frame: off-route distance, progress, nearest node. Pure functions. */
import type { Edge, Node, Station, Vec3 } from "../core/types.ts";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Closest point on segment ab to p, as the parameter t in [0, 1]. */
function segmentT(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  return len2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2));
}

export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Where p is along the polyline: index of the closest segment, the distance to it, and the
 * remaining length from the closest point to the end. A single point counts as a zero-length
 * segment; no points gives distance Infinity.
 */
export function polylineProgress(p: Vec3, pts: readonly Vec3[], segment: number | null = null): { segment: number; distance: number; remaining: number } {
  if (pts.length === 0) return { segment: 0, distance: Infinity, remaining: 0 };
  if (pts.length === 1) return { segment: 0, distance: dist(p, pts[0]), remaining: 0 };
  let best = { segment: 0, distance: Infinity, t: 0 };
  for (let i = segment ?? 0; i < pts.length - 1 && (segment === null || i === segment); i++) {
    const t = segmentT(p, pts[i], pts[i + 1]);
    const d = dist(p, lerp(pts[i], pts[i + 1], t));
    if (d < best.distance) best = { segment: i, distance: d, t };
  }
  let remaining = dist(pts[best.segment], pts[best.segment + 1]) * (1 - best.t);
  for (let i = best.segment + 1; i < pts.length - 1; i++) remaining += dist(pts[i], pts[i + 1]);
  return { segment: best.segment, distance: best.distance, remaining };
}

/** Projection onto the end of a segment can leave zero route metres while the user is far off to the side. */
export function distanceToArrival(feet: Vec3 | null, end: Vec3 | undefined, remaining: number): number {
  return feet && end ? Math.max(remaining, dist(feet, end)) : Infinity;
}

/** FR-ROUTE-03: distance from p to the route polyline (m). */
export function distanceToPolyline(p: Vec3, pts: readonly Vec3[]): number {
  return polylineProgress(p, pts).distance;
}

/** Route nodes in order: start node, then each edge's target. */
export function routeNodes(station: Station, route: readonly Edge[], fromId: string): Node[] {
  const byId = new Map(station.nodes.map((n) => [n.id, n]));
  return [fromId, ...route.map((e) => e.to)].map((id) => byId.get(id)).filter((n): n is Node => !!n);
}

/**
 * Route polyline in the map frame: node positions with each edge's `via` waypoints in between
 * (edges are directed, so via is always in walking order). `edgeOf[i]` is the route edge index of
 * segment i, so polylineProgress().segment maps back to an edge.
 */
export function routePoints(nodes: readonly Node[], route: readonly Edge[]): { pts: Vec3[]; edgeOf: number[] } {
  const pts: Vec3[] = [];
  const edgeOf: number[] = [];
  nodes.forEach((n, i) => {
    const via = (i > 0 && route[i - 1]?.via) || [];
    for (const p of [...via, ...(n.pos ? [n.pos] : [])]) {
      if (pts.length > 0) edgeOf.push(Math.max(0, i - 1));
      pts.push(p);
    }
  });
  return { pts, edgeOf };
}

/** Nearest node with a map position, or null. */
export function nearestNode(nodes: readonly Node[], p: Vec3): Node | null {
  let best: Node | null = null;
  let bestD = Infinity;
  for (const n of nodes) {
    if (!n.pos) continue;
    const d = dist(n.pos, p);
    if (d < bestD) [best, bestD] = [n, d];
  }
  return best;
}
