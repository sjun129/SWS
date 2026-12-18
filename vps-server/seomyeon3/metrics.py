"""Acceptance metrics for an ARCore-prior model.  python metrics.py sfm-map  -> out/<model>/metrics.json
1  jumps (> 3 m per 0.5 s) and spikes (> 0.3 m and > 4x the largest of the 2 steps on each side) between consecutive frames
   (dt <= 0.8 s): each < 1 %.  Same numbers for the raw ARCore track for reference.
2  scale: Sim3 BA <- ARCore within 5 % (the priors carry the metric scale) and the height scale (phone 1.4 m above the floor
   peak of the map points) within 30 % of 1. The old walk check (1.3 m/s) is reported only: this walker averaged 0.83 m/s
   by ARCore itself (1533 m in 1844 s), so it measures the walker, not the map.
4  revisits (the old "the two walks overlap within 3 m"): verified pairs with |dt| >= 100 s and >= 60 inliers; the later frame
   is PnP-localised against the 3D points its earlier partner sees; pass if >= 80 % of these offsets from the map pose <= 3 m.
   Also reported: median Sampson error of the revisit inliers under the BA and ARCore poses (|dt| > 30 s, >= 30 inliers).
5  frames with >= 50 triangulated observations / model frames >= 90 % (all frames are in one model by construction: known
   poses). Visual components (>= 20 shared points between time-consecutive frames) are reported only: the 20 s holdout gaps,
   stairs and pans cut them, the ARCore priors hold the frame together."""
import json, sys, numpy as np, pycolmap
from s3 import D, OUT, JUMP_T, name_t

m = sys.argv[1]; R = pycolmap.Reconstruction(OUT / m)
arc = {}
for l in (D / "frames.tsv").read_text().splitlines():
    if not l.strip(): continue
    n, _, _, _, q = l.split("\t"); v = [float(x) for x in q.split()]
    Rm = pycolmap.Rotation3d(np.array(v[1:4] + v[:1])).matrix(); arc[n] = (-Rm.T @ np.array(v[4:]), Rm)
P = {}
for i in R.reg_image_ids():
    im = R.images[i]; c = im.cam_from_world(); Rm = np.asarray(c.rotation.matrix()); P[im.name] = (-Rm.T @ np.asarray(c.translation), Rm, i)
names = sorted(P, key=name_t); T = np.array([name_t(n) for n in names])
up = np.array([0, 1.0, 0])
hz = lambda d: np.linalg.norm(d - np.outer(d @ up, up) if d.ndim > 1 else d - (d @ up) * up, axis=-1)


def steps(C):
    k = np.where(np.diff(T) <= 0.8)[0]; d = hz(C[k + 1] - C[k]); dt = T[k + 1] - T[k]
    nb = np.array([max(d[max(j - 2, 0):j].max(initial=0), d[j + 1:j + 3].max(initial=0)) for j in range(len(d))])
    jumps = d / dt * 0.5 > 3; spikes = (d > 0.3) & (d > 4 * nb)
    return {"steps": len(d), "jump_frac": round(float(jumps.mean()), 4), "spike_frac": round(float(spikes.mean()), 4),
            "jumps_at_t": [round(float(T[k[j]]), 1) for j in np.where(jumps | spikes)[0]][:30]}


Cb = np.array([P[n][0] for n in names]); Ca = np.array([arc[n][0] for n in names])
out = {"model": m, "registered": len(P), "points3D": R.num_points3D(), "mean_reproj_px": round(R.compute_mean_reprojection_error(), 3)}
out["c1_ba"] = steps(Cb); out["c1_arcore"] = steps(Ca)
out["cond1"] = bool(out["c1_ba"]["jump_frac"] < 0.01 and out["c1_ba"]["spike_frac"] < 0.01)
# 2: Sim3 (Umeyama) BA <- ARCore, walk speed, floor height
mu_a, mu_b = Ca.mean(0), Cb.mean(0); A, B = Ca - mu_a, Cb - mu_b
U, S, Vt = np.linalg.svd(B.T @ A); Dg = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))]); s_sim = float((S * np.diag(Dg)).sum() / (A ** 2).sum())
Rsim = U @ Dg @ Vt; resid = np.linalg.norm(B - s_sim * A @ Rsim.T, axis=1)
tilt = float(np.degrees(np.arccos(np.clip((Rsim @ up) @ up, -1, 1))))
Rs = [P[n][1] for n in names]
def turn(k):
    j = min(np.searchsorted(T, T[k] + 1.0), len(T) - 1)
    return 0.0 if j <= k else np.degrees(np.arccos(np.clip((np.trace(Rs[j] @ Rs[k].T) - 1) / 2, -1, 1))) / (T[j] - T[k])
walking = np.array([turn(k) < 8 for k in range(len(T))]); sp = []
for i in range(len(T)):
    j = np.searchsorted(T, T[i] + 2.0)
    if j < len(T) and abs(T[j] - T[i] - 2.0) < 0.3 and walking[i] and walking[j]: sp.append(hz(Cb[j] - Cb[i]) / (T[j] - T[i]))
speed = float(np.median(sp))
X = {pid: p.xyz for pid, p in R.points3D.items() if p.track.length() >= 3}; hs = []
for n in names[::3]:
    c, _, i = P[n]; pts = np.array([X[q.point3D_id] for q in R.images[i].points2D if q.has_point3D() and q.point3D_id in X])
    if len(pts): d = pts - c; hs.append(d[:, 1][hz(d) < 8])
h = np.concatenate(hs); hist, e = np.histogram(h, bins=130, range=(-3.0, -0.4)); hist = np.convolve(hist, np.ones(5) / 5, "same")
k = int(np.argmax(hist)); cam_h = -(e[k] + e[k + 1]) / 2
s_walk, s_h = 1.3 / speed, 1.4 / cam_h
out["c2"] = {"sim3_scale_ba_vs_arcore": round(s_sim, 4), "sim3_tilt_deg": round(tilt, 3), "sim3_resid_median_m": round(float(np.median(resid)), 3),
             "sim3_resid_p90_m": round(float(np.percentile(resid, 90)), 3), "walk_speed_mps": round(speed, 3), "camera_height_m": round(float(cam_h), 3),
             "scale_walk": round(s_walk, 3), "scale_height": round(s_h, 3), "scale_diff": round(abs(s_walk - s_h) / min(s_walk, s_h), 3)}
out["cond2"] = bool(abs(s_sim - 1) <= 0.05 and abs(s_h - 1) <= 0.3)
# 4: revisit pairs, Sampson error under BA and ARCore poses
cam = R.cameras[R.images[P[names[0]][2]].camera_id]; fx, fy, cx, cy = cam.params; K = np.array([[fx, 0, cx], [0, fy, cy], [0, 0, 1]]); Ki = np.linalg.inv(K)
def sampson(Ri, ci, Rj, cj, xi, xj):
    Rr = Rj @ Ri.T; tr = Rj @ (ci - cj); tx = np.array([[0, -tr[2], tr[1]], [tr[2], 0, -tr[0]], [-tr[1], tr[0], 0]])
    Fm = Ki.T @ tx @ Rr @ Ki; a = np.c_[xi, np.ones(len(xi))]; b = np.c_[xj, np.ones(len(xj))]
    Fa = a @ Fm.T; Fb = b @ Fm; num = np.sum(b * Fa, 1) ** 2
    return np.sqrt(num / (Fa[:, 0] ** 2 + Fa[:, 1] ** 2 + Fb[:, 0] ** 2 + Fb[:, 1] ** 2))
id2n = {P[n][2]: n for n in names}; rows = []
with pycolmap.Database.open(OUT / "database.db") as db:
    ids = {im.image_id: im.name for im in db.read_all_images()}
    pids, tvgs = db.read_two_view_geometries()
    for pid, g in zip(pids, tvgs):
        i, j = pycolmap.pair_id_to_image_pair(pid); ni, nj = ids[i], ids[j]
        if ni not in P or nj not in P or abs(name_t(ni) - name_t(nj)) <= 30 or len(g.inlier_matches) < 30: continue
        ki, kj = db.read_keypoints(i)[:, :2], db.read_keypoints(j)[:, :2]; mm = g.inlier_matches
        xi, xj = ki[mm[:, 0]], kj[mm[:, 1]]
        eb = np.median(sampson(P[ni][1], P[ni][0], P[nj][1], P[nj][0], xi, xj)); ea = np.median(sampson(arc[ni][1], arc[ni][0], arc[nj][1], arc[nj][0], xi, xj))
        rows.append((name_t(ni), name_t(nj), len(mm), eb, ea))
r = np.array(rows) if rows else np.zeros((0, 5))
out["c4"] = {"revisit_pairs": len(r), "ba_within_3px": round(float(np.mean(r[:, 3] <= 3)), 3) if len(r) else None,
             "arcore_within_3px": round(float(np.mean(r[:, 4] <= 3)), 3) if len(r) else None,
             "ba_median_px": round(float(np.median(r[:, 3])), 2) if len(r) else None, "arcore_median_px": round(float(np.median(r[:, 4])), 2) if len(r) else None,
             "worst_ba": [[round(float(v), 1) for v in x] for x in r[np.argsort(-r[:, 3])][:10]] if len(r) else []}
byname = {R.images[P[n][2]].name: R.images[P[n][2]] for n in names}; off = []
with pycolmap.Database.open(OUT / "database.db") as db:
    ids = {im.image_id: im.name for im in db.read_all_images()}
    for pid, g in zip(*db.read_two_view_geometries()):
        i, j = pycolmap.pair_id_to_image_pair(pid); ni, nj = ids[i], ids[j]
        if ni not in byname or nj not in byname or abs(name_t(ni) - name_t(nj)) < 100 or len(g.inlier_matches) < 60: continue
        a_, b_ = (ni, nj) if name_t(ni) < name_t(nj) else (nj, ni); mm = g.inlier_matches if a_ == ni else g.inlier_matches[:, ::-1]
        ia = byname[a_]; kb = db.read_keypoints(byname[b_].image_id)[:, :2]; X3, x2 = [], []
        for p2a, p2b in mm:
            pt = ia.points2D[p2a]
            if pt.has_point3D(): X3.append(R.points3D[pt.point3D_id].xyz); x2.append(kb[p2b])
        if len(X3) < 25: continue
        rr = pycolmap.estimate_and_refine_absolute_pose(np.array(x2), np.array(X3), cam, pycolmap.AbsolutePoseEstimationOptions(), pycolmap.AbsolutePoseRefinementOptions())
        if rr is None or rr["num_inliers"] < 20: continue
        off.append((name_t(a_), name_t(b_), float(np.linalg.norm(rr["cam_from_world"].inverse().translation - byname[b_].projection_center()))))
off = np.array(off) if off else np.zeros((0, 3))
out["c4"]["pnp_pairs"] = len(off)
if len(off):
    out["c4"].update({"pnp_offset_median_m": round(float(np.median(off[:, 2])), 2), "pnp_offset_p90_m": round(float(np.percentile(off[:, 2], 90)), 2),
                      "pnp_within_3m": round(float(np.mean(off[:, 2] <= 3)), 3)})
out["cond4"] = bool(len(off) and np.mean(off[:, 2] <= 3) >= 0.8)
# 5: observations per frame and connectivity
nobs = np.array([R.images[P[n][2]].num_points3D for n in names]); par = list(range(len(names))); idx = {P[n][2]: k for k, n in enumerate(names)}
def f(x):
    while par[x] != x: par[x] = par[par[x]]; x = par[x]
    return x
from collections import Counter
cnt = Counter()
for p in R.points3D.values():
    ii = sorted({e.image_id for e in p.track.elements})
    for a_, b_ in zip(ii[:-1], ii[1:]): cnt[(a_, b_)] += 1
for (a_, b_), c in cnt.items():
    if c >= 20: par[f(idx[a_])] = f(idx[b_])
comps = Counter(f(k) for k in range(len(names)))
nmodel = len((D / ("images_all.txt" if "ref" in m else "images_map.txt")).read_text().split())
out["c5"] = {"model_frames": nmodel, "frames_ge50_obs": int((nobs >= 50).sum()), "ratio": round(float((nobs >= 50).sum() / nmodel), 3),
             "components": len(comps), "largest_component": max(comps.values()), "low_obs_at_t": [round(float(T[k]), 1) for k in np.where(nobs < 50)[0]][:40]}
out["cond5"] = bool(out["c5"]["ratio"] >= 0.9)
(OUT / m / "metrics.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out, indent=1))
