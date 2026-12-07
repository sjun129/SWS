/**
 * AR <-> map frame alignment (FR-VPS-05).
 *
 * Frames
 * - AR frame: ARKit/ARCore world frame. Right-handed, y-up (gravity), meters, origin where
 *   the AR session started. AR camera axes (OpenGL style): +x right, +y up, camera looks -z.
 * - Map frame: COLMAP/hloc map of the station, metric scale (FR-MAP-03). Node `pos` is in
 *   this frame. Not assumed gravity-aligned; the full 6-DoF transform handles any rotation.
 *
 * Pose convention: a Pose {position, rotation} of frame B expressed in frame A is the rigid
 * transform A_from_B, i.e. p_A = rotate(rotation, p_B) + position. Quaternions are [x, y, z, w].
 * So the AR camera pose is AR_from_cam and the VPS pose is map_from_cam.
 *
 * Both poses must describe the same physical camera at the same instant, with the image
 * the server received (same orientation/rotation as `arPose` refers to).
 */
import type { Pose, Quat, Vec3 } from "../types.ts";

// --- tiny quaternion / vector helpers ---

export function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatConj([x, y, z, w]: Quat): Quat {
  return [-x, -y, -z, w];
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

export function quatFromAxisAngle(axis: Vec3, rad: number): Quat {
  const n = Math.hypot(axis[0], axis[1], axis[2]);
  const s = Math.sin(rad / 2) / n;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(rad / 2)];
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z] = quatMul(quatMul(q, [v[0], v[1], v[2], 0]), quatConj(q));
  return [x, y, z];
}

// --- rigid transforms (Pose = A_from_B) ---

/** p_A = T(p_B) */
export function transformPoint(t: Pose, p: Vec3): Vec3 {
  const r = rotate(t.rotation, p);
  return [r[0] + t.position[0], r[1] + t.position[1], r[2] + t.position[2]];
}

/** (A_from_B, B_from_C) -> A_from_C */
export function composePose(a: Pose, b: Pose): Pose {
  return { position: transformPoint(a, b.position), rotation: quatNormalize(quatMul(a.rotation, b.rotation)) };
}

/** A_from_B -> B_from_A */
export function invertPose(t: Pose): Pose {
  const qi = quatConj(t.rotation);
  const p = rotate(qi, t.position);
  return { position: [-p[0], -p[1], -p[2]], rotation: qi };
}

// --- the one place that knows the VPS server's convention ---

/** 180° about x: OpenCV camera axes (x right, y down, z forward) <-> OpenGL/AR camera axes. */
const CV_TO_GL: Quat = [1, 0, 0, 0];

/**
 * Converts the VPS result pose into map_from_arCam (camera with AR/OpenGL axes, in map frame).
 *
 * ASSUMPTION (adjust here once the real server exists): the server returns the camera pose
 * as map_from_cam (camera center + camera-to-map rotation) with OpenCV/COLMAP camera axes.
 * If it instead returns COLMAP's raw world-to-camera (qvec/tvec), wrap with invertPose().
 */
export function vpsPoseToMapFromArCamera(vpsPose: Pose): Pose {
  return { position: vpsPose.position, rotation: quatNormalize(quatMul(vpsPose.rotation, CV_TO_GL)) };
}

/**
 * T_ar_from_map = AR_from_cam ∘ (map_from_cam)^-1, from one VPS result and the AR camera pose
 * captured with the same frame.
 */
// ponytail: full 6-DoF from a single pose; VPS pitch/roll error tilts the whole path. Switch to
// yaw-only (keep AR gravity) once the map is known to be gravity-aligned.
export function computeArFromMap(vpsPose: Pose, arPose: Pose): Pose {
  return composePose(arPose, invertPose(vpsPoseToMapFromArCamera(vpsPose)));
}

/** Map-frame point (e.g. node.pos) -> AR scene position. */
export function mapToAr(arFromMap: Pose, point: Vec3): Vec3 {
  return transformPoint(arFromMap, point);
}

/** AR-frame point (e.g. camera position) -> map frame, for nearest-node / off-route checks. */
export function arToMap(arFromMap: Pose, point: Vec3): Vec3 {
  return transformPoint(invertPose(arFromMap), point);
}

/** Blend between two poses (t in [0, 1]): lerped position, normalized-lerped rotation (shortest way). */
export function poseLerp(a: Pose, b: Pose, t: number): Pose {
  const s = a.rotation.reduce((sum, v, i) => sum + v * b.rotation[i], 0) < 0 ? -1 : 1;
  return {
    position: a.position.map((v, i) => v + (b.position[i] - v) * t) as Vec3,
    rotation: quatNormalize(a.rotation.map((v, i) => v + (s * b.rotation[i] - v) * t) as Quat),
  };
}
