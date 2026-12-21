/** Builds what ArScene draws (AR frame) from the route (map frame). Pure, no React. */
import { mapToAr } from "../core/geo/align.ts";
import { stepSentence, tx } from "../core/i18n/index.ts";
import type { Edge, Lang, Node, Pose, Station, Vec3 } from "../core/types.ts";
import type { ArSceneProps } from "./ArScene.tsx";
import { vpsPoseLookingAlong } from "./camera.ts";
import { stackedMap } from "./zone.ts";
import { groundPath } from "./ground.ts";
import { dist, routeNodes, routePoints } from "./route.ts";

/** Show arrows/sentences for action nodes within this distance of the camera (FR-AR-02). */
const ACTION_RADIUS_M = 15;
const LANDMARKS = new Set<Node["type"]>(["exit", "elevator", "gate"]);
// ponytail: node.pos is assumed to be on the floor and map +y to be up (true for the sample data);
// these heights are offsets along AR +y (gravity up). Tune once real map nodes exist.
const LINE_LIFT_M = 0.03;
const SENTENCE_HEIGHT_M = 1.6;
const LANDMARK_HEIGHT_M = 2.3;
/** Mock only: phone height above the start node. */
const CAMERA_HEIGHT_M = 1.4;

const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const UP: Vec3 = [0, 1, 0];

/** Horizontal unit direction a -> b, or null when b is straight above/below a. */
function flatDir(a: Vec3, b: Vec3): Vec3 | null {
  const n = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return n < 1e-6 ? null : [(b[0] - a[0]) / n, 0, (b[2] - a[2]) / n];
}

/** Floor chevron 1 m past `at`, pointing along `dir` (3 points for a polyline). */
function chevron(at: Vec3, dir: Vec3): Vec3[] {
  const side: Vec3 = [-dir[2], 0, dir[0]];
  const c = add(add(at, dir, 1), UP, LINE_LIFT_M * 2);
  return [add(add(c, dir, -0.2), side, 0.4), add(c, dir, 0.4), add(add(c, dir, -0.2), side, -0.4)];
}

export function sceneContent(
  station: Station,
  route: readonly Edge[],
  fromId: string,
  arFromMap: Pose,
  camMap: Vec3 | null,
  lang: Lang,
  camera: Vec3 | undefined,
  floorY: number | undefined,
  segment: number | null,
) {
  const nodes = routeNodes(station, route, fromId);
  const { pts } = routePoints(nodes, route);
  const world = pts.map((p) => mapToAr(arFromMap, p));
  const ground = camera && floorY !== undefined ? groundPath(world, camera, floorY, segment) : null;
  const path = (ground?.path ?? (station.vpsMapId === stackedMap ? [] : world)).map((p) => add(p, UP, LINE_LIFT_M));
  const ar = (n: Node) => add(mapToAr(arFromMap, n.pos!), UP, ground?.lift ?? 0);
  const arrows: Vec3[][] = [];
  const labels: ArSceneProps["labels"] = [];

  if (!ground && station.vpsMapId === stackedMap) return { path, arrows, labels, pull: 0 };
  route.forEach((edge, i) => {
    const [from, to] = [nodes[i], nodes[i + 1]];
    if (!from?.pos || !to?.pos) return;
    if (i > 0 && edge.action === "straight") return;
    if (camMap && dist(camMap, from.pos) > ACTION_RADIUS_M) return;
    const point = world[pts.indexOf(from.pos)];
    const distance = ground?.ahead.get(point);
    if (ground && distance === undefined) return;
    const a = ground ? ground.place(point, distance!) : point;
    const next = mapToAr(arFromMap, edge.via?.[0] ?? to.pos);
    const dir = flatDir(a, ground ? ground.place(next, distance! + dist(point, next)) : next);
    if (dir) arrows.push(chevron(a, dir));
    labels.push({ pos: add(a, UP, SENTENCE_HEIGHT_M), text: stepSentence(lang, edge, to), landmark: false });
  });

  for (const n of nodes) {
    if (!n.pos || !LANDMARKS.has(n.type)) continue;
    if (segment !== null && !ground?.ahead.has(world[pts.indexOf(n.pos)])) continue;
    const local = tx(n.name, lang);
    const text = n.name.ko && n.name.ko !== local ? `${local}\n${n.name.ko}` : local; // FR-AR-03
    labels.push({ pos: add(ar(n), UP, LANDMARK_HEIGHT_M), text, landmark: true });
  }
  return { path, arrows, labels, pull: ground?.pull ?? 0 };
}

/**
 * Pose the offline MockLocalizer returns: the phone held at the start node, facing the first edge.
 * With it the route starts at the user's feet and runs ahead, which is enough to try the screen
 * without a server. Every later fix answers the same pose, so relocalizing snaps back to the start.
 */
export function mockStartPose(station: Station, route: readonly Edge[], fromId: string): Pose {
  const [a, b] = routeNodes(station, route, fromId);
  const start = a?.pos ?? [0, 0, 0];
  const forward = (a?.pos && b?.pos && flatDir(a.pos, b.pos)) || [0, 0, -1];
  return vpsPoseLookingAlong(add(start, UP, CAMERA_HEIGHT_M), forward);
}
