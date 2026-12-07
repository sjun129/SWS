"""Place each Seomyeon area sub-model in the station frame on its own (option 1: no chaining of
the platform models through the weak boundary frames).
Station frame = app seomyeon.json: metres, x east, y up, z south, origin OSM station node; floors
B1 -4, B2 -9 (L1 platform), B3 -14 (L2 platform); camera held 1.45 m above the floor.
- scale per model: walking speed 1.22 m/s over the frames where the camera actually walks
- up: mean camera up; yaw/translation: l1 -> v3/v4 on the L1 axis, centred on the OSM L1 stop;
  l2 -> v6 on the L2 axis, centred on the OSM L2 stop; hall -> 4-DoF fit (yaw + translation, gravity
  and scale fixed) to the images it shares with the placed l1/l2 models.
Writes /tmp/seomyeon-compose2.json {frames: {area: MapFrame json}, trajectories: {video: [[frame, x, y, z, area]]}}.
"""
import collections, json
import numpy as np, pycolmap

OUT = "/home/sang94082/vps/data/seomyeon/views/out"
WALK, CAMH = 1.22, 1.45
LOC = json.load(open("/tmp/seomyeon-local.json"))
c1 = np.mean([[x, -z] for x, z in LOC["stops"]["119"]], 0); c2 = np.mean([[x, -z] for x, z in LOC["stops"]["219"]], 0)  # (E, N)
u1 = np.array([0.292, 0.956]); u1 /= np.linalg.norm(u1); u2 = np.array([1.0, 0.017]); u2 /= np.linalg.norm(u2)
cr = lambda a, b: a[0] * b[1] - a[1] * b[0]


def load(area):
    r = pycolmap.Reconstruction(f"{OUT}/sfm-{area}")
    C, Rs = {}, {}
    for im in r.images.values():
        t = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        R = np.asarray(t.rotation.matrix()); C[im.name] = -R.T @ np.asarray(t.translation); Rs[im.name] = R
    up = np.mean([-R[1] for R in Rs.values()], 0); up /= np.linalg.norm(up)
    fr = collections.defaultdict(list)
    for n, c in C.items(): fr[n.rsplit("_y", 1)[0]].append(c)
    fr = {k: np.median(v, 0) for k, v in fr.items()}
    # per-frame spread of the 8 views of one 360 frame = outlier signal
    steps = []
    for k in sorted(fr):
        v, i = k.split("/"); prev = f"{v}/{int(i) - 1:05d}"
        if prev in fr: d = fr[k] - fr[prev]; steps.append(np.linalg.norm(d - (d @ up) * up))
    steps = np.array(steps); moving = steps[steps > np.percentile(steps, 40)]
    scale = WALK / np.median(moving)
    e1 = np.cross(up, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(up, e1)
    if np.linalg.det(np.stack([e1, e2, up])) < 0: e2 = -e2
    return {"C": C, "fr": fr, "up": up, "e1": e1, "e2": e2, "scale": scale}


def flat(m, pts):  # model points -> (E', N', H) in metres before yaw/translation
    P = np.asarray(pts); return np.stack([P @ m["e1"], P @ m["e2"], P @ m["up"]], 1) * m["scale"]


def frame_json(m, yaw, t2, y0):
    """station = [E, up, -N]; E,N = R(yaw) @ (e1,e2 coords)*s + t2; up = s*(p@up) + y0."""
    R2 = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
    Eh = R2[0, 0] * m["e1"] + R2[0, 1] * m["e2"]; Nh = R2[1, 0] * m["e1"] + R2[1, 1] * m["e2"]
    M = np.stack([Eh, m["up"], -Nh]); T = np.array([t2[0], y0, -t2[1]]); S = m["scale"]
    return {"scale": float(S), "R": M.tolist(), "origin": (-M.T @ T / S).tolist()}


def apply(fj, p):
    return fj["scale"] * np.asarray(fj["R"]) @ (np.asarray(p) - np.asarray(fj["origin"]))


def place_platform(m, vids, u, c, floor):
    keys = [k for k in m["fr"] if k.split("/")[0] in vids]
    F = flat(m, [m["fr"][k] for k in keys]); xy = F[:, :2]
    d = np.linalg.svd(xy - xy.mean(0))[2][0]
    best = None
    for s_ in (1, -1):
        yaw = np.arctan2(cr(s_ * d, u), s_ * d @ u)
        R2 = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
        cand = (yaw, c - R2 @ xy.mean(0))
        best = best or cand  # both signs fit the axis; keep the first (direction along the axis is ambiguous)
    yaw, t2 = best
    y0 = floor + CAMH - np.median(F[:, 2])
    span = np.ptp((xy - xy.mean(0)) @ d)
    print(f"  {vids}: {len(keys)} frames, walked span along axis {span:.0f} m, scale {m['scale']:.2f} m/unit")
    return frame_json(m, yaw, t2, y0)


M = {a: load(a) for a in ("l1", "l2", "hall")}
frames = {"l1": place_platform(M["l1"], {"v3", "v4"}, u1, c1, -9), "l2": place_platform(M["l2"], {"v6"}, u2, c2, -14)}

# hall: 4-DoF fit to shared images
src, dst = [], []
for a in ("l2",):  # ponytail: the l1 link (34 images over ~3 m) disagrees by ~9 m; place the hall from the l2 side only
    for n in set(M[a]["C"]) & set(M["hall"]["C"]):
        src.append(flat(M["hall"], [M["hall"]["C"][n]])[0]); dst.append(apply(frames[a], M[a]["C"][n]))
src, dst = np.array(src), np.array(dst)
dEN = np.stack([dst[:, 0], -dst[:, 2]], 1)
A, B = src[:, :2] - src[:, :2].mean(0), dEN - dEN.mean(0)
yaw = np.arctan2((A[:, 0] * B[:, 1] - A[:, 1] * B[:, 0]).sum(), (A * B).sum())
R2 = np.array([[np.cos(yaw), -np.sin(yaw)], [np.sin(yaw), np.cos(yaw)]])
t2 = dEN.mean(0) - R2 @ src[:, :2].mean(0); y0 = np.median(dst[:, 1] - src[:, 2])
frames["hall"] = frame_json(M["hall"], yaw, t2, y0)
res = np.linalg.norm(np.array([apply(frames["hall"], M["hall"]["C"][n]) for n in []] or [[0, 0, 0]]), axis=1)
fit = np.array([apply(frames["hall"], p) for p in [M["hall"]["C"][n] for a in ("l2",) for n in set(M[a]["C"]) & set(M["hall"]["C"])]]) - dst
print(f"hall fit to {len(dst)} shared images: horizontal residual median {np.median(np.linalg.norm(fit[:, [0, 2]], axis=1)):.1f} m, vertical median {np.median(np.abs(fit[:, 1])):.1f} m")

traj = collections.defaultdict(dict)
for a in ("hall", "l1", "l2"):  # platform models win on overlap frames
    m = M[a]
    for k, p in m["fr"].items():
        q = apply(frames[a], p); v, i = k.split("/"); traj[v][int(i)] = [int(i), *[round(float(x), 2) for x in q], a]
traj = {v: [d[i] for i in sorted(d)] for v, d in traj.items()}
json.dump({"frames": frames, "trajectories": traj}, open("/tmp/seomyeon-compose2.json", "w"))
for v in sorted(traj):
    a = np.array([t[1:4] for t in traj[v]])
    ok = np.linalg.norm(a[:, [0, 2]], axis=1) < 250
    print(v, len(a), f"outside 250 m: {(~ok).sum()}", "y %.1f..%.1f" % (a[ok, 1].min(), a[ok, 1].max()), "areas", collections.Counter(t[4] for t in traj[v]))
