"""Live smoke test of seomyeon3-full-all over HTTP (POST /v1/localize). Query frames are NOT in the map: video frames 0.25 s
after a 2 fps sample (decoded from video.mp4). Ground truth: map-frame centre interpolated in time between the two neighbouring
ref images (BA poses, out/sfm-ref read-only), rotation slerped between them. arPose = the frame's ARCore pose. Prior: tracking
prior {gt, 15 m}; for the route B start (~334 s) also the app's first-fix prior {start node, 25 m}.  -> viz/live_smoke.json"""
import json, subprocess, tempfile, numpy as np, cv2, pycolmap
from pathlib import Path
from s3 import D, OUT, SESSION, VIZ, name_t, track

meta = json.loads((Path.home() / "vps/maps/seomyeon3-full-all/meta.json").read_text()); fr = meta["frame"]
S, Rm, O = fr["scale"], np.array(fr["R"]), np.array(fr["origin"]); to_map = lambda p: S * Rm @ (np.asarray(p) - O)
R = pycolmap.Reconstruction(OUT / "sfm-ref"); ims = sorted(R.images.values(), key=lambda im: name_t(im.name))
TT = np.array([name_t(im.name) for im in ims]); CC = np.array([to_map(im.projection_center()) for im in ims])
RR = [Rm @ np.asarray(im.cam_from_world().rotation.matrix()).T for im in ims]  # map_from_cam (OpenCV axes)
d, F = track(); c = d["camera"]
K = json.dumps({"fx": c["fx"], "fy": c["fy"], "cx": c["cx"], "cy": c["cy"], "width": 1080, "height": 1920})
start = json.loads((D / "viz/demo_B.json").read_text())["nodes"][0]["pos"]
SEG = [(0, "s1 B3 2호선 승강장"), (510, "s2 B2 2호선 환승홀"), (810, "s3 1호선 승강장"), (1170, "s4 환승홀→1호선 대합실"),
       (1380, "s5 2호선 대합실 서쪽"), (1514, "s6 벽돌 통로"), (1574, "s7 롯데")]
seg_of = lambda t: next(l for t0, l in reversed(SEG) if t >= t0)
times = [328, 330, 332, 334, 336, 338, 340, 60, 160, 420] + [560, 600, 640, 780, 800] + [850, 870, 950, 1060, 1150] + \
        [1250, 1290, 1330, 1350, 1370] + [1400, 1440, 1480, 1505, 1512] + [1520, 1540, 1560, 1570] + [1590, 1620, 1660, 1760, 1830]
cap = cv2.VideoCapture(str(SESSION / "video.mp4")); rows = []
def post(img, ar, prior):
    out = subprocess.run(["curl", "-s", "-X", "POST", "localhost:8000/v1/localize", "-F", f"image=@{img};type=image/jpeg", "--form-string", f"intrinsics={K}",
                          "--form-string", f"arPose={ar}", "--form-string", "mapId=seomyeon3-full-all", "--form-string", f"prior={json.dumps(prior)}"],
                         capture_output=True, text=True).stdout
    return json.loads(out)
for t0 in times:
    k0 = int(np.argmin(np.abs(TT - t0))); t = TT[k0] + 0.25; j = int(np.argmin(np.abs(F[:, 0] - t))); t = F[j, 0]
    cap.set(cv2.CAP_PROP_POS_FRAMES, j); ok, img = cap.read()
    if not ok: continue
    f = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False).name; cv2.imwrite(f, img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    k = int(np.searchsorted(TT, t)); a, b = max(k - 1, 0), min(k, len(TT) - 1); w = 0 if b == a else (t - TT[a]) / (TT[b] - TT[a])
    gt = CC[a] * (1 - w) + CC[b] * w
    from scipy.spatial.transform import Rotation, Slerp
    gR = RR[a] if a == b else Slerp([0, 1], Rotation.from_matrix([RR[a], RR[b]]))(w).as_matrix()
    ar = json.dumps({"position": F[j, 1:4].tolist(), "rotation": F[j, 4:8].tolist()})
    tests = [("track15", {"position": gt.tolist(), "radiusM": 15})] + ([("start25", {"position": start, "radiusM": 25})] if 326 <= t0 <= 342 else [])
    for tag, pr in tests:
        r = post(f, ar, pr); row = {"t": round(float(t), 3), "segment": seg_of(t), "prior": tag, "success": r.get("success"), "inliers": r.get("inliers"),
                                    "reason": r.get("reason"), "ms": r.get("elapsedMs"), "uprightK": r.get("uprightK"), "gap_to_map_frame_s": round(float(t - TT[a]), 3)}
        if r.get("success"):
            from scipy.spatial.transform import Rotation
            Rq = Rotation.from_quat(r["pose"]["rotation"]).as_matrix()
            row["pos_err_m"] = round(float(np.linalg.norm(np.array(r["pose"]["position"]) - gt)), 3)
            row["rot_err_deg"] = round(float(np.degrees(np.arccos(np.clip((np.trace(Rq.T @ gR) - 1) / 2, -1, 1)))), 2)
        rows.append(row); print(row, flush=True)
    Path(f).unlink()
def st(rs):
    ok = [r for r in rs if r["success"]]; e = np.array([r["pos_err_m"] for r in ok]); re_ = np.array([r["rot_err_deg"] for r in ok]); ms = np.array([r["ms"] for r in rs if r["ms"]])
    q = lambda x, p: round(float(np.percentile(x, p)), 2) if len(x) else None
    return {"n": len(rs), "success": len(ok), "pos_med_m": q(e, 50), "pos_p90_m": q(e, 90), "pos_max_m": q(e, 100), "rot_med_deg": q(re_, 50), "ms_med": q(ms, 50), "ms_p90": q(ms, 90)}
out = {"map": "seomyeon3-full-all", "all_track15": st([r for r in rows if r["prior"] == "track15"]),
       "per_segment_track15": {s: st([r for r in rows if r["prior"] == "track15" and r["segment"] == s]) for _, s in SEG},
       "route_B_start_326_342s": {p: st([r for r in rows if r["prior"] == p and 326 <= r["t"] <= 343]) for p in ("track15", "start25")}, "rows": rows}
(VIZ / "live_smoke.json").write_text(json.dumps(out, ensure_ascii=False, indent=1)); print(json.dumps({k: v for k, v in out.items() if k != "rows"}, ensure_ascii=False, indent=1))
