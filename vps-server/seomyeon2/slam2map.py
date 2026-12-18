"""Build the map from MASt3R-SLAM video trajectories (vps venv, from ~/vps/data/seomyeon2):
  python slam2map.py video v5194 ...  per SLAM segment (slam/traj/<v>_sNN.txt, all frames, 6 fps; a new segment starts after
                                      tracking loss): poses interpolated at the map frames' timestamps -> fixed-pose
                                      triangulation with that segment's pairs -> out/slam/vid-<v>_sNN
  python slam2map.py merge [v ...]    per-segment Sim3 from cross-segment matches (3D-3D via each segment's points, RANSAC),
                                      spanning tree from the largest segment -> all frames, triangulation, BA (intrinsics fixed) -> out/sfm-slam-frames
  python slam2map.py photos map|ref   PnP-register photos (map: holdout excluded, ref: all) into sfm-slam-frames,
                                      re-triangulate everything + BA -> out/sfm-slam-map | out/sfm-slam-ref
Existing features/matches only (feats_masked.h5, matches.h5, pairs-all.txt); camera intrinsics as in database_calib.db."""
import sqlite3, sys, numpy as np, pycolmap
from pathlib import Path
from scipy.spatial.transform import Rotation, Slerp
from hloc import triangulation
from hloc.utils.io import get_matches, get_keypoints
from s2 import D, IMAGES, OUT, manifest, video_time, map_images, holdout

FIX_DRIFT = "--raw" not in sys.argv
FEATS, MATCHES, S, TRAJ = OUT / "feats_masked.h5", OUT / "matches.h5", OUT / "slam", D / "slam/traj"
PAIRS = [tuple(l.split()) for l in (OUT / "pairs-all.txt").read_text().splitlines() if l.strip()]
db = sqlite3.connect(OUT / "database_calib.db")
CAMS = {cid: (w, h, np.frombuffer(p, np.float64)) for cid, w, h, p in db.execute("select camera_id, width, height, params from cameras")}
CAM_OF = dict(db.execute("select name, camera_id from images")); db.close()
vid = lambda n: n.split("/")[0]
M2 = 2147483647


def refine(rec, out, rounds=2):
    """BA (poses free, intrinsics fixed, Cauchy) and re-triangulation from the same verified database, alternated."""
    for k in range(rounds):
        ba(rec); rec.write(out / "ref")
        rec = triangulation.run_triangulation(out, out / "database.db", IMAGES, pycolmap.Reconstruction(out / "ref"))
        print(f"  refine round {k + 1}: {rec.num_reg_images()} images, {rec.num_points3D()} points", flush=True)
    return ba(rec)


def model(poses, path):
    """poses: name -> (R_cw, t_cw) -> reference reconstruction with no points (hloc triangulates from the database)."""
    rec = pycolmap.Reconstruction()
    for cid in sorted({CAM_OF[n] for n in poses}):
        w, h, p = CAMS[cid]; rec.add_camera_with_trivial_rig(pycolmap.Camera(model="SIMPLE_RADIAL", width=w, height=h, params=p, camera_id=cid))
    for k, (n, (R, t)) in enumerate(sorted(poses.items()), 1):
        kp = get_keypoints(FEATS, n).astype(np.float64) + 0.5  # COLMAP's triangulator needs the 2D points in the model
        rec.add_image_with_trivial_frame(pycolmap.Image(name=n, keypoints=kp, camera_id=CAM_OF[n], image_id=k), pycolmap.Rigid3d(pycolmap.Rotation3d(R), t))
    path.mkdir(parents=True, exist_ok=True); rec.write(path); return path


def triangulate(poses, out, extra_pairs=(), verify="pose"):
    """verify: "pose" = epipolar check against the given poses (hloc); "db" = the E-matrix inliers already in
    database_calib.db, independent of the poses, so drifted poses cannot veto the cross-walk / loop matches."""
    names = set(poses); pf = out / "pairs.txt"; out.mkdir(parents=True, exist_ok=True)
    pf.write_text("".join(f"{p} {q}\n" for p, q in list(PAIRS) + list(extra_pairs) if p in names and q in names))
    ref = pycolmap.Reconstruction(model(poses, out / "ref")); dbp = out / "database.db"
    ids = triangulation.create_db_from_model(ref, dbp)
    with pycolmap.Database.open(dbp) as d:
        triangulation.import_features(ids, d, FEATS); triangulation.import_matches(ids, d, pf, MATCHES)
        if verify == "pose": triangulation.geometric_verification(ids, ref, d, FEATS, pf, MATCHES)
        else:
            src = sqlite3.connect(OUT / "database_calib.db"); sid = dict(src.execute("select name, image_id from images"))
            for line in pf.read_text().splitlines():
                n0, n1 = line.split(); a0, a1 = sid[n0], sid[n1]; i, j = min(a0, a1), max(a0, a1)
                r = src.execute("select rows, data from two_view_geometries where pair_id=?", (i * M2 + j,)).fetchone()
                if not r or not r[0]: continue
                m = np.frombuffer(r[1], np.uint32).reshape(-1, 2).astype(np.uint32)
                if a0 != i: m = m[:, ::-1]  # stored as (smaller id, larger id) -> (n0, n1)
                d.write_two_view_geometry(ids[n0], ids[n1], pycolmap.TwoViewGeometry(inlier_matches=np.ascontiguousarray(m)))
            src.close()
    # hloc leaves config UNDEFINED, which pycolmap 4's database cache drops -> mark pose-verified pairs CALIBRATED
    c = sqlite3.connect(dbp); c.execute("update two_view_geometries set config=2 where rows>0"); c.commit(); c.close()
    return triangulation.run_triangulation(out, dbp, IMAGES, ref)


def get_poses(rec):
    P = {}
    for i in rec.reg_image_ids():
        im = rec.images[i]; c = im.cam_from_world(); P[im.name] = (np.asarray(c.rotation.matrix()), np.asarray(c.translation))
    return P


def ba(rec, fix_intrinsics=True):
    o = pycolmap.BundleAdjustmentOptions()
    try: o.ceres.loss_function_type = pycolmap.LossFunctionType.CAUCHY  # wrong cross matches must not drag poses
    except AttributeError: pass
    if fix_intrinsics: o.refine_focal_length = o.refine_extra_params = o.refine_principal_point = False
    pycolmap.bundle_adjustment(rec, o); return rec


def video(v):
    for f in sorted(TRAJ.glob(f"{v}_s*.txt")):
        if len(np.atleast_2d(np.loadtxt(f))) >= 6: segment(f)


RA = None


def correct(T, sigma=5.0):
    """SLAM yaw drift fix (iterations.md slam2): global rotation averaging (ra.py) is right while walking (0.3-0.5 deg per
    step vs SLAM) and drift-free, SLAM is right through fast pans. W(t) = R_ra * R_slam^T at walking map frames
    (SLAM turn rate < 8 deg/s), outliers > 15 deg from the local (time-smoothed) mean dropped, Gaussian-smoothed in time (sigma 5 s);
    rotations -> W(t) R_slam(t), positions -> SLAM steps rotated by W(t) and re-integrated. T rows: t xyz qxyzw (T_WC)."""
    global RA
    if RA is None:
        z = np.load(OUT / "ra_rotations_all.npz") if (OUT / "ra_rotations_all.npz").exists() else np.load(OUT / "ra_rotations.npz")
        RA = {str(n): R.T for n, R in zip(z["names"], z["R_cw"])}  # R_wc
    t = T[:, 0]; Rs = Rotation.from_quat(T[:, 4:8]); v = CURRENT_VIDEO
    rate = np.array([np.degrees((Rs[min(np.searchsorted(t, x + 1.0), len(t) - 1)] * Rs[k].inv()).magnitude()) for k, x in enumerate(t)])
    ws, wt = [], []
    for n, Rw in RA.items():
        if vid(n) != v: continue
        tq = video_time(n); k = np.searchsorted(t, tq)
        if k == 0 or k == len(t) or t[k] - t[k - 1] > 0.6 or rate[k] >= 8: continue
        ws.append(Rotation.from_matrix(Rw) * Slerp(t[k - 1:k + 1], Rs[k - 1:k + 1])([tq])[0].inv()); wt.append(tq)
    if len(ws) < 5: return None
    Wq = Rotation.concatenate(ws); wt = np.array(wt)
    g = lambda x: np.exp(-0.5 * ((wt - x) / sigma) ** 2) + 1e-12
    loc = Rotation.concatenate([Wq.mean(weights=g(x)) for x in wt])  # drift changes over time: reject against the LOCAL mean
    keep = (Wq * loc.inv()).magnitude() < np.radians(15)
    if keep.sum() < 3: keep[:] = True
    Wq, wt = Wq[keep], wt[keep]
    W = Rotation.concatenate([Wq.mean(weights=np.exp(-0.5 * ((wt - x) / sigma) ** 2) + 1e-12) for x in t])
    C = T[:, 1:4]; d = np.diff(C, axis=0); Cn = np.vstack([np.zeros(3), np.cumsum(W[:-1].apply(d), axis=0)])
    out = T.copy(); out[:, 1:4] = Cn; out[:, 4:8] = (W * Rs).as_quat()
    print(f"  drift fix: {keep.sum()}/{len(keep)} walking anchors, correction spread {np.degrees((W * W[0].inv()).magnitude()).max():.0f} deg", flush=True)
    return out


CURRENT_VIDEO = None


def segment(f):
    global CURRENT_VIDEO
    v, trk = f.stem.split("_")[0], f.stem; CURRENT_VIDEO = v
    T = np.atleast_2d(np.loadtxt(f))
    if FIX_DRIFT:
        Tc = correct(T)
        if Tc is None: print(f"[segment {trk}] no RA anchors, skipped"); return
        T = Tc
    t = T[:, 0]
    rot = Slerp(t, Rotation.from_quat(T[:, 4:8]))  # T_WC, quaternion x y z w
    poses = {}
    for n in map_images():
        if vid(n) != v: continue
        tq = video_time(n); k = np.searchsorted(t, tq)
        if k == 0 or k == len(t) or t[k] - t[k - 1] > 0.6: continue  # outside this segment / across a gap
        a = (tq - t[k - 1]) / (t[k] - t[k - 1]); c = (1 - a) * T[k - 1, 1:4] + a * T[k, 1:4]
        R_wc = rot([tq])[0].as_matrix(); poses[n] = (R_wc.T, -R_wc.T @ c)
    if len(poses) < 3: return
    rec = triangulate(poses, S / f"vid-{trk}")
    print(f"[segment {trk}] {len(poses)} map frames posed, {rec.num_points3D()} points", flush=True)


def sim3_between(ra, rb, na, nb):
    """3D-3D correspondences from matches between images of model a and model b -> robust Sim3 (a_from_b)."""
    ia = {im.name: im for im in ra.images.values()}; ib = {im.name: im for im in rb.images.values()}
    Xa, Xb = [], []
    for p, q in PAIRS:
        if p in ib and q in ia: p, q = q, p
        if p not in ia or q not in ib: continue
        m, _ = get_matches(MATCHES, p, q); A, B = ia[p], ib[q]
        for i, j in m:
            if A.points2D[i].has_point3D() and B.points2D[j].has_point3D():
                Xa.append(ra.points3D[A.points2D[i].point3D_id].xyz); Xb.append(rb.points3D[B.points2D[j].point3D_id].xyz)
    if len(Xa) < 30: return None, 0
    thr = 0.4  # SLAM units; all segments measured 1.2-2.6 m/unit (metrics.py), so ~0.5-1 m
    r = pycolmap.estimate_sim3d_robust(np.array(Xb), np.array(Xa), pycolmap.RANSACOptions(max_error=thr))
    return (r["tgt_from_src"], int(r["num_inliers"])) if r else (None, 0)


def merge(only=(), min_inl=100, min_weak=50):
    vids = sorted(p.name[4:] for p in S.glob("vid-v*") if not only or p.name[4:].split("_")[0] in only); R = {v: pycolmap.Reconstruction(S / f"vid-{v}") for v in vids}
    ref = max(vids, key=lambda v: R[v].num_reg_images())
    E, W = {}, {}
    for i, a in enumerate(vids):
        for b in vids[i + 1:]:
            sim, n = sim3_between(R[a], R[b], a, b); print(f"  {a} <- {b}: {n} inliers", flush=True)
            if sim is not None and n >= min_inl: E[(a, b)] = (sim, n); E[(b, a)] = (sim.inverse(), n)
            elif sim is not None and n >= min_weak: W[(a, b)] = (sim, n); W[(b, a)] = (sim.inverse(), n)
    G = {ref: pycolmap.Sim3d()}  # ref_from_v, Prim on inlier counts
    while True:
        cand = [(n, a, b) for (a, b), (s, n) in E.items() if a in G and b not in G]
        if not cand:  # a whole cluster (e.g. the 1호선-inside videos) can hang off the tree by one weak link only
            weak = [(n, a, b) for (a, b), (s, n) in W.items() if a in G and b not in G]
            if not weak: break
            n, a, b = max(weak); G[b] = G[a] * W[(a, b)][0]; print(f"  attach {b} via {a} ({n} inliers, WEAK link)", flush=True); continue
        n, a, b = max(cand); G[b] = G[a] * E[(a, b)][0]; print(f"  attach {b} via {a} ({n} inliers)", flush=True)
    print("unattached segments:", sorted(set(vids) - set(G)), flush=True)
    poses = {}
    for v, sim in G.items():
        M = np.asarray(sim.matrix()); s = np.cbrt(np.linalg.det(M[:, :3])); Rs = M[:, :3] / s
        for n, (Rcw, tcw) in get_poses(R[v]).items():
            c = M[:, :3] @ (-Rcw.T @ tcw) + M[:, 3]; Rn = Rcw @ Rs.T; poses[n] = (Rn, -Rn @ c)
    rec = triangulate(poses, S / "frames-tri", verify="db"); n0 = rec.num_points3D()
    rec = refine(rec, S / "frames-tri"); out = OUT / "sfm-slam-frames"; out.mkdir(exist_ok=True); rec.write(out)
    print(f"[merge] {len(poses)} frames from {len(G)} videos, {n0} points; after BA: {rec.summary()}", flush=True)


def photos(variant):
    base = pycolmap.Reconstruction(OUT / "sfm-slam-frames"); poses = get_poses(base)
    byname = {im.name: im for im in base.images.values()}
    ph = [n for n in (map_images() + (holdout() if variant == "ref" else [])) if n.startswith("photos/")]
    w, h, p = CAMS[1]; cam = pycolmap.Camera(model="SIMPLE_RADIAL", width=w, height=h, params=p)
    ok = 0
    for n in ph:
        kp = get_keypoints(FEATS, n) + 0.5; q2, X, seen = [], [], set()
        for a, b in PAIRS:
            f = b if a == n else a if b == n else None
            if f not in byname: continue
            m, _ = get_matches(MATCHES, n, f)
            for i, j in m:
                pt = byname[f].points2D[j]
                if pt.has_point3D() and i not in seen: seen.add(i); q2.append(kp[i]); X.append(base.points3D[pt.point3D_id].xyz)
        if len(q2) < 20: continue
        r = pycolmap.estimate_and_refine_absolute_pose(np.array(q2), np.array(X), cam, estimation_options={"ransac": {"max_error": 12.0}})
        if r and r["num_inliers"] >= 50:
            c = r["cam_from_world"]; poses[n] = (np.asarray(c.rotation.matrix()), np.asarray(c.translation)); ok += 1
    print(f"[photos {variant}] registered {ok}/{len(ph)} photos by PnP", flush=True)
    rec = triangulate(poses, S / f"{variant}-tri", verify="db"); rec = refine(rec, S / f"{variant}-tri")
    out = OUT / f"sfm-slam-{variant}"; out.mkdir(exist_ok=True); rec.write(out)
    print(f"[photos {variant}] {rec.summary()}", flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "video": [video(v) for v in sys.argv[2:] if not v.startswith("--")]
    elif cmd == "merge": merge(sys.argv[2:])
    elif cmd == "photos": photos(sys.argv[2])
