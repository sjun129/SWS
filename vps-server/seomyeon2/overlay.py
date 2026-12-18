"""Conditions 3-4: fit the gravity-aligned camera tracks onto the station diagram (viz/clean_seomyeon.py
geometry, metres E/N, origin OSM station node) with a 2D similarity (rotation, scale, translation; scale free)
and draw them.  python overlay.py <model dir under out/> <N> [--segs 0,1]
Objective = distance of track points outside their floor's walkable area (3 m margin)
          + distance from the certain part of the route to the nearest track point (stops the fit from shrinking):
            B1 1호선 대합실 (from the B1<->B2 stair south) -> junction (16,-11) -> 2호선 대합실 west to (-120,-11).
Floors from height: B1 = highest level (y > -6.5 m), B2 down to -11.5 m, B3 below.
Lotte department store part (beyond the B1 west end, see LOTTE) is excluded from the fit and C3/C4, drawn as <video>L.
Writes viz/overlay_<tag>.png, viz/traj_<tag>.json (tag = iterN or N as given), out/<model>/overlay.json"""
import argparse, json, subprocess, numpy as np, pycolmap
from pathlib import Path
from matplotlib.path import Path as MPath
from scipy.ndimage import distance_transform_edt
from scipy.optimize import minimize
from s2 import D, OUT, SEGS, manifest, segment_of, video_time, gravity

ap = argparse.ArgumentParser(); ap.add_argument("model"); ap.add_argument("n"); ap.add_argument("--segs", default="0,1")
a = ap.parse_args()
V = D / "viz"; man = manifest()

# ---- diagram geometry (copied from viz/clean_seomyeon.py) ----
L1_CENTER = np.array([[4, -62], [5, -30], [8, 0], [14, 25], [23, 50], [35, 75], [47, 98], [58, 122]], float)


def band(center, half):
    c = np.asarray(center, float); left, right = [], []
    for i, p in enumerate(c):
        d = c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]])
        left.append(p + n * half); right.append(p - n * half)
    return np.array(left + right[::-1])


rect = lambda e0, e1, n0, n1: np.array([[e0, n0], [e1, n0], [e1, n1], [e0, n1]], float)
STAIRS = [((15, 30), (19, 42)), ((36, 80), (41, 90))]
stairs = [band([p, q], 1.75) for p, q in STAIRS]
WEXT = rect(-200, -128, -15.5, -7.5)  # brick-floored passage: straight on west from the concourse west end centre between exits 7 and 9
                                      # (user, 12/9 correction), ~8 m wide, not on the diagram; length unknown (80 m allowed)
FLOORS = [[rect(-128, 70, -23, 0), band(L1_CENTER + [10, 0], 10), WEXT] + stairs,               # B1
          [band(L1_CENTER + [6, 0], 6), rect(2, 28, -21, 5), rect(-90, 88, -21, 5)] + stairs,      # B2
          [rect(-135, 80, -16, -1)]]                                                              # B3
X0, Y0, RES, W, H = -260.0, -130.0, 0.5, 780, 560
gx, gy = np.meshgrid(X0 + RES * np.arange(W), Y0 + RES * np.arange(H))
G = np.c_[gx.ravel(), gy.ravel()]
DIST = []  # metres outside the walkable area (+3 m margin), per floor
for polys in FLOORS:
    m = np.zeros(len(G), bool)
    for P in polys: m |= MPath(P).contains_points(G)
    DIST.append(np.maximum(distance_transform_edt(~m.reshape(H, W)) * RES - 3.0, 0))


def lookup(f, xy):
    i = np.clip(((xy[:, 1] - Y0) / RES).astype(int), 0, H - 1); j = np.clip(((xy[:, 0] - X0) / RES).astype(int), 0, W - 1)
    return DIST[f][i, j] if np.isscalar(f) else np.choose(f, [d[i, j] for d in DIST])


def polyline(pts, step=2.0):
    out = []
    for p, q in zip(pts[:-1], pts[1:]):
        p, q = np.asarray(p, float), np.asarray(q, float); n = max(int(np.linalg.norm(q - p) / step), 1)
        out += [p + (q - p) * k / n for k in range(n)]
    return np.array(out + [np.asarray(pts[-1], float)])


L1B1 = L1_CENTER + [10, 0]
ROUTES = {"stair S (17,36)": polyline([[24, 30], [18, 0], [16, -11], [-120, -11]]),
          "stair N (38,85)": polyline([[45, 85], [33, 50], [24, 25], [18, 0], [16, -11], [-120, -11]])}

# ---- tracks in a gravity frame ----
R = pycolmap.Reconstruction(OUT / a.model); P = {}
for i in R.reg_image_ids():
    im = R.images[i]; c = im.cam_from_world(); Rm = np.asarray(c.rotation.matrix()); P[im.name] = (-Rm.T @ np.asarray(c.translation), Rm)
_fs = {SEGS[int(k)] for k in a.segs.split(",")}  # up from the fitted walks only: a weakly linked cluster must not tilt it
_PP = [p for n, p in P.items() if segment_of(n, man) in _fs] or list(P.values())
up = gravity(np.array([p[0] for p in _PP]), np.mean([-p[1][1] for p in _PP], 0))
e1 = np.cross(up, [1.0, 0, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(up, e1)  # (e1, e2, up) right-handed like (E, N, Up)
fit_segs = {SEGS[int(k)] for k in a.segs.split(",")}
key = lambda n: n.split("/")[0] if video_time(n) is not None else f"ph{SEGS.index(segment_of(n, man))}"  # photos: one track per segment
tm = lambda n: video_time(n) if video_time(n) is not None else float(n[11:15])  # photos/IMG_xxxx.jpg are chronological
names = sorted(P, key=lambda n: (key(n), tm(n)))
AB = np.array([[P[n][0] @ e1, P[n][0] @ e2] for n in names]); Hh = np.array([P[n][0] @ up for n in names])
seg = np.array([segment_of(n, man) for n in names])
# Lotte part (not on the diagram; kept in the map): video -> first second beyond the station, read off the frames
# (v5101: cream station tiles until 480 s, brick-pattern arcade from ~495 s, Lotte marble from 640 s; v5109 is a pan inside Lotte;
# v5194 starts in the station). Photos take the label of the nearest video frame in 3D.
LOTTE = {"v5101": 640.0, "v5109": 0.0}  # v5101 495-640 s = brick-floored exit 7 passage (matches v5194 0-30 s), marble = Lotte
C3d = np.array([P[n][0] for n in names]); isv = np.array([video_time(n) is not None for n in names])
lot = np.array([bool(isv[k]) and key(n) in LOTTE and tm(n) >= LOTTE[key(n)] for k, n in enumerate(names)])
vi = np.where(isv)[0]
for k in np.where(~isv)[0]: lot[k] = lot[vi[np.argmin(np.linalg.norm(C3d[vi] - C3d[k], axis=1))]]
fitm = np.isin(seg, list(fit_segs)) & ~lot
# anchors (user, 12/9 corrected): the brick passage starts at the concourse west end centre (-120,-11.5) (~495 s) and runs straight
# west on the concourse axis; Lotte (640 s) starts at its west end. Also fixes the corridor direction (180 deg ambiguity).
CONN = np.array([-128.0, -11.5])
def _at(v, t):
    ks = [k for k, n in enumerate(names) if key(n) == v]
    return min(ks, key=lambda k: abs(tm(names[k]) - t)) if ks else None
ANCH_T = [("v5101", 495.0, (-120.0, -11.5))]
WEST_T = [("v5101", t) for t in (560.0, 600.0, 639.0)]  # on the axis (y = -11.5), west of x = -128
WEST = [k for k in (_at(v, t) for v, t in WEST_T) if k is not None]
ANCH = [k for k in (_at(v, t) for v, t, _ in ANCH_T)]; ANCH_XY = np.array([xy for _, _, xy in ANCH_T])
ANCH, ANCH_XY = [k for k in ANCH if k is not None], ANCH_XY[[k is not None for k in ANCH]]
htop = np.percentile(Hh[fitm], 95)


def place(x, ab=AB, hh=Hh):
    th, ls, tx, ty = x; s = np.exp(ls); c, si = np.cos(th), np.sin(th)
    xy = s * ab @ np.array([[c, si], [-si, c]]) + [tx, ty]
    y = (hh - htop) * s; f = np.where(y > -6.5, 0, np.where(y > -11.5, 1, 2))
    return xy, y, f


def cost(x, route):
    xy, _, f = place(x, AB[fitm], Hh[fitm])
    out = np.minimum(lookup(f, xy), 30).mean()
    b1 = xy[f == 0]
    cov = np.minimum(np.min(np.linalg.norm(route[:, None] - b1[None, ::3], axis=2), axis=1), 30).mean() if len(b1) else 30
    anc = np.minimum(np.linalg.norm(place(x, AB[ANCH], Hh[ANCH])[0] - ANCH_XY, axis=1), 60).mean() if ANCH else 0
    if WEST:
        w = place(x, AB[WEST], Hh[WEST])[0]; anc += np.minimum(np.abs(w[:, 1] + 11.5) + np.maximum(w[:, 0] + 128, 0), 60).mean()
    return out + cov + 0.5 * anc


mets = json.loads((OUT / a.model / "metrics.json").read_text()) if (OUT / a.model / "metrics.json").exists() else {}
s0 = [mets.get("scale_walk", 1.0), mets.get("scale_height", 1.0)]
best = None
ab_c = AB[fitm].mean(0)
for rname, route in ROUTES.items():
    for th in np.radians(np.arange(0, 360, 15)):
        for s in (min(s0) * 0.7, np.sqrt(s0[0] * s0[1]), max(s0) * 1.4):
            c, si = np.cos(th), np.sin(th); t = route.mean(0) - s * ab_c @ np.array([[c, si], [-si, c]])
            x = [th, np.log(s), *t]; v = cost(x, route)
            if best is None or v < best[0] + 5:
                r = minimize(cost, x, args=(route,), method="Powell", options={"maxiter": 3000, "xtol": 1e-3, "ftol": 1e-4})
                if best is None or r.fun < best[0]: best = (r.fun, r.x, rname)
fun, x, rname = best
xy, y, f = place(x); s = float(np.exp(x[1]))
inside = lookup(f, xy) == 0
res = {"model": a.model, "route": rname, "cost": round(float(fun), 2), "scale_fit_m_per_unit": round(s, 3), "scale_walk": s0[0], "scale_height": s0[1],
       "rotation_deg": round(float(np.degrees(x[0])) % 360, 1), "translation": [round(float(v), 1) for v in x[2:]],
       "inside_frac_all": round(float(inside[~lot].mean()), 3), "lotte_points": int(lot.sum()), "per_segment": {}}
cond3 = True
for sg in SEGS:
    m = (seg == sg) & ~lot  # C3 is judged without the Lotte part
    if m.any():
        res["per_segment"][sg] = {"points": int(m.sum()), "inside_frac": round(float(inside[m].mean()), 3),
                                  "floors": {k: int((f[m] == i).sum()) for i, k in enumerate(("B1", "B2", "B3"))}}
        cond3 &= bool(inside[m].mean() >= 0.9)
# B2 -> B1 transitions must happen at a stair: per video, smoothed floor changes
st_c = np.array([(np.add(*map(np.array, pq))) / 2 for pq in STAIRS]); trans = []
for v in sorted({key(n) for n in names}):
    idx = [k for k, n in enumerate(names) if key(n) == v and not lot[k]]
    if len(idx) < 5: continue
    ff = np.round(np.convolve(f[idx], np.ones(5) / 5, "same")).astype(int)
    for k in np.where(np.diff(ff) != 0)[0][::1]:
        if {ff[k], ff[k + 1]} == {0, 1}: trans.append([v, float(tm(names[idx[k]])), round(float(np.min(np.linalg.norm(st_c - xy[idx[k]], axis=1))), 1)])
res["floor_transitions"] = trans; res["transitions_at_stair_10m"] = sum(t[2] <= 10 for t in trans)
res["cond3"] = bool(cond3 and all(t[2] <= 10 for t in trans) and len(trans) > 0)
# condition 4: the two opposite walks overlap (B1 points of each within 3 m of the other)
A, B = (seg == SEGS[0]) & (f == 0) & ~lot, (seg == SEGS[1]) & (f == 0) & ~lot
if A.any() and B.any():
    dab = np.min(np.linalg.norm(xy[A][:, None] - xy[B][None, ::2], axis=2), axis=1); dba = np.min(np.linalg.norm(xy[B][:, None] - xy[A][None, ::2], axis=2), axis=1)
    res["overlap"] = {"A_to_B_median_m": round(float(np.median(dab)), 2), "A_within_3m": round(float(np.mean(dab < 3)), 3),
                      "B_to_A_median_m": round(float(np.median(dba)), 2), "B_within_3m": round(float(np.mean(dba < 3)), 3)}
    res["cond4"] = bool(np.mean(dab < 3) >= 0.8 and np.mean(dba < 3) >= 0.8)
# the Lotte part must start west of the concourse west end, on its axis (x < -128, |y + 11.5| <= 8)
res["lotte_entry"] = {}
for v in LOTTE:
    idx = [k for k, n in enumerate(names) if key(n) == v]
    if not idx: continue
    first = next((k for k in idx if lot[k]), None); prev = [k for k in idx if not lot[k] and tm(names[k]) < tm(names[first])] if first is not None else []
    if first is None: continue
    res["lotte_entry"][v] = {"first_lotte_t": tm(names[first]), "first_lotte_xy": [round(float(c), 1) for c in xy[first]],
                             "dist_to_connection_m": round(float(np.linalg.norm(xy[first] - CONN)), 1),
                             "last_station_xy": [round(float(c), 1) for c in xy[prev[-1]]] if prev else None}
res["cond3_lotte_entry_ok"] = all(e["first_lotte_xy"][0] < -128 and abs(e["first_lotte_xy"][1] + 11.5) <= 8
                                  for v, e in res["lotte_entry"].items() if e["last_station_xy"] is not None)
(OUT / a.model / "overlay.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
print(json.dumps(res, ensure_ascii=False, indent=1))

# ---- draw with the orchestrator's diagram script (1 point per second per video) ----
T = {}
for k, n in enumerate(names):
    v = key(n) + ("L" if lot[k] else ""); t = tm(n)  # Lotte part drawn as its own track
    if not T.get(v) or t - T[v][-1][0] >= 1.0: T.setdefault(v, []).append([t, float(xy[k, 0]), float(y[k]), float(-xy[k, 1])])
tag = f"iter{a.n}" if a.n.isdigit() else a.n
tj = V / f"traj_{tag}.json"; tj.write_text(json.dumps({"trajectories": T, "fit": res}, ensure_ascii=False))
subprocess.run([str(Path.home() / "vps/.venv/bin/python"), str(V / "clean_seomyeon2.py"), str(V / f"overlay_{tag}.png"), str(tj),
                f"{tag} {a.model}: s={s:.2f} m/u (walk {s0[0]}, height {s0[1]}), inside {inside[~lot].mean():.0%} (Lotte part excluded), route {rname}"], check=True)
