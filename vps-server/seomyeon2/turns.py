"""Diagnostic: walking heading of a video over time in the gravity frame (deg, CCW seen from +up) -> turn order/sign.
Mirror check: in the station diagram v5101 turns right (1호선 concourse -> 2호선 concourse westward) then left (exit 7, south)."""
import sys, numpy as np, pycolmap
from s2 import OUT, video_time, gravity
R = pycolmap.Reconstruction(OUT / sys.argv[1]); v = sys.argv[2]; C = {}; U = []
for i in R.reg_image_ids():
    im = R.images[i]; c = im.cam_from_world(); M = np.asarray(c.rotation.matrix()); C[im.name] = -M.T @ np.asarray(c.translation); U.append(-M[1])
up = gravity(np.array(list(C.values())), np.mean(U, 0)); e1 = np.cross(up, [1.0, 0, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(up, e1)
ns = sorted((n for n in C if n.startswith(v + "/")), key=video_time); t = np.array([video_time(n) for n in ns])
P = np.array([[C[n] @ e1, C[n] @ e2, C[n] @ up] for n in ns])
for a in np.arange(t[0], t[-1] - 20, 20):
    m = (t >= a) & (t < a + 20)
    if m.sum() < 5: continue
    d = P[m][-1, :2] - P[m][0, :2]
    print(f"{a:4.0f}-{a + 20:.0f}s heading {np.degrees(np.arctan2(d[1], d[0])):6.0f} deg  moved {np.linalg.norm(d):5.1f} u  height {P[m][:, 2].mean():6.2f}")
