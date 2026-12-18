"""Step 6: localize the holdout frames against the packaged candidate with the live server's own code (server._localize,
no HTTP, no prior), with the ARCore intrinsics, and score them against the BA-corrected poses of out/sfm-ref (holdout
included) aligned to the map by a robust Sim3 on shared camera centres.  python loc_eval.py <map_id>  -> out/loc_eval_<map_id>.json
Env: REF_MODEL (default sfm-ref), TMIN / TMAX (holdout frames in [TMIN, TMAX) s only, for section maps),
PRIOR_R (m): send the app's tracking prior {position: ground truth, radiusM: PRIOR_R} (optimistic: AR tracking predicts the
position to a few metres); output then out/loc_eval_<map_id>_prior<R>.json."""
import json, os, sys, time, numpy as np, cv2, pycolmap
from pathlib import Path
from s3 import D, OUT, IMAGES, lines, name_t, track

MAP_ID = sys.argv[1]
ev = D / "evalmaps"; ev.mkdir(exist_ok=True)
if not (ev / MAP_ID).exists(): os.symlink(Path.home() / "vps/candidates" / MAP_ID, ev / MAP_ID)
os.environ["VPS_MAPS_DIR"] = str(ev)  # the server module loads only this candidate, never ~/vps/maps
sys.path.insert(0, str(Path.home() / "vps/server"))
import server  # noqa: E402
from geometry import quat_to_matrix  # noqa: E402

m = server.MAPS[MAP_ID]


def poses(r):
    P = {}
    for im in r.images.values():
        c = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        R = np.asarray(c.rotation.matrix()); P[im.name] = (-R.T @ np.asarray(c.translation), R)
    return P


Pm, Pr = poses(m.rec), poses(pycolmap.Reconstruction(OUT / os.environ.get("REF_MODEL", "sfm-ref")))
HOLD = [h for h in lines("holdout.txt") if float(os.environ.get("TMIN", 0)) <= name_t(h) < float(os.environ.get("TMAX", 1e9))]
common = [n for n in Pr if n in Pm]
sim = pycolmap.estimate_sim3d_robust(np.array([Pr[n][0] for n in common]), np.array([Pm[n][0] for n in common]),
                                     pycolmap.RANSACOptions(max_error=0.3 / m.frame.scale))["tgt_from_src"]
M = np.asarray(sim.matrix()); sc = np.cbrt(np.linalg.det(M[:, :3])); Rs = M[:, :3] / sc
align = np.linalg.norm(np.array([M[:, :3] @ Pr[n][0] + M[:, 3] for n in common]) - np.array([Pm[n][0] for n in common]), axis=1) * m.frame.scale
c = track()[0]["camera"]
SEG = [(0, "s1 B3 2호선 승강장"), (510, "s2 B2 2호선 환승홀"), (810, "s3 1호선 승강장"), (1170, "s4 환승홀→1호선 대합실"),
       (1380, "s5 2호선 대합실 서쪽"), (1514, "s6 벽돌 통로"), (1574, "s7 롯데")]  # as overlay.py SEGS
seg_of = lambda t: next(lab for t0, lab in reversed(SEG) if t >= t0)
MC = np.array([m.frame.point(Pm[n][0]) for n in Pm])  # map camera centres (map frame)
K = {"fx": c["fx"], "fy": c["fy"], "cx": c["cx"], "cy": c["cy"], "width": 1080, "height": 1920}
rows = []
for h in HOLD:
    gray = cv2.imread(str(IMAGES / h), cv2.IMREAD_GRAYSCALE); PR = float(os.environ.get("PRIOR_R", 0))
    gp0 = m.frame.point(M[:, :3] @ Pr[h][0] + M[:, 3]) if h in Pr else None
    prior = {"position": [float(v) for v in gp0], "radiusM": PR} if PR and gp0 is not None else None
    t0 = time.time(); r = server._localize(m, gray, K, [0, 0, 0, 1], prior); dt = time.time() - t0
    row = {"name": h, "t": name_t(h), "segment": seg_of(name_t(h)), "block": int((name_t(h) - 100) // 200), "success": r["success"], "inliers": r.get("inliers", 0), "reason": r.get("reason"), "sec": round(dt, 2)}
    if h in Pr:
        cc, R = Pr[h]; gp = m.frame.point(M[:, :3] @ cc + M[:, 3]); gR = m.frame.R @ (R @ Rs.T).T  # map_from_cam
        row["gt"] = [round(float(v), 3) for v in gp]; row["gt_to_map_camera_m"] = round(float(np.min(np.linalg.norm(MC - gp, axis=1))), 2)
        if r["success"]:
            p = np.array(r["pose"]["position"]); Rq = quat_to_matrix(r["pose"]["rotation"])
            row["pos_err_m"] = round(float(np.linalg.norm(p - gp)), 3)
            row["rot_err_deg"] = round(float(np.degrees(np.arccos(np.clip((np.trace(Rq.T @ gR) - 1) / 2, -1, 1)))), 2)
    rows.append(row); print(row, flush=True)


def stats(rs):
    ok = [r for r in rs if r["success"]]; e = [r for r in ok if "pos_err_m" in r]
    pe, re_ = np.array([r["pos_err_m"] for r in e]), np.array([r["rot_err_deg"] for r in e])
    q = lambda x, p: round(float(np.percentile(x, p)), 3) if len(x) else None
    return {"n": len(rs), "success": len(ok), "success_rate": round(len(ok) / len(rs), 3), "with_gt": len(e),
            "inliers_median": q([r["inliers"] for r in ok], 50) if ok else None,
            "pos_err_median_m": q(pe, 50), "pos_err_p90_m": q(pe, 90), "rot_err_median_deg": q(re_, 50), "rot_err_p90_deg": q(re_, 90),
            "within_1m_10deg": int(np.sum((pe < 1) & (re_ < 10))), "over_5m": int(np.sum(pe > 5))}


out = {"map": MAP_ID, "ref_alignment": {"common": len(common), "scale": round(float(sc), 4), "inliers": int(np.sum(align < 0.3)), "err_median_m": round(float(np.median(align)), 3),
       "err_p90_m": round(float(np.percentile(align, 90)), 3)}, "ref_model": os.environ.get("REF_MODEL", "sfm-ref"), "prior_radius_m": float(os.environ.get("PRIOR_R", 0)), "holdout": len(HOLD), "holdout_in_ref": sum(h in Pr for h in HOLD), "intrinsics": K,
       "all": stats(rows), "per_block": {f"{100 + 200 * b}-{120 + 200 * b}s": stats([r for r in rows if r["block"] == b]) for b in sorted({r["block"] for r in rows})},
       "per_segment": {sg: stats([r for r in rows if r["segment"] == sg]) for sg in sorted({r["segment"] for r in rows})},
       "per_distance_to_map_camera": {f"{lo}-{hi} m": stats(rs) for lo, hi in ((0, 3), (3, 6), (6, 99)) if (rs := [r for r in rows if lo <= r.get("gt_to_map_camera_m", 99) < hi])}, "rows": rows}
(OUT / (f"loc_eval_{MAP_ID}" + (f"_prior{os.environ['PRIOR_R']}" if os.environ.get("PRIOR_R") else "") + ".json")).write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(json.dumps({k: v for k, v in out.items() if k != "rows"}, ensure_ascii=False, indent=1))
