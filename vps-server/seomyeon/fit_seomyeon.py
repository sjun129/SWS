"""Re-place each Seomyeon area sub-model on the traced structure (clean_seomyeon.py geometry).
Per area: similarity station_from_model (yaw, E/N shift, scale, vertical offset; gravity from the cameras).
- vertical: camera heights should sit on the floor levels (B1/B2/B3 floors -4/-9/-14, camera 1.45 m up),
  which pins scale and vertical offset when an area spans two floors
- horizontal: every 1 s frame should be inside the walkable area of its floor (distance-transform cost),
  floor changes between consecutive frames should happen near a stair / escalator / elevator
Writes /tmp/seomyeon-fit.json in the compose2 format (frames + trajectories).
"""
import collections, json
import numpy as np, pycolmap
from matplotlib.path import Path as MPath
from scipy import ndimage, optimize

OUT = "/home/sang94082/vps/data/seomyeon/views/out"
WALK, CAMH = 1.22, 1.45
LEVEL = {"B1": -4.0, "B2": -9.0, "B3": -14.0}
CAM = {f: v + CAMH for f, v in LEVEL.items()}


def band(center, half):
    c = np.asarray(center, float); left, right = [], []
    for i, p in enumerate(c):
        d = c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]])
        left.append(p + n * half); right.append(p - n * half)
    return np.array(left + right[::-1])


def rect(e0, e1, n0, n1): return np.array([[e0, n0], [e1, n0], [e1, n1], [e0, n1]])


L1_CENTER = np.array([[4, -62], [5, -30], [8, 0], [14, 25], [23, 50], [35, 75], [47, 98], [58, 122]])
WALKABLE = {  # (E, N) polygons, same geometry as the structure diagram
    "B1": [rect(-128, 70, -23, 0), band(L1_CENTER + [10, 0], 10),
           band([(-120, 0), (-120, 33)], 3), band([(-120, -23), (-120, -52)], 3), band([(-79, 0), (-63, 31)], 3),
           band([(-79, -23), (-62, -48)], 3), band([(63, -3), (80, -1)], 3), band([(23, 50), (-4, 56)], 3),
           band([(42, 45), (52, 22)], 3), band([(62, 108), (66, 125)], 3), band([(80, 92), (85, 113)], 3)],
    "B2": [rect(-90, 88, -21, 5), band(L1_CENTER + [6, 0], 6), rect(-66, -60, 5, 14), rect(-66, -60, -30, -21)],
    "B3": [rect(-135, 80, -16, -1)],
}
CONNECT = {  # vertical connections between two floors: (E, N)
    ("B2", "B3"): [(-74, -9), (-20, -9), (48, -9), (66, -12)],
    ("B1", "B2"): [(-63, 10), (-63, -26), (17, 36), (38, 85), (15, -8), (66, -12)],
}
E0, E1, N0, N1, RES = -145.0, 100.0, -75.0, 140.0, 0.5
W, H = int((E1 - E0) / RES), int((N1 - N0) / RES)
gE, gN = np.meshgrid(E0 + (np.arange(W) + .5) * RES, N0 + (np.arange(H) + .5) * RES)
pts = np.stack([gE.ravel(), gN.ravel()], 1)
DIST = {}
for f, polys in WALKABLE.items():
    inside = np.zeros(len(pts), bool)
    for P in polys: inside |= MPath(P).contains_points(pts)
    DIST[f] = ndimage.distance_transform_edt(~inside.reshape(H, W)) * RES


def outside(f, EN):
    i = np.clip(((EN[:, 1] - N0) / RES).astype(int), 0, H - 1); j = np.clip(((EN[:, 0] - E0) / RES).astype(int), 0, W - 1)
    d = DIST[f][i, j]; far = (EN[:, 0] < E0) | (EN[:, 0] > E1) | (EN[:, 1] < N0) | (EN[:, 1] > N1)
    return np.where(far, 30.0, d)


def floor_of(y): return min(CAM, key=lambda f: abs(CAM[f] - y))


def load(area):
    r = pycolmap.Reconstruction(f"{OUT}/sfm-{area}")
    C, ups = collections.defaultdict(list), []
    for im in r.images.values():
        t = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        R = np.asarray(t.rotation.matrix()); C[im.name.rsplit("_y", 1)[0]].append(-R.T @ np.asarray(t.translation)); ups.append(-R[1])
    up = np.mean(ups, 0); up /= np.linalg.norm(up)
    keys = sorted(C); X = np.array([np.median(C[k], 0) for k in keys])
    spread = np.array([np.linalg.norm(np.asarray(C[k]) - X[i], axis=1).max() for i, k in enumerate(keys)])
    e1 = np.cross(up, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(up, e1)
    if np.linalg.det(np.stack([e1, e2, up])) < 0: e2 = -e2
    xy, h = np.stack([X @ e1, X @ e2], 1), X @ up
    steps = [np.linalg.norm(xy[i] - xy[i - 1]) for i in range(1, len(keys)) if keys[i].split("/")[0] == keys[i - 1].split("/")[0]]
    steps = np.array(steps); s_walk = WALK / np.median(steps[steps > np.percentile(steps, 40)])
    good = spread < np.percentile(spread, 90) * 3
    return dict(keys=keys, xy=xy, h=h, up=up, e1=e1, e2=e2, s_walk=s_walk, good=good)


ANCHOR = {"l1": ({"v3", "v4"}, "B2"), "l2": ({"v6"}, "B3")}  # screen-door videos stand on their platform


def vertical(m, area):
    """scale and offset so heights fall on camera levels; returns (s, y0, cost)."""
    h = m["h"][m["good"]]; best = None
    levels = np.array(sorted(CAM.values()))
    vids = np.array([k.split("/")[0] for k in m["keys"]])[m["good"]]
    for s in m["s_walk"] * np.exp(np.linspace(np.log(.5), np.log(2), 121)):
        if area in ANCHOR:
            sel = np.isin(vids, list(ANCHOR[area][0])); y0s = [CAM[ANCHOR[area][1]] - np.median(s * h[sel])]
        else:
            y0s = np.arange(-25, 10, .25) - np.median(s * h)
        for y0 in y0s:
            y = s * h + y0; d = np.abs(y[:, None] - levels[None]).min(1)
            c = np.minimum(d, 2.5).mean() + 0.3 * abs(np.log(s / m["s_walk"]))
            if best is None or c < best[2]: best = (s, y0, c)
    return best


def transform(m, p, s, y0):
    yaw, tE, tN = p[:3]; k = p[3] if len(p) > 3 else 1.0
    R = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
    EN = (s * k) * m["xy"] @ R.T + [tE, tN]; y = (s * k) * m["h"] + y0 + (np.median(s * m["h"]) * (1 - k))
    return EN, y


HALLPOS = {}


def cost(p, m, s, y0, hint):
    EN, y = transform(m, p, s, y0); g = m["good"]; fl = np.array([floor_of(v) for v in y])
    c = 0.0
    for f in ("B1", "B2", "B3"):
        sel = g & (fl == f)
        if sel.any(): c += np.minimum(outside(f, EN[sel]), 15).sum()
    vids = [k.split("/")[0] for k in m["keys"]]
    for i in range(1, len(fl)):  # floor change must be near a connector
        if vids[i] == vids[i - 1] and fl[i] != fl[i - 1] and g[i] and g[i - 1]:
            pair = tuple(sorted((fl[i], fl[i - 1])))
            if pair in CONNECT:
                mid = (EN[i] + EN[i - 1]) / 2; c += 3 * min(min(np.linalg.norm(mid - np.array(q)) for q in CONNECT[pair]), 20)
    for vid, f, poly in hint:  # anchor videos to their platform
        sel = g & np.array([v == vid for v in vids])
        if sel.any(): c += 2 * np.minimum(outside(f, EN[sel]) * 0 + np.abs(MPath(poly).contains_points(EN[sel]) - 1) * 10, 10).sum()
    sh = [i for i, k in enumerate(m["keys"]) if g[i] and k in HALLPOS] if m.get("area") != "hall" else []
    if sh:  # stay consistent with the hall model where the two share boundary frames
        c += 3 * np.minimum(np.linalg.norm(EN[sh] - np.array([HALLPOS[m["keys"][i]] for i in sh]), axis=1), 30).sum() * g.sum() / len(sh) / 4
    return c / g.sum() + 2 * abs(np.log(p[3])) if len(p) > 3 else c / g.sum()


HINT = {"l1": [("v3", "B2", band(L1_CENTER + [6, 0], 6)), ("v4", "B2", band(L1_CENTER + [6, 0], 6))],
        "l2": [("v6", "B3", rect(-135, 80, -16, -1))], "hall": []}
frames, traj = {}, collections.defaultdict(dict)
for area in ("hall", "l1", "l2"):
    m = load(area); m["area"] = area; s, y0, vc = vertical(m, area)
    print(f"{area}: {len(m['keys'])} frames, walk scale {m['s_walk']:.3f}, level-fit scale {s:.3f} (x{s / m['s_walk']:.2f}), level residual {vc:.2f}")
    best = None
    for yaw in np.radians(np.arange(0, 360, 6)):
        R = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
        c0 = (s * m["xy"][m["good"]] @ R.T).mean(0)
        for tE, tN in ((-20, -9), (15, 20), (30, 60), (-60, -9), (40, -9), (10, -30)):
            p0 = np.array([yaw, tE - c0[0], tN - c0[1]]); c = cost(p0, m, s, y0, HINT[area])
            if best is None or c < best[0]: best = (c, p0)
    cands = []
    for yaw in np.radians(np.arange(0, 360, 6)):  # refine the 3 best yaw basins
        R = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]]); c0 = (s * m["xy"][m["good"]] @ R.T).mean(0)
        for tE, tN in ((-20, -9), (15, 20), (30, 60), (-60, -9), (40, -9), (10, -30)):
            p0 = np.array([yaw, tE - c0[0], tN - c0[1]]); cands.append((cost(p0, m, s, y0, HINT[area]), p0))
    cands.sort(key=lambda t: t[0])
    results = []
    for c, p0 in cands[:12]:
        r = optimize.minimize(cost, np.r_[p0, 1.0], args=(m, s, y0, HINT[area]), method="Nelder-Mead",
                              options={"xatol": 1e-3, "fatol": 1e-4, "maxiter": 3000, "initial_simplex": None})
        results.append((r.fun, r.x))
    results.sort(key=lambda t: t[0]); fun, p = results[0]
    print(f"  best cost {fun:.2f} m/frame, yaw {np.degrees(p[0]) % 360:.0f} deg, scale x{p[3]:.2f}; next best {results[1][0]:.2f} (yaw {np.degrees(results[1][1][0]) % 360:.0f})")
    EN, y = transform(m, p, s, y0)
    S = s * p[3]; yaw = p[0]; R2 = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
    yoff = y0 + np.median(s * m["h"]) * (1 - p[3])
    Eh = R2[0, 0] * m["e1"] + R2[0, 1] * m["e2"]; Nh = R2[1, 0] * m["e1"] + R2[1, 1] * m["e2"]
    M = np.stack([Eh, m["up"], -Nh]); T = np.array([p[1], yoff, -p[2]])
    frames[area] = {"scale": float(S), "R": M.tolist(), "origin": (-M.T @ T / S).tolist()}
    fl = [floor_of(v) for v in y]
    if area == "hall": HALLPOS.update({k: EN[i] for i, k in enumerate(m["keys"]) if m["good"][i]})
    else:
        sh = [i for i, k in enumerate(m["keys"]) if k in HALLPOS and m["good"][i]]
        if sh: print("  shared frames with hall: %d, median distance %.1f m" % (len(sh), np.median(np.linalg.norm(EN[sh] - np.array([HALLPOS[m['keys'][i]] for i in sh]), axis=1))))
    print("  frames per floor", collections.Counter(np.array(fl)[m["good"]].tolist()),
          "median outside %.1f m" % np.median([outside(f, EN[i:i + 1])[0] for i, f in enumerate(fl) if m["good"][i]]))
    for i, k in enumerate(m["keys"]):
        if not m["good"][i]: continue
        v, n = k.split("/"); prev = traj[v].get(int(n))
        if prev is None or area != "hall":  # platform areas win on overlap frames
            traj[v][int(n)] = [int(n), round(float(EN[i, 0]), 2), round(float(y[i]), 2), round(float(-EN[i, 1]), 2), area]
traj = {v: [d[i] for i in sorted(d)] for v, d in traj.items()}
json.dump({"frames": frames, "trajectories": traj}, open("/tmp/seomyeon-fit.json", "w"))
