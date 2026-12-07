/**
 * Camera pose conversions from ViroReact into the core Pose convention (see core/geo/align.ts):
 * Pose = AR_from_cam, quaternion [x, y, z, w], camera axes OpenGL style (+x right, +y up, looks -z).
 * Pure functions, no React / Viro imports.
 */
import { composePose, quatNormalize } from "../core/geo/align.ts";
import type { Pose, Quat, Vec3 } from "../core/types.ts";

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v: Vec3): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** Rotation matrix given by its columns (images of the x, y, z axes) -> unit quaternion. */
export function quatFromBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  const [m00, m10, m20] = x;
  const [m01, m11, m21] = y;
  const [m02, m12, m22] = z;
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  return quatNormalize(q);
}

/**
 * Camera pose from a position plus the camera's forward (-z) and up (+y) directions in the parent
 * frame. Up is re-orthogonalized against forward, so a slightly skewed pair still gives a rotation.
 * Used for Viro's onCameraTransformUpdate {position, forward, up} (AR frame).
 */
export function poseFromForwardUp(position: Vec3, forward: Vec3, up: Vec3): Pose {
  const f = norm(forward);
  const right = norm(cross(f, up));
  const u = cross(right, f);
  return { position: [...position], rotation: quatFromBasis(right, u, [-f[0], -f[1], -f[2]]) };
}

/**
 * 4x4 rigid transform in column-major order (m[col * 4 + row], VROMatrix4f::getArray()) -> Pose.
 * Used for captureVPSQueryFrame().worldFromCamera.
 */
export function poseFromColumnMajor(m: readonly number[]): Pose {
  return {
    position: [m[12], m[13], m[14]],
    rotation: quatFromBasis([m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]),
  };
}

/** 180° about x: OpenGL camera axes <-> OpenCV camera axes (self-inverse). */
const GL_TO_CV: Pose = { position: [0, 0, 0], rotation: [1, 0, 0, 0] };

/**
 * What a VPS server returns for a camera at `position` looking along `forward` (map frame, map +y
 * up): map_from_cam with OpenCV camera axes. Feeds the offline MockLocalizer.
 */
export function vpsPoseLookingAlong(position: Vec3, forward: Vec3, up: Vec3 = [0, 1, 0]): Pose {
  return composePose(poseFromForwardUp(position, forward, up), GL_TO_CV);
}
