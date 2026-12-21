import {
  arToMap,
  composePose,
  computeArFromMap6Dof,
  invertPose,
  mapToAr,
  quatFromAxisAngle,
  quatMul,
  transformPoint,
  poseLerp,
} from "../geo/align";
import type { Pose, Quat, Vec3 } from "../types";

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

// Known AR_from_map: arbitrary rotation + translation.
const arFromMap: Pose = {
  rotation: quatMul(quatFromAxisAngle([0, 1, 0], 1.1), quatFromAxisAngle([1, 0.3, -0.2], 0.4)),
  position: [3.2, -1.5, 7.9],
};
// A camera (AR/OpenGL axes) somewhere in the map.
const mapFromCamGl: Pose = { rotation: quatFromAxisAngle([0.2, 1, 0.1], -2.3), position: [12.4, -3.1, 45] };
// What ARKit/ARCore reports for that camera, and what the server (OpenCV camera axes) returns.
const arPose = composePose(arFromMap, mapFromCamGl);
const vpsPose = composePose(mapFromCamGl, { rotation: [1, 0, 0, 0], position: [0, 0, 0] });

test("recovers the known AR_from_map transform", () => {
  const t = computeArFromMap6Dof(vpsPose, arPose);
  close(t.position, arFromMap.position);
  const sign = Math.sign(t.rotation[3] * arFromMap.rotation[3]) || 1; // q and -q are the same rotation
  close(t.rotation.map((v) => v * sign), arFromMap.rotation);
});

test("map <-> AR round trip within 1e-6", () => {
  const t = computeArFromMap6Dof(vpsPose, arPose);
  const pts: Vec3[] = [[0, 0, 0], [20, -10, 0], [35, 0, 62], [-22.5, -5, 3.3]];
  for (const p of pts) {
    close(mapToAr(t, p), transformPoint(arFromMap, p));
    close(arToMap(t, mapToAr(t, p)), p);
  }
});

test("invertPose composes to identity", () => {
  const id = composePose(arFromMap, invertPose(arFromMap));
  close(id.position, [0, 0, 0]);
  close(transformPoint(id, [1, 2, 3]), [1, 2, 3]);
});

test("poseLerp blends position and takes the short way round in rotation", () => {
  const a = { position: [0, 0, 0] as Vec3, rotation: [0, 0, 0, 1] as Quat };
  const b = { position: [2, 0, 0] as Vec3, rotation: [0, 0, 0, -1] as Quat }; // same rotation, flipped sign
  const m = poseLerp(a, b, 0.5);
  expect(m.position).toEqual([1, 0, 0]);
  expect(m.rotation.map((v) => Math.abs(v))).toEqual([0, 0, 0, 1]);
  expect(poseLerp(a, b, 1).position).toEqual([2, 0, 0]);
});
