"""Step 4b (pt3): loop closure for the ARCore priors.  python loops.py sfm-map  -> out/loopcorr.json
Revisit pairs (|dt| >= 100 s, >= 60 verified inliers): the later frame b is PnP-localised against the 3D points of the earlier
frame a (its pass's geometry). Loop measurement: delta(t_b) - delta(t_a) = (C_pnp(b) - C_ba(a)) - (C_arc(b) - C_arc(a)).
delta(t) = position correction of the ARCore track, linear between knots every KNOT s; smoothness between knots
(sigma SMOOTH m per knot) except across the 1286.24 s re-localisation jump (free); delta(0) = 0. Huber IRLS (2 sigma).
The 2026-12-09 diagnosis: B2 hall 570-600 s vs 770-800 s ~5.9 m apart, 1085-1100 s vs post-jump 1286-1298 s ~3-5 m
(also with floor points removed, so not floor-pattern aliasing). Only same-floor loops (ARCore heights within 1.5 m and a vertical
correction < 1.5 m), aggregated per (t_a, t_b) 20 s cluster: >= MIN_CL consistent measurements (MAD < 1 m) -> one constraint (median)."""
import argparse, json, numpy as np, pycolmap
from s3 import D, OUT, JUMP_T, name_t, track, progress, undrift, parse_pw, yaw_of, rot_y, arcore_cam_from_world

KNOT, SMOOTH, SIG_L, MIN_CL = 10.0, 0.15, 0.3, 5
ap = argparse.ArgumentParser(); ap.add_argument("model"); ap.add_argument("--yaw-pw", default=""); ap.add_argument("--out", default="loopcorr.json")
ap.add_argument("--model-yaw-pw", default="", help="piecewise yaw already applied in the model (to express its vectors in the new frame)")
A_ = ap.parse_args(); PW = parse_pw(A_.yaw_pw); MPW = parse_pw(A_.model_yaw_pw)
R = pycolmap.Reconstruction(OUT / A_.model); cam = next(iter(R.cameras.values()))
byname = {R.images[i].name: R.images[i] for i in R.reg_image_ids()}
arc = {}
for l in (D / "frames.tsv").read_text().splitlines():
    if l.strip():
        n, j = l.split("\t")[:2]
        arc[n] = int(j)  # frame index into the 30 Hz track
_, F0 = track(); ARC = undrift(F0, 0, 1514.0, PW)[:, 1:4] if PW else F0[:, 1:4]
meas = []
with pycolmap.Database.open(OUT / "database.db") as db:
    ids = {im.image_id: im.name for im in db.read_all_images()}
    pids, tvgs = db.read_two_view_geometries()
    for pid, g in zip(pids, tvgs):
        i, j = pycolmap.pair_id_to_image_pair(pid); ni, nj = ids[i], ids[j]
        if ni not in byname or nj not in byname or abs(name_t(ni) - name_t(nj)) < 100 or len(g.inlier_matches) < 60: continue
        a, b = (ni, nj) if name_t(ni) < name_t(nj) else (nj, ni); mm = g.inlier_matches if a == ni else g.inlier_matches[:, ::-1]
        ia = byname[a]; kb = db.read_keypoints(byname[b].image_id)[:, :2]; X, x = [], []
        for p2a, p2b in mm:
            pt = ia.points2D[p2a]
            if pt.has_point3D(): X.append(R.points3D[pt.point3D_id].xyz); x.append(kb[p2b])
        if len(X) < 25: continue
        r = pycolmap.estimate_and_refine_absolute_pose(np.array(x), np.array(X), cam, pycolmap.AbsolutePoseEstimationOptions(), pycolmap.AbsolutePoseRefinementOptions())
        if r is None or r["num_inliers"] < 20: continue
        cb = r["cam_from_world"].inverse().translation
        v = rot_y(((cb - ia.projection_center()))[None], yaw_of(name_t(b), pw=PW) - yaw_of(name_t(b), pw=MPW))[0]  # model vector -> new frame
        d = v - (ARC[arc[b]] - ARC[arc[a]])
        if abs(ARC[arc[b]][1] - ARC[arc[a]][1]) < 1.5 and abs(d[1]) < 1.5: meas.append((name_t(a), name_t(b), *d))
M0 = np.array(meas); cl = {}
for m in M0: cl.setdefault((int(m[0] // 20), int(m[1] // 20)), []).append(m)
M = []
for k, v in sorted(cl.items()):
    v = np.array(v); med = np.median(v[:, 2:], 0); mad = np.median(np.linalg.norm(v[:, 2:] - med, axis=1))
    ok = len(v) >= MIN_CL and mad < 1.0
    print(f"cluster ta~{k[0] * 20}s tb~{k[1] * 20}s n={len(v)} median d={np.round(med, 2)} mad={mad:.2f} {'USED' if ok else 'dropped'}")
    if ok: M.append((np.median(v[:, 0]), np.median(v[:, 1]), *med))
M = np.array(M); print("same-floor measurements", len(M0), "-> cluster constraints", len(M))
_, F = track(); tend = F[-1, 0]
kA = np.arange(0, JUMP_T, KNOT).tolist() + [JUMP_T]; kB = [JUMP_T + 1e-3] + np.arange(np.ceil(JUMP_T / KNOT) * KNOT, tend + KNOT, KNOT).tolist()
knots = np.array(kA + kB); nk = len(knots); jump_edge = len(kA) - 1  # edge (len(kA)-1, len(kA)) crosses the jump
def interp_row(t):
    row = np.zeros(nk); seg = (np.arange(len(kA)) if t < JUMP_T else np.arange(len(kA), nk)); kt = knots[seg]
    k = int(np.clip(np.searchsorted(kt, t) - 1, 0, len(kt) - 2)); w = (t - kt[k]) / (kt[k + 1] - kt[k])
    row[seg[k]] += 1 - w; row[seg[k + 1]] += w; return row
rows, rhs, sig = [], [], []
e0 = np.zeros(nk); e0[0] = 1; rows.append(e0); rhs.append(np.zeros(3)); sig.append(0.01)
for k in range(nk - 1):
    e = np.zeros(nk); e[k + 1] = 1; e[k] = -1; rows.append(e); rhs.append(np.zeros(3)); sig.append(10.0 if k == jump_edge else SMOOTH)
nprior = len(rows)
for ta, tb, *d in M:
    rows.append(interp_row(tb) - interp_row(ta)); rhs.append(np.array(d)); sig.append(SIG_L)
A = np.array(rows); Bv = np.array(rhs); s0 = np.array(sig); w = np.ones(len(A))
for it in range(10):
    W = w / s0; X = np.linalg.lstsq(A * W[:, None], Bv * W[:, None], rcond=None)[0]
    res = np.linalg.norm(A @ X - Bv, axis=1) / s0; w = np.where(res <= 2, 1.0, 2 / np.maximum(res, 1e-9)); w[:nprior] = 1
lr = np.linalg.norm(A[nprior:] @ X - Bv[nprior:], axis=1)
out = {"knots": knots.tolist(), "delta": X.round(4).tolist(), "measurements": len(M0), "clusters": M.round(3).tolist(), "loop_resid_m": {"median": round(float(np.median(lr)), 3), "p90": round(float(np.percentile(lr, 90)), 3)},
       "loop_meas_norm_m": {"median": round(float(np.median(np.linalg.norm(M[:, 2:], axis=1))), 3)},
       "jump_step_m": np.round(X[jump_edge + 1] - X[jump_edge], 3).tolist(), "max_delta_m": round(float(np.linalg.norm(X, axis=1).max()), 3),
       "delta_at": {str(t): np.round(X[int(np.argmin(np.abs(knots - t)))], 2).tolist() for t in (300, 600, 800, 1100, 1280, 1300, 1500, 1840)}}
(OUT / A_.out).write_text(json.dumps(out, indent=1)); print(json.dumps({k: v for k, v in out.items() if k not in ("knots", "delta")}, indent=1))
progress(f"loops: {len(M0)} same-floor PnP loop measurements in {len(M)} clusters, correction max {out['max_delta_m']} m, jump step {out['jump_step_m']}, loop resid median {out['loop_resid_m']['median']} m")
