import type { Pose, Vec3 } from "../../core/types";
import { stations } from "../../data";
import { dist, lerp, polylineProgress, routePoints } from "../route";
import { checkZone, recentCandidate, searchSection, searchStation, startPrior, suggestedArea, walkSegment } from "../zone";
import { groundPath } from "../ground";

const station = stations.seomyeon3b;
const { pts, edgeOf } = routePoints(station.nodes, station.edges);
const pose = (x: number, y: number): Pose => ({ position: [x, y, 0], rotation: [0, 0, 0, 1] });
const base = pose(0, 0);

test.each([0, 2, 4])("verify floor and two observations at demo start %i", (i) => {
  const node = station.nodes[i], start = node.pos!;
  const camera: Vec3 = [start[0], start[1] + 1.3, start[2]];
  const check = (candidate: Pose, pending: Pose | null) => checkZone(node.id, start, camera, candidate, null, pending);
  expect(check(pose(0, -3), null)).toBe("wrong_level");
  expect(check(base, null)).toBe("confirming");
  expect(check(base, pose(4, 0))).toBe("zone_jump");
  expect(check(base, pose(0.2, 0.2))).toBeNull();
});

test("walking upstairs is valid, even repeated false level fixes are not", () => {
  const check = (candidate: Pose) => checkZone("b_l2_platform", pts[0], [210, 4, 10], candidate, base, null);
  expect(check(base)).toBeNull();
  expect(check(pose(0, 3.1))).toBe("level_jump");
  expect(check(pose(6, 0))).toBe("zone_jump");
  expect(check({ position: [420, 0, 20], rotation: [0, 1, 0, 0] })).toBe("heading_jump");
});

test("walk the complete demo without skipping a level at crossings", () => {
  let segment: number | null = null;
  pts.forEach((p, i) => {
    segment = walkSegment(p, pts, edgeOf, segment);
    expect([i - 1, i]).toContain(segment);
  });
});

test("a noisy platform fix near the overhead concourse stays on the platform", () => {
  const feet: Vec3 = [271.56, -1.7, 15.56];
  const segment = walkSegment(feet, pts, edgeOf, 0);
  expect(edgeOf[segment]).toBe(0);
  const line = groundPath(pts, feet, -5.32, segment);
  expect(line.path.every(p => p[1] < -4)).toBe(true);
});

test("noisy walk from the platform continues past the transfer hall", () => {
  let seg: number | null = null;
  let tick = 0, worst = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const count = Math.ceil(dist(pts[i], pts[i + 1]) / 0.65);
    for (let j = 0; j < count; j++) {
      const p = lerp(pts[i], pts[i + 1], j / count);
      const phase = tick++ / 13;
      const measured: Vec3 = [p[0] + 1.2 * Math.cos(phase), p[1] + 0.45 * Math.sin(phase * 2), p[2] + 1.2 * Math.sin(phase)];
      seg = walkSegment(measured, pts, edgeOf, seg);
      worst = Math.max(worst, polylineProgress(p, pts, seg).distance);
    }
  }
  expect(worst).toBeLessThan(4);
  expect(edgeOf[seg!]).toBe(station.edges.length - 1);
});

test.each([0, 2, 4])("retries cover the selected section %i without accepting another level", i => {
  const from = station.nodes[i].id;
  const sectionRoute = routePoints(station.nodes.slice(i), station.edges.slice(i));
  const section = searchSection(from, sectionRoute.pts, sectionRoute.edgeOf);
  expect(section.at(-1)).toEqual(station.nodes[i + 1].pos);
  const start = section[0];
  const priors = [0, 2].map(misses => startPrior(start, section, misses));
  for (const p of section) {
    const cam: Vec3 = [p[0], p[1] + 1.3, p[2]];
    expect(priors.some(prior => dist(cam, prior.position) < prior.radiusM)).toBe(true);
    expect(checkZone(from, start, cam, base, null, base, section)).toBeNull();
    expect(checkZone(from, start, cam, pose(0, -3.5), null, base, section)).toBe("wrong_level");
  }
  expect(checkZone(from, start, [start[0], start[1]+1.3, start[2]+45], base, null, base, section)).toBe("outside_start");
});

test("a brief miss between two matching fixes need not restart confirmation", () => {
  const pending = { alignment: base, at: 1000 };
  const camera: Vec3 = [pts[0][0], pts[0][1] + 1.3, pts[0][2]];
  const verify = (now: number) => checkZone("b_l2_platform", pts[0], camera, base, null, recentCandidate(pending, now));
  expect(verify(4200)).toBeNull();
  expect(verify(9100)).toBe("confirming");
  expect(searchSection("b_b3_stairs", pts, edgeOf)).toEqual([]);
});

test("B1 above the Line 2 platform is suggested separately instead of snapping to B3", () => {
  const p: Vec3 = [271.39, 6.4, 15.78];
  expect(checkZone("b_l2_platform", pts[0], p, base, null, base)).toBe("wrong_level");
  const area = suggestedArea(p, station.nodes, pts, edgeOf)!;
  expect(area.id).toBe("b_l1_concourse");
  const i = station.nodes.indexOf(area);
  const route = routePoints(station.nodes.slice(i), station.edges.slice(i));
  const section = searchSection(area.id, route.pts, route.edgeOf);
  expect(checkZone(area.id, area.pos!, p, base, null, base, section)).toBeNull();
  expect(suggestedArea([260, 3.65, 14], station.nodes, pts, edgeOf)?.id).toBe("b_meet");
  expect(suggestedArea([260, 15, 14], station.nodes, pts, edgeOf)).toBeNull();
});

test("B1 store passage can be found beyond the platform search radius", () => {
  expect([0,1,2,3,4].map(searchStation)).toEqual([false,false,false,true,false]);
  for (const i of [9,10]) {
    const area = station.nodes[i];
    const route = routePoints(station.nodes.slice(i), station.edges.slice(i));
    const section = searchSection(area.id, route.pts, route.edgeOf);
    for (const p of section.slice(1,-1)) {
      const cam: Vec3 = [p[0], p[1]+1.3, p[2]];
      expect(suggestedArea(cam, station.nodes, pts, edgeOf)?.id).toBe(area.id);
      expect(checkZone(area.id, area.pos!, cam, base, null, base, section)).toBeNull();
      expect(checkZone("b_l2_platform", pts[0], cam, base, null, base)).toBe("wrong_level");
    }
  }
});
