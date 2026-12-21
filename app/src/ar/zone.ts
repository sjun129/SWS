import { arToMap } from "../core/geo/align.ts";
import type { Node, Pose, Vec3 } from "../core/types.ts";
import { dist, lerp, polylineProgress } from "./route.ts";

export const stackedMap = "seomyeon3-full-all";
const levelStarts = new Set(["b_l2_platform", "b_l2_hall", "b_l1_platform", "b_l1_concourse", "b_meet", "b_l2_concourse_w"]);

const passageStarts = new Set(["b_exit7_9", "b_brick"]);

// Periodically try the whole station when the assumed starting area is wrong.
// A match outside that area can only suggest a different start to the user.
export function searchStation(misses: number) {
  return misses >= 3 && misses % 4 === 3;
}

export type Candidate = { alignment: Pose; at: number };

export function recentCandidate(pending: Candidate | null, now: number) {
  return pending && now - pending.at <= 8000 ? pending.alignment : null;
}

export function searchSection(from: string, pts: Vec3[], edges: number[]) {
  if (passageStarts.has(from)) return pts.slice(0, edges.filter(e => e === 0).length + 1);
  if (!levelStarts.has(from)) return [];
  const next = edges.findIndex((edge, i) => edge !== 0 || Math.abs(pts[i + 1][1] - pts[0][1]) > 1.5);
  return next < 0 ? pts : pts.slice(0, next + 1);
}

// After two misses alternate the original search with the rest of the selected
// platform or hall. Do not expand to other station areas or across stairs.
export function startPrior(start: Vec3, section: Vec3[], misses: number) {
  if (section.length > 1 && misses >= 2 && misses % 2 === 0) {
    const end = section[section.length - 1];
    const center = lerp(start, end, 0.67);
    return { position: center, radiusM: Math.max(25, dist(center, end) + 6) };
  }
  return { position: start, radiusM: 25 };
}

// Compare transforms at the SAME camera pose, so walking, turning and climbing
// between exposures do not count as disagreement between VPS and ARCore.
export function checkZone(from: string, start: Vec3, camera: Vec3, candidate: Pose, current: Pose | null, pending: Pose | null, section: Vec3[] = []) {
  const p = arToMap(candidate, camera);
  if (!current) {
    if (passageStarts.has(from) && section.length > 1) {
      const feet: Vec3 = [p[0], p[1] - 1.3, p[2]];
      const { segment, distance } = polylineProgress(feet, section);
      if (distance > 6) return "outside_start";
      if (Math.abs(section[segment][1] - feet[1]) > 1.5) return "wrong_level";
    }
    if (levelStarts.has(from) && Math.abs(p[1] - start[1] - 1.3) > 1.5) return "wrong_level";
    if (Math.hypot(p[0] - start[0], p[2] - start[2]) > 25) {
      const feet: Vec3 = [p[0], p[1] - 1.3, p[2]];
      if ((!levelStarts.has(from) && !passageStarts.has(from)) || polylineProgress(feet, section).distance > 6) return "outside_start";
    }
    if (!pending) return "confirming";
  }
  const reference = current ?? pending!;
  const q = arToMap(reference, camera);
  const dot = Math.abs(reference.rotation[1] * candidate.rotation[1] + reference.rotation[3] * candidate.rotation[3]);
  if (Math.abs(p[1] - q[1]) > 1.5) return "level_jump";
  if (Math.hypot(p[0] - q[0], p[2] - q[2]) > (current ? 5 : 2.5)) return "zone_jump";
  if (dot < Math.cos((current ? 25 : 15) * Math.PI / 360)) return "heading_jump";
  return null;
}

// A strong match on another floor is a suggestion only. Choose the start
// of the matching walk, not the closest endpoint (which may be past a turn).
export function suggestedArea(position: Vec3, nodes: Node[], pts: Vec3[], edges: number[]) {
  const feet: Vec3 = [position[0], position[1] - 1.3, position[2]];
  let best = Infinity;
  let area: Node | null = null;
  for (let i = 0; i < edges.length; i++) {
    const node = nodes[edges[i]];
    if (!node?.pos || (!levelStarts.has(node.id) && !passageStarts.has(node.id))) continue;
    const floor = passageStarts.has(node.id) ? pts[i][1] : node.pos[1];
    if (Math.abs(floor - feet[1]) > 1.5) continue;
    const d = polylineProgress(feet, [pts[i], pts[i + 1]]).distance;
    if (d <= 6 && d < best) { area = node; best = d; }
  }
  return area;
}

// Stacked walkways cross in XZ. Start on the selected edge, then search only
// neighbouring segments along the walk, never the entire station on each tick.
export function walkSegment(feet: Vec3, pts: Vec3[], edges: number[], previous: number | null) {
  if (pts.length < 2) return 0;
  let lo = previous ?? 0, hi = lo + 1;
  if (previous === null) {
    while (edges[hi] === 0) hi++;
  } else {
    for (let m = 0; lo > 0 && m < 6; lo--) m += dist(pts[lo], pts[lo - 1]);
    for (let m = 0; hi < pts.length - 1 && m < 6; hi++) m += dist(pts[hi], pts[hi + 1]);
  }
  return lo + polylineProgress(feet, pts.slice(lo, hi + 1)).segment;
}
