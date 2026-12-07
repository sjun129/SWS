"""Unit tests for the error-prone geometry: upright rotation of the query and the map frame."""
import numpy as np
import pytest

from geometry import (GL_TO_CV, MapFrame, map_pose_from_cam_from_world, matrix_to_quat, quat_to_matrix,
                      rot_k, rotate_intrinsics, upright_k)

rng = np.random.default_rng(0)


def rand_rot():
    q = rng.normal(size=4)
    return quat_to_matrix(q / np.linalg.norm(q))


def project(K, p):
    fx, fy, cx, cy = K
    return np.array([fx * p[0] / p[2] + cx, fy * p[1] / p[2] + cy])


@pytest.mark.parametrize("k", [0, 1, 2, 3])
def test_rot90_pixels_match_rotated_camera(k):
    W, H = 640, 480
    K = (500.0, 510.0, 330.0, 235.0)
    img = rng.random((H, W))
    rot = np.rot90(img, k)
    fx, fy, cx, cy, w2, h2 = rotate_intrinsics(*K, W, H, k)
    assert rot.shape == (h2, w2)
    for _ in range(20):
        p = np.array([rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(2, 5)])
        u, v = np.round(project(K, p)).astype(int)
        if not (0 <= u < W and 0 <= v < H):
            continue
        u2, v2 = np.round(project((fx, fy, cx, cy), rot_k(k) @ p)).astype(int)
        assert rot[v2, u2] == img[v, u]


@pytest.mark.parametrize("roll_deg,expected_k", [(0, 0), (90, 1), (180, 2), (-90, 3), (10, 0), (100, 1)])
def test_upright_k_from_gravity(roll_deg, expected_k):
    # phone looking horizontally along -z (OpenGL), rolled about its optical axis by roll_deg
    a = np.radians(roll_deg)
    roll = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    k = upright_k(matrix_to_quat(roll))
    # after rotating by k, gravity-up must point to the top of the image
    up_cv = GL_TO_CV @ (roll.T @ np.array([0, 1.0, 0]))
    up_rot = rot_k(k) @ up_cv
    assert up_rot[1] < -0.7, (roll_deg, k)
    assert k == expected_k


def test_quat_roundtrip():
    for _ in range(50):
        R = rand_rot()
        assert np.allclose(quat_to_matrix(matrix_to_quat(R)), R, atol=1e-9)


def test_map_pose_recovers_original_camera():
    frame = MapFrame(3.2, rand_rot(), rng.normal(size=3))
    R_wc_orig = rand_rot()  # original camera -> sfm world
    c = rng.normal(size=3)
    for k in range(4):
        R_cw_rot = rot_k(k) @ R_wc_orig.T  # what PnP returns for the rotated query image
        t_cw_rot = -R_cw_rot @ c
        pose = map_pose_from_cam_from_world(R_cw_rot, t_cw_rot, frame, k)
        assert np.allclose(pose["position"], frame.point(c))
        assert np.allclose(quat_to_matrix(pose["rotation"]), frame.R @ R_wc_orig, atol=1e-9)


def test_map_frame_roundtrip_and_scale():
    frame = MapFrame(3.2, rand_rot(), rng.normal(size=3))
    a, b = rng.normal(size=3), rng.normal(size=3)
    assert np.isclose(np.linalg.norm(frame.point(a) - frame.point(b)), 3.2 * np.linalg.norm(a - b))
    assert np.allclose(frame.point_to_sfm(frame.point(a)), a)
    assert np.allclose(MapFrame.from_json(frame.to_json()).point(a), frame.point(a))
