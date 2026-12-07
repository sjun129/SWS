import type { Edge, Node, Station } from "../types.ts";

/** Walking speed for the heuristic (m/s). */
export const WALK_SPEED_MPS = 1.2;

export interface RouteOptions {
  /** Skip `stairs: true` edges (FR-ROUTE-02). */
  avoidStairs?: boolean;
}

/**
 * A* over directed edges, cost = edge.seconds (FR-ROUTE-01).
 * Heuristic = straight-line distance / WALK_SPEED_MPS when both nodes have `pos`, else 0
 * (photo-only graphs without pos degrade to Dijkstra). It stays admissible as long as
 * no edge's `seconds` is shorter than its straight-line length / 1.2 m/s.
 * Returns the edge list from `fromId` to `toId`, [] if they are equal, null if unreachable.
 */
export function findRoute(station: Station, fromId: string, toId: string, opts: RouteOptions = {}): Edge[] | null {
  const nodes = new Map<string, Node>(station.nodes.map((n) => [n.id, n]));
  const goal = nodes.get(toId);
  if (!nodes.has(fromId) || !goal) return null;
  if (fromId === toId) return [];

  const out = new Map<string, Edge[]>();
  for (const e of station.edges) {
    if (e.enabled === false || (opts.avoidStairs && e.stairs)) continue;
    const list = out.get(e.from);
    if (list) list.push(e);
    else out.set(e.from, [e]);
  }

  const h = (id: string): number => {
    const a = nodes.get(id)?.pos;
    const b = goal.pos;
    if (!a || !b) return 0;
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / WALK_SPEED_MPS;
  };

  const g = new Map<string, number>([[fromId, 0]]);
  const cameBy = new Map<string, Edge>();
  const open = new Set<string>([fromId]);

  while (open.size > 0) {
    // ponytail: linear scan for the min-f node, fine for station-sized graphs (<1k nodes); use a heap beyond that.
    let cur = "";
    let best = Infinity;
    for (const id of open) {
      const f = g.get(id)! + h(id);
      if (f < best) {
        best = f;
        cur = id;
      }
    }
    if (cur === toId) break;
    open.delete(cur);

    for (const e of out.get(cur) ?? []) {
      if (!nodes.has(e.to)) continue;
      const cost = g.get(cur)! + e.seconds;
      if (cost < (g.get(e.to) ?? Infinity)) {
        g.set(e.to, cost);
        cameBy.set(e.to, e);
        open.add(e.to);
      }
    }
  }

  if (!cameBy.has(toId)) return null;
  const path: Edge[] = [];
  for (let id = toId; id !== fromId; ) {
    const e = cameBy.get(id)!;
    path.push(e);
    id = e.from;
  }
  return path.reverse();
}

/** Sum of edge.seconds. */
export function routeSeconds(route: Edge[]): number {
  return route.reduce((s, e) => s + e.seconds, 0);
}
