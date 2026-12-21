import type { Vec3, Station as SampleStation } from "../../core/types";
import { stations } from "../../data";
import { findRoute } from "../../core/route/astar";
import { distanceToArrival, distanceToPolyline, nearestNode, polylineProgress, routeNodes, routePoints } from "../route";
import sampleJson from "../../core/__tests__/fixtures/sample-station.json";
const sample = sampleJson as unknown as SampleStation;

const L: Vec3[] = [
  [0, 0, 0],
  [10, 0, 0],
  [10, 0, 10],
];

test("distance to polyline: on, beside, beyond the ends, degenerate", () => {
  expect(distanceToPolyline([5, 0, 0], L)).toBeCloseTo(0);
  expect(distanceToPolyline([5, 0, 3], L)).toBeCloseTo(3); // beside segment 0
  expect(distanceToPolyline([13, 0, 5], L)).toBeCloseTo(3); // beside segment 1
  expect(distanceToPolyline([-4, 3, 0], L)).toBeCloseTo(5); // before the start: to the endpoint
  expect(distanceToPolyline([1, 1, 1], [[1, 1, 1]])).toBe(0);
  expect(distanceToPolyline([0, 0, 0], [])).toBe(Infinity);
});

test("progress: segment and remaining length", () => {
  expect(polylineProgress([4, 0, 1], L)).toMatchObject({ segment: 0 });
  expect(polylineProgress([4, 0, 1], L).remaining).toBeCloseTo(16);
  expect(polylineProgress([11, 0, 7], L).remaining).toBeCloseTo(3);
});

test("route nodes and nearest node on sample data", () => {
  const st = sample;
  const route = findRoute(st, "p2_center", "exit7", { avoidStairs: true })!;
  const nodes = routeNodes(st, route, "p2_center");
  expect(nodes[0].id).toBe("p2_center");
  expect(nodes[nodes.length - 1].id).toBe("exit7");
  expect(nearestNode(nodes, [5, -9, 3])?.id).toBe("p2_elevator");
});

test("route points put via waypoints between nodes and map segments back to edges", () => {
  const n = (id: string, pos: Vec3) => ({ id, pos }) as never;
  const e = (from: string, to: string, via?: Vec3[]) => ({ from, to, via }) as never;
  const { pts, edgeOf } = routePoints(
    [n("a", [0, 0, 0]), n("b", [10, 0, 0]), n("c", [10, 0, 10])],
    [e("a", "b", [[5, 0, 2]]), e("b", "c")],
  );
  expect(pts).toEqual([[0, 0, 0], [5, 0, 2], [10, 0, 0], [10, 0, 10]]);
  expect(edgeOf).toEqual([0, 0, 1]);
  expect(edgeOf[polylineProgress([10, 0, 6], pts).segment]).toBe(1);
});

test("Lotte arrival requires proximity to the entrance even at the last segment", () => {
  const st = stations.seomyeon3b;
  const { pts } = routePoints(st.nodes, st.edges);
  const end = pts.at(-1)!, prev = pts.at(-2)!;
  const x = end[0] - prev[0], z = end[2] - prev[2];
  const scale = 8 / Math.hypot(x, z);
  const side: Vec3 = [end[0] - z * scale, end[1], end[2] + x * scale];
  const progress = polylineProgress(side, pts, pts.length - 2);
  expect(progress.remaining).toBeCloseTo(0);
  expect(distanceToArrival(side, end, progress.remaining)).toBeCloseTo(8);
  expect(distanceToArrival(end, end, 0)).toBe(0);
  expect(distanceToArrival(null, end, 0)).toBe(Infinity);
});
