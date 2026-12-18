"""Step 6c: localize the holdout photos against the packaged candidate with the live server's own code
(server._localize, no HTTP, no prior), and score them against out/sfm-ref (holdout included) aligned to the
map by a robust Sim3 on shared camera centres.  python loc_eval.py <map_id> [map_root]  -> out/loc_eval.json"""
import json, os, sys, time, numpy as np, cv2, pycolmap
from pathlib import Path
from s2 import D, OUT, IMAGES, holdout, manifest, segment_of

MAP_ID = sys.argv[1]
ev = D / "evalmaps"; ev.mkdir(exist_ok=True)
ROOT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path.home() / "vps/candidates"  # evaluation-only packages live under data/seomyeon2
if not (ev / MAP_ID).exists(): os.symlink(ROOT / MAP_ID, ev / MAP_ID)
os.environ["VPS_MAPS_DIR"] = str(ev)  # the server module loads only this candidate, never ~/vps/maps
sys.path.insert(0, str(Path.home() / "vps/server"))
import server  # noqa: E402
from geometry import quat_to_matrix  # noqa: E402

m = server.MAPS[MAP_ID]; man = manifest()


def poses(r):
    P = {}
    for im in r.images.values():
        c = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        R = np.asarray(c.rotation.matrix()); P[im.name] = (-R.T @ np.asarray(c.translation), R)
    return P


Pm, Pr = poses(m.rec), poses(pycolmap.Reconstruction(OUT / os.environ.get("REF_MODEL", "sfm-ref")))
common = [n for n in Pr if n in Pm]
sim = pycolmap.estimate_sim3d_robust(np.array([Pr[n][0] for n in common]), np.array([Pm[n][0] for n in common]),
                                     pycolmap.RANSACOptions(max_error=0.3 / m.frame.scale))["tgt_from_src"]
M = np.asarray(sim.matrix()); sc = np.cbrt(np.linalg.det(M[:, :3])); Rs = M[:, :3] / sc
align = np.linalg.norm(np.array([M[:, :3] @ Pr[n][0] + M[:, 3] for n in common]) - np.array([Pm[n][0] for n in common]), axis=1) * m.frame.scale

pim = next(i for i in m.rec.images.values() if i.name.startswith("photos/")); cam = m.rec.cameras[pim.camera_id]
f, cx, cy = cam.params[:3]  # SIMPLE_RADIAL f, cx, cy (k ignored, as the app sends pinhole intrinsics)
K = {"fx": f, "fy": f, "cx": cx - 0.5, "cy": cy - 0.5, "width": cam.width, "height": cam.height}
rows = []
for h in holdout():
    gray = cv2.imread(str(IMAGES / h), cv2.IMREAD_GRAYSCALE)
    t0 = time.time(); r = server._localize(m, gray, K, [0, 0, 0, 1], None); dt = time.time() - t0
    row = {"name": h, "segment": segment_of(h, man), "success": r["success"], "inliers": r.get("inliers", 0), "reason": r.get("reason"), "sec": round(dt, 2)}
    if h in Pr:
        c, R = Pr[h]; gp = m.frame.point(M[:, :3] @ c + M[:, 3]); gR = m.frame.R @ (R @ Rs.T).T  # map_from_cam
        row["gt"] = [round(float(v), 3) for v in gp]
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


out = {"map": MAP_ID, "ref_alignment": {"common": len(common), "inliers": int(np.sum(align < 0.3)), "err_median_m": round(float(np.median(align)), 3),
       "err_p90_m": round(float(np.percentile(align, 90)), 3)}, "holdout_in_ref": sum(h in Pr for h in holdout()), "intrinsics": K,
       "all": stats(rows), "per_segment": {s: stats([r for r in rows if r["segment"] == s]) for s in sorted({r["segment"] for r in rows})}, "rows": rows}
(OUT / "loc_eval.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(json.dumps({k: v for k, v in out.items() if k != "rows"}, ensure_ascii=False, indent=1))
