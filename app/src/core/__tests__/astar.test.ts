import { stations } from "../../data";
import { findRoute, routeSeconds } from "../route/astar";
import type { Station } from "../types";
import sampleJson from "./fixtures/sample-station.json";
import type { Station as SampleStation } from "../types";
const sample = sampleJson as unknown as SampleStation;

const seomyeon = sample;
const path = (r: ReturnType<typeof findRoute>) => r && [r[0].from, ...r.map((e) => e.to)];

test("shortest path by seconds (stairs, since the faster escalator is disabled)", () => {
  const r = findRoute(seomyeon, "p2_center", "exit7");
  expect(path(r)).toEqual([
    "p2_center", "p2_stairs_foot", "b1_stairs_top", "b1_concourse",
    "gate_east", "b1_exit_hall", "exit7_stairs_foot", "exit7",
  ]);
  expect(routeSeconds(r!)).toBe(150);
});

test("avoidStairs picks the elevators", () => {
  const r = findRoute(seomyeon, "p2_center", "exit7", { avoidStairs: true })!;
  expect(r.some((e) => e.stairs)).toBe(false);
  expect(path(r)).toEqual([
    "p2_center", "p2_elevator", "b1_elevator", "b1_concourse",
    "gate_east", "b1_exit_hall", "exit7_elevator", "exit7",
  ]);
});

test("disabled edge is skipped; enabling it changes the route", () => {
  const enabled: Station = { ...seomyeon, edges: seomyeon.edges.map((e) => ({ ...e, enabled: true })) };
  expect(path(findRoute(enabled, "p2_center", "b1_concourse"))).toEqual([
    "p2_center", "p2_escalator_foot", "b1_escalator_top", "b1_concourse",
  ]);
  expect(path(findRoute(seomyeon, "p2_center", "b1_concourse"))).toEqual([
    "p2_center", "p2_stairs_foot", "b1_stairs_top", "b1_concourse",
  ]);
});

test("null when unreachable or unknown; [] when already there", () => {
  expect(findRoute(seomyeon, "exit7", "p2_center")).toBeNull(); // edges are directed
  expect(findRoute(seomyeon, "p2_center", "exit5", { avoidStairs: true })).toBeNull(); // exit 5 is stairs-only
  expect(findRoute(seomyeon, "p2_center", "nope")).toBeNull();
  expect(findRoute(seomyeon, "p2_center", "p2_center")).toEqual([]);
});

test("works without pos (heuristic 0)", () => {
  expect(path(findRoute(stations.sasang, "bgl_platform", "l2_platform"))).toEqual([
    "bgl_platform", "bgl_concourse", "bgl_gate", "transfer_walkway",
    "l2_entrance", "l2_concourse", "l2_gate", "l2_platform",
  ]);
});
