"""Shared paths/helpers for the PocketTrack (ARCore) Seomyeon session (run from ~/vps/data/seomyeon3).
Image names: f/0012500.jpg = video frame at t = 12.500 s (track.json time of that frame index)."""
import json
from pathlib import Path
import numpy as np

D = Path.home() / "vps/data/seomyeon3"
SESSION = D / "PT_20261209_204125"
IMAGES, OUT, VIZ = D / "images", D / "out", D / "viz"
JUMP_T = 1286.24  # ARCore re-localisation jump (3.88 m, 2 deg) between 1286.24 and 1286.27 s: prior segment boundary
GL2CV = np.diag([1.0, -1.0, -1.0])  # ARCore camera (x right, y up, looks -z) -> OpenCV/COLMAP camera (x right, y down, looks +z)


def track():
    d = json.loads((SESSION / "track.json").read_text())
    return d, np.array(d["frames"], float)


def arcore_cam_from_world(row):
    """row = [t, px, py, pz, qx, qy, qz, qw, ...] (world_from_camera, OpenGL camera) -> (R, t) of COLMAP cam_from_world"""
    from scipy.spatial.transform import Rotation
    Rwc = Rotation.from_quat(row[4:8]).as_matrix() @ GL2CV
    return Rwc.T, -Rwc.T @ row[1:4]


def name_t(name):
    return int(name.split("/")[1][:7]) / 1000


def lines(f):
    return [l.strip() for l in (D / f).read_text().splitlines() if l.strip()]


def progress(msg):
    import datetime
    with open(D / "progress.md", "a") as f:
        f.write(f"- {datetime.datetime.now():%Y-%m-%d %H:%M} {msg}\n")


def parse_pw(spec):  # "525:-13.5,825:-4.6" -> [(525, -13.5), (825, -4.6)]: yaw (deg) for t < 525, then for t < 825, then 0
    return [tuple(float(v) for v in x.split(":")) for x in spec.split(",")] if spec else []


def yaw_of(t, w_deg_per_1000s=0.0, tref=1514.0, pw=()):
    """Yaw correction a(t) in rad: linear drift -w (t - tref) plus a piecewise-constant part (first segment whose end > t)."""
    t = np.asarray(t, float); a = -np.radians(w_deg_per_1000s) * 1e-3 * (t - tref)
    pc = np.zeros_like(t)
    for end, deg in reversed(pw): pc = np.where(t < end, np.radians(deg), pc)
    return a + pc


def rot_y(v, ang):  # turn vectors (n,3) about +Y by ang (rad); in plan coordinates (x, -z) this is counter-clockwise
    c, s = np.cos(ang), np.sin(ang); return np.c_[c * v[:, 0] + s * v[:, 2], v[:, 1], -s * v[:, 0] + c * v[:, 2]]


def undrift(F, w_deg_per_1000s, tref, pw=()):
    """Remove an ARCore yaw drift: every 30 Hz step of the track and every camera orientation is turned about +Y by
    a(t) = yaw_of(t) (linear part -w (t - tref) and/or piecewise-constant pw), positions re-integrated from the turned steps
    (fixed at tref). Scale and gravity are unchanged. Same convention as overlay.py --drift (plan coordinates (x, -z))."""
    F = F.copy(); t = F[:, 0]; a = yaw_of(t, w_deg_per_1000s, tref, pw)
    d = rot_y(np.diff(F[:, 1:4], axis=0), a[1:]); P = np.vstack([[0, 0, 0], np.cumsum(d, 0)])
    k = int(np.argmin(np.abs(t - tref))); F[:, 1:4] = P - P[k] + F[k, 1:4]
    from scipy.spatial.transform import Rotation
    F[:, 4:8] = (Rotation.from_rotvec(np.outer(a, [0, 1.0, 0])) * Rotation.from_quat(F[:, 4:8])).as_quat()
    return F


if __name__ == "__main__":  # self-check: zero drift is identity, drift keeps heights and step lengths
    _, F = track(); G = undrift(F, 0, 1514)
    assert np.allclose(G[:, 1:4], F[:, 1:4], atol=1e-6)
    H = undrift(F, -12.0, 1514)
    assert np.allclose(H[:, 2], F[:, 2], atol=1e-6)
    assert np.allclose(np.linalg.norm(np.diff(H[:, 1:4], axis=0), axis=1), np.linalg.norm(np.diff(F[:, 1:4], axis=0), axis=1), atol=1e-6)
    Q = undrift(F, 0, 1514, parse_pw("525:-13.5,825:-4.6"))
    k = int(np.argmin(np.abs(F[:, 0] - 1514))); assert np.allclose(Q[k:, 1:4], F[k:, 1:4], atol=1e-6)  # untouched after the last boundary
    assert np.max(np.linalg.norm(np.diff(Q[:, 1:4], axis=0), axis=1)) < 3.9  # continuous (only the 3.88 m ARCore jump remains)
    print("undrift ok")
