// Pure HUD math for the AR mini-map (Figma 07 compass). No React, no Viro.
import { arToMap, mapToAr, rotate } from "../core/geo/align.ts";
import type { Pose, Vec3 } from "../core/types.ts";

/**
 * Signed angle (rad) from where the camera looks to `targetMap`, measured on the AR floor plane
 * (AR frame is y-up, camera looks -z). 0 = straight ahead, +π/2 = to the right, ±π = behind.
 */
export function bearingTo(cam: Pose, arFromMap: Pose, targetMap: Vec3): number {
  const t = mapToAr(arFromMap, targetMap);
  const f = rotate(cam.rotation, [0, 0, -1]);
  const dx = t[0] - cam.position[0];
  const dz = t[2] - cam.position[2];
  return Math.atan2(-dx * f[2] + dz * f[0], dx * f[0] + dz * f[2]);
}

/**
 * Compass heading (rad, clockwise from north, in (-π, π]) of where the camera looks, from the VPS alignment.
 * `north` = geographic north as a map-frame floor vector [x, z] (Station.mapNorth); map frames are y-up and
 * right-handed, so east = [-north.z, north.x] (station frames: north [0, -1] -> east [1, 0], i.e. x east, z south).
 */
export function headingFromMap(cam: Pose, arFromMap: Pose, north: readonly [number, number]): number {
  const f = rotate(cam.rotation, [0, 0, -1]);
  const a = arToMap(arFromMap, cam.position);
  const b = arToMap(arFromMap, [cam.position[0] + f[0], cam.position[1] + f[1], cam.position[2] + f[2]]);
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const [nx, nz] = north;
  return Math.atan2(dx * -nz + dz * nx, dx * nx + dz * nz);
}

/**
 * One low-pass step for a heading (rad). Returns an unwrapped angle (keeps counting past ±π) so a rotation animation
 * never spins the long way round at north. `alpha` = share of the new reading.
 */
export function smoothHeading(prev: number | null, next: number, alpha = 0.2): number {
  if (prev === null) return next;
  const d = Math.atan2(Math.sin(next - prev), Math.cos(next - prev));
  return prev + alpha * d;
}

/** Yaw (rad) of a direction in a y-up frame, clockwise from -z (the frame's "north"), as seen from above. */
const yaw = (v: Vec3) => Math.atan2(v[0], -v[2]);

/**
 * Where the phone faces on the floor plane, as a yaw in the AR frame: the back camera's direction when the phone is
 * held up (AR posture), the top edge's when it lies flat (the camera then looks at the floor).
 */
export function facingYaw(cam: Pose): number {
  const fwd = rotate(cam.rotation, [0, 0, -1]);
  const top = rotate(cam.rotation, [0, 1, 0]);
  return Math.hypot(fwd[0], fwd[2]) >= Math.hypot(top[0], top[2]) ? yaw(fwd) : yaw(top);
}

/**
 * North of the AR frame from one compass reading (rad, of the phone's top edge, as Android reports it): the offset to
 * add to AR yaws to get compass headings. null while the phone is within 30° of upright, where the compass azimuth
 * of the top edge is unreliable (it points at the sky). Before VPS alignment the mini-map turns with AR tracking
 * (smooth) + this offset (absolute).
 */
export function compassOffset(cam: Pose, compassRad: number): number | null {
  const top = rotate(cam.rotation, [0, 1, 0]);
  return Math.hypot(top[0], top[2]) < 0.5 ? null : compassRad - yaw(top);
}
