"""Full Seomyeon rebuild with people masked: temporal pairs inside a video (|dt| <= 3 s), retrieval pairs
across videos (minus L1 <-> L2 platform videos), LightGlue on feats_masked.h5, then global + incremental SfM."""
import json, time, pycolmap
from pathlib import Path
from hloc import match_features, reconstruction
V = Path("data/seomyeon/views"); OUT = V / "out"
vid = lambda n: n.split("/")[0]; fr = lambda n: int(n.split("/")[1][:5])
L1, L2 = {"v3", "v4"}, {"v6"}
keep = []
for l in (OUT / "pairs.txt").read_text().splitlines():
    p, q = l.split(); a, b = vid(p), vid(q)
    if a == b and abs(fr(p) - fr(q)) > 3: continue  # same video, far apart in time: look-alike bays
    if (a in L1 and b in L2) or (a in L2 and b in L1): continue
    keep.append((p, q))
pairs = OUT / "pairs-masked.txt"; pairs.write_text("".join(f"{p} {q}\n" for p, q in keep)); print("pairs", len(keep), flush=True)
t0 = time.time()
match_features.main(match_features.confs["superpoint+lightglue"], pairs, features=OUT / "feats_masked.h5", matches=OUT / "matches_masked.h5")
print("matching %.0f s" % (time.time() - t0), flush=True)
names = sorted(str(p.relative_to(V / "images")) for p in (V / "images").rglob("*.jpg"))
cam = json.loads((V / "cameras.json").read_text())
opts = pycolmap.ImageReaderOptions(camera_model=cam["model"], camera_params=",".join(map(str, cam["params"])))
t0 = time.time()
m = reconstruction.main(OUT / "sfm-masked", V / "images", pairs, OUT / "feats_masked.h5", OUT / "matches_masked.h5", image_list=names,
    camera_mode=pycolmap.CameraMode.SINGLE, image_options=opts,
    mapper_options={"ba_refine_focal_length": False, "ba_refine_principal_point": False, "ba_refine_extra_params": False})
print("incremental %.0f s" % (time.time() - t0), flush=True); print("RESULT", m.summary() if m else "failed", flush=True)
