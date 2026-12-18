"""Sanity check of seomyeon3-full-all: (1) route B nodes / via vs the full-all camera track (floor points, shared map frame),
(2) server-code localisation of a few frames per section (in-map frames: should be ~0 m)."""
import json, os, sys, numpy as np, cv2
from pathlib import Path
from s3 import D, IMAGES, name_t, track
os.environ["VPS_MAPS_DIR"] = str(D / "evalmaps"); sys.path.insert(0, str(Path.home() / "vps/server"))
ev = D / "evalmaps"
if not (ev / "seomyeon3-full-all").exists(): os.symlink(Path.home() / "vps/candidates/seomyeon3-full-all", ev / "seomyeon3-full-all")
import server
m = server.MAPS["seomyeon3-full-all"]
cams = {im.name: m.frame.point(im.projection_center()) for im in m.rec.images.values()}
Cf = np.array(list(cams.values())) - [0, 1.29, 0]
st = json.loads((D / "viz/demo_B.json").read_text())
pts = [n["pos"] for n in st["nodes"]] + [v for e in st["edges"] for v in e["via"]]
d = np.array([np.min(np.linalg.norm(Cf - p, axis=1)) for p in pts])
print(f"route B points vs full-all track floor: median {np.median(d):.2f} m, p90 {np.percentile(d, 90):.2f} m, max {d.max():.2f} m")
c = track()[0]["camera"]; K = {"fx": c["fx"], "fy": c["fy"], "cx": c["cx"], "cy": c["cy"], "width": 1080, "height": 1920}
names = sorted(cams, key=name_t)
for t in (110, 330, 560, 715, 900, 1110, 1310, 1350, 1450, 1530, 1650, 1710):
    n = min(names, key=lambda x: abs(name_t(x) - t)); r = server._localize(m, cv2.imread(str(IMAGES / n), cv2.IMREAD_GRAYSCALE), K, [0, 0, 0, 1], None)
    e = np.linalg.norm(np.array(r["pose"]["position"]) - cams[n]) if r["success"] else None
    print(n, "success", r["success"], "inliers", r.get("inliers"), "err_m", None if e is None else round(float(e), 3))
