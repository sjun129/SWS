"""Pure geometry for the VPS server (no torch / hloc imports, unit-tested in test_geometry.py).

Conventions (must match app/src/core/geo/align.ts and app/src/ar/capture.ts):
- Pose JSON {"position": [x, y, z], "rotation": [qx, qy, qz, qw]} of frame B in frame A = A_from_B.
- Request arPose = AR_from_cam with OpenGL camera axes (+x right, +y up, looks -z); AR world is y-up.
- Response pose = map_from_cam with OpenCV camera axes (+x right, +y down, looks +z), in the MAP frame:
  metres, y-up, defined per map by a similarity transform map_from_sfm (see MapFrame).
- Query images from ViroReact arrive in sensor-native orientation (usually landscape). Map images are
  upright, and SuperPoint/LightGlue are not rotation invariant, so the server rotates the query by a
  multiple of 90 degrees (chosen from gravity in arPose) and undoes that rotation in the result.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

GL_TO_CV = np.diag([1.0, -1.0, -1.0])  # OpenGL camera axes <-> OpenCV camera axes (self-inverse)


def quat_to_matrix(q) -> np.ndarray:
    x, y, z, w = np.asarray(q, dtype=float) / np.linalg.norm(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def matrix_to_quat(m: np.ndarray) -> list[float]:
    m = np.asarray(m, dtype=float)
    tr = np.trace(m)
    if tr > 0:
        s = np.sqrt(tr + 1.0) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    q = np.asarray(q) / np.linalg.norm(q)
    return [float(v) for v in q]


# --- upright rotation of the query image -------------------------------------------------------

# Rotating an image with np.rot90(img, 1) (90 deg counter-clockwise) maps pixel (x, y) of a WxH image
# to (y, W-1-x). In OpenCV camera coordinates that is p_rot = ROT1 @ p_orig.
ROT1 = np.array([[0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])


def upright_k(ar_rotation_q) -> int:
    """Number of np.rot90 steps that make gravity point down in the image (from arPose rotation)."""
    r_ar_glcam = quat_to_matrix(ar_rotation_q)
    up_gl = r_ar_glcam.T @ np.array([0.0, 1.0, 0.0])  # world up in OpenGL camera coords
    up_cv = GL_TO_CV @ up_gl
    d = np.array([up_cv[0], up_cv[1]])  # image-plane direction of "up" in pixel axes (x right, y down)
    best, best_k = -np.inf, 0
    for k in range(4):
        score = d @ np.array([0.0, -1.0])  # want up to point to -y (top of the image)
        if score > best:
            best, best_k = score, k
        d = np.array([d[1], -d[0]])  # direction after one more rot90
    return best_k


def rotate_intrinsics(fx, fy, cx, cy, w, h, k):
    """Intrinsics and size after np.rot90(image, k)."""
    for _ in range(k % 4):
        fx, fy, cx, cy, w, h = fy, fx, cy, w - 1 - cx, h, w
    return fx, fy, cx, cy, w, h


def rot_k(k) -> np.ndarray:
    """p_rotated_cam = rot_k(k) @ p_original_cam (OpenCV axes)."""
    return np.linalg.matrix_power(ROT1, k % 4)


# --- map frame -------------------------------------------------------------------------------------


@dataclass
class MapFrame:
    """map_from_sfm similarity: p_map = scale * R @ (p_sfm - origin)."""

    scale: float
    R: np.ndarray  # 3x3, rows = map axes expressed in SfM coords
    origin: np.ndarray  # SfM point that becomes the map origin

    def point(self, p_sfm) -> np.ndarray:
        return self.scale * self.R @ (np.asarray(p_sfm, dtype=float) - self.origin)

    def point_to_sfm(self, p_map) -> np.ndarray:
        return self.R.T @ (np.asarray(p_map, dtype=float) / self.scale) + self.origin

    def to_json(self) -> dict:
        return {"scale": self.scale, "R": self.R.tolist(), "origin": self.origin.tolist()}

    @classmethod
    def from_json(cls, d: dict) -> "MapFrame":
        return cls(float(d["scale"]), np.asarray(d["R"], dtype=float), np.asarray(d["origin"], dtype=float))


def map_pose_from_cam_from_world(R_cw: np.ndarray, t_cw: np.ndarray, frame: MapFrame, k: int = 0) -> dict:
    """SfM cam_from_world of the (possibly rotated) query camera -> response pose (map_from_cam, OpenCV
    axes) of the ORIGINAL, unrotated camera, in the metric y-up map frame."""
    # rotated camera: p_rot = R_cw p_world + t_cw ; original camera: p_orig = rot_k(k)^T p_rot
    R_orig_w = rot_k(k).T @ R_cw
    center_sfm = -R_cw.T @ t_cw  # rotation about the optical axis does not move the centre
    R_map_cam = frame.R @ R_orig_w.T  # camera->sfm, then sfm->map (scale does not affect rotation)
    return {"position": [float(v) for v in frame.point(center_sfm)], "rotation": matrix_to_quat(R_map_cam)}
