"""Condition 3: fit the (metric, gravity-aligned) BA track onto the station diagram with a 2D rigid transform (rotation +
translation, scale fixed at 1) and draw it.  python overlay.py sfm-map pt1  -> viz/overlay_pt1.png, out/<model>/overlay.json
Floors from ARCore/BA height Y (camera, metres): bands in FLOOR_Y; a point in an AMBIGUOUS band may be on either floor.
Anchors (user, 12/9): the brick-floored passage (BRICK_T) starts at the 2호선 concourse west end centre (-120,-11.5), between
exits 7 and 9, and runs straight west on the concourse axis (y = -11.5); the Lotte part (marble, LOTTE_T on) starts at its
west end and is excluded from C3 (drawn separately). C3: >= 90 % of the station points inside their floor (3 m margin).
python overlay.py sfm-map pt1_drift --drift: diagnostic only, adds one parameter, a linear yaw drift w (deg / 1000 s): every
step of the track is turned by -w (t - BRICK_T) and re-integrated (VIO heading error grows ~linearly), then the rigid fit."""
import json, subprocess, sys, numpy as np, pycolmap
from pathlib import Path
from matplotlib.path import Path as MPath
from scipy.ndimage import distance_transform_edt
from scipy.optimize import minimize
from s3 import D, OUT, VIZ, name_t

args = [v for v in sys.argv[1:] if v != "--drift"]; DRIFT = "--drift" in sys.argv
model, tag = args[0], args[1]
BRICK_T, LOTTE_T = 1514.0, 1574.0   # read off the frames: cream station tiles to 1511 s, brick/granite 1514-1572 s, marble from 1574 s
FLOOR_Y = json.loads(args[2]) if len(args) > 2 else {"B3": [-9, 3.2], "B2": [3.2, 7.0], "B2|B1": [7.0, 9.0], "B1": [9.0, 99]}
SEGS = [(0, "s1", "B3 2호선 승강장"), (510, "s2", "B2 2호선 환승홀"), (810, "s3", "1호선 승강장"), (1170, "s4", "환승홀→1호선 대합실"),
        (1380, "s5", "2호선 대합실 서쪽"), (BRICK_T, "s6", "벽돌 통로"), (LOTTE_T, "s7", "롯데 구간")]

# ---- diagram geometry (as seomyeon2/scripts/overlay.py, from viz/clean_seomyeon.py) ----
L1_CENTER = np.array([[4, -62], [5, -30], [8, 0], [14, 25], [23, 50], [35, 75], [47, 98], [58, 122]], float)
def band(center, half):
    c = np.asarray(center, float); left, right = [], []
    for i, p in enumerate(c):
        d = c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]])
        left.append(p + n * half); right.append(p - n * half)
    return np.array(left + right[::-1])
rect = lambda e0, e1, n0, n1: np.array([[e0, n0], [e1, n0], [e1, n1], [e0, n1]], float)
stairs = [band([p, q], 1.75) for p, q in [((15, 30), (19, 42)), ((36, 80), (41, 90))]]
WEXT = rect(-200, -128, -15.5, -7.5)
FLOORS = {"B1": [rect(-128, 70, -23, 0), band(L1_CENTER + [10, 0], 10), WEXT] + stairs,
          "B2": [band(L1_CENTER + [6, 0], 6), rect(2, 28, -21, 5), rect(-90, 88, -21, 5)] + stairs,
          "B3": [rect(-135, 80, -16, -1)]}
X0, Y0, RES, W, H = -260.0, -130.0, 0.5, 780, 560
gx, gy = np.meshgrid(X0 + RES * np.arange(W), Y0 + RES * np.arange(H)); G = np.c_[gx.ravel(), gy.ravel()]
DIST = {}
for k, polys in FLOORS.items():
    m = np.zeros(len(G), bool)
    for P in polys: m |= MPath(P).contains_points(G)
    DIST[k] = np.maximum(distance_transform_edt(~m.reshape(H, W)) * RES - 3.0, 0)
def lookup(k, xy):
    i = np.clip(((xy[:, 1] - Y0) / RES).astype(int), 0, H - 1); j = np.clip(((xy[:, 0] - X0) / RES).astype(int), 0, W - 1)
    return np.min([DIST[f][i, j] for f in k.split("|")], axis=0)

# ---- track ----
R = pycolmap.Reconstruction(OUT / model); P = {}
for i in R.reg_image_ids():
    im = R.images[i]; P[name_t(im.name)] = im.projection_center()
T = np.array(sorted(P)); C = np.array([P[t] for t in T]); Y = C[:, 1]; AB = np.c_[C[:, 0], -C[:, 2]]  # ARCore (x, -z) = right-handed plan
fl = np.array([next(k for k, (a, b) in FLOOR_Y.items() if a <= y < b) for y in Y], object)
lot = T >= LOTTE_T; brick = (T >= BRICK_T) & ~lot; st = ~lot
fl[brick] = "B1"
i0 = int(np.argmin(np.abs(T - BRICK_T)))
def undrift(w):  # w rad/s, re-integrate the steps turned by -w (t - BRICK_T), anchored at BRICK_T
    if w == 0: return AB
    a = -w * (T[1:] - BRICK_T); d = np.diff(AB, axis=0); c, s = np.cos(a), np.sin(a)
    d = np.c_[c * d[:, 0] - s * d[:, 1], s * d[:, 0] + c * d[:, 1]]; P_ = np.vstack([[0, 0], np.cumsum(d, 0)])
    return P_ - P_[i0] + AB[i0]
def place(x, ab=None):
    th, tx, ty = x[:3]; ab = undrift(x[3] * 1e-3 * np.pi / 180) if ab is None else ab
    c, s = np.cos(th), np.sin(th); return ab @ np.array([[c, s], [-s, c]]) + [tx, ty]
def cost(x):
    xy = place(x); out = sum(np.minimum(lookup(k, xy[st & (fl == k)]), 30).sum() for k in set(fl[st])) / st.sum()
    b = xy[brick]; anc = np.linalg.norm(xy[i0] - [-120, -11.5]) + np.mean(np.abs(b[:, 1] + 11.5) + np.maximum(b[:, 0] + 120, 0))
    return out + 0.5 * anc
best = None
for th in np.radians(np.arange(0, 360, 5)):
    c, s = np.cos(th), np.sin(th); t0 = np.array([-120, -11.5]) - AB[i0] @ np.array([[c, s], [-s, c]])
    f = cost if DRIFT else (lambda x: cost([*x, 0.0]))
    r = minimize(f, [th, *t0, 0.0] if DRIFT else [th, *t0], method="Powell", options={"xtol": 1e-3, "ftol": 1e-5})
    if not DRIFT: r.x = np.r_[r.x, 0.0]
    if best is None or r.fun < best.fun: best = r
xy = place(best.x); dist = np.array([lookup(k, xy[[n]])[0] for n, k in enumerate(fl)]); inside = dist == 0
res = {"model": model, "drift_fit": DRIFT, "yaw_drift_deg_per_1000s": round(float(best.x[3]), 2), "cost": round(float(best.fun), 3), "rotation_deg": round(float(np.degrees(best.x[0])) % 360, 1),
       "translation": [round(float(v), 1) for v in best.x[1:]], "floor_y": FLOOR_Y, "brick_t": BRICK_T, "lotte_t": LOTTE_T,
       "points": int(len(T)), "lotte_points": int(lot.sum()), "inside_frac_station": round(float(inside[st].mean()), 3),
       "per_floor": {k: {"points": int(((fl == k) & st).sum()), "inside_frac": round(float(inside[(fl == k) & st].mean()), 3)} for k in sorted(set(fl[st]))},
       "per_segment": {}, "brick_start_xy": [round(float(v), 1) for v in xy[i0]], "lotte_start_xy": [round(float(v), 1) for v in xy[np.argmax(lot)]],
       "brick_axis_offset_median_m": round(float(np.median(np.abs(xy[brick][:, 1] + 11.5))), 2)}
for (t0, key, lab), t1 in zip(SEGS, [s[0] for s in SEGS[1:]] + [1e9]):
    m = (T >= t0) & (T < t1)
    res["per_segment"][f"{key} {t0:.0f}-{min(t1, T[-1]):.0f}s {lab}"] = {"points": int(m.sum()), "y_range": [round(float(Y[m].min()), 1), round(float(Y[m].max()), 1)],
        "floors": {k: int((fl[m] == k).sum()) for k in sorted(set(fl[m]))}, "inside_frac": None if key == "s7" else round(float(inside[m].mean()), 3)}
res["cond3"] = bool(inside[st].mean() >= 0.9)
res["outside_at_t"] = [round(float(t), 1) for t in T[st & ~inside]][::5][:60]
(OUT / model / f"overlay_{tag}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1)); print(json.dumps(res, ensure_ascii=False, indent=1))
# ---- draw (1 point per second per segment; panel from the floor: B1 -> y -1, B2 -> -8, B3 -> -14; B2|B1 -> nearer inside) ----
Tr = {}
for n, t in enumerate(T):
    key = next(k for t0, k, _ in reversed(SEGS) if t >= t0); f = fl[n]
    if "|" in f: f = min(f.split("|"), key=lambda k: lookup(k, xy[[n]])[0])
    if not Tr.get(key) or t - Tr[key][-1][0] >= 1.0: Tr.setdefault(key, []).append([float(t), float(xy[n, 0]), {"B1": -1, "B2": -8, "B3": -14}[f], float(-xy[n, 1])])
tj = VIZ / f"traj_{tag}.json"; tj.write_text(json.dumps({"trajectories": Tr, "fit": res}, ensure_ascii=False))
subprocess.run([str(Path.home() / "vps/.venv/bin/python"), str(D / "scripts/clean_pt.py"), str(VIZ / f"overlay_{tag}.png"), str(tj),
                f"{tag} {model}: ARCore 미터 스케일 고정, 회전+이동" + (f" + 선형 yaw 드리프트 {best.x[3]:.1f}°/1000 s (진단용)" if DRIFT else "") + f", 역 구간 {inside[st].mean():.0%}가 도면 안 (롯데 구간 제외)"], check=True)
