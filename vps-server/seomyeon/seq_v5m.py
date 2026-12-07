"""Rebuild v5 alone with temporal pairs only (|dt| <= 3 s, all yaw combos), to test whether the
platform walk unfolds when look-alike screen-door bays cannot be matched across time."""
import json, pycolmap, numpy as np, collections, time
from pathlib import Path
from hloc import reconstruction, match_features
V = Path("data/seomyeon/views"); OUT = V / "out"
imgs = sorted(str(p.relative_to(V / "images")) for p in (V / "images" / "v5").glob("*.jpg"))
fr = lambda n: int(n.split("/")[1][:5])
avail = set()
for l in (OUT / "pairs-noxline.txt").read_text().splitlines():  # only pairs that were matched already
    p, q = l.split(); avail.add((p, q)); avail.add((q, p))
pairs = [(p, q) for i, p in enumerate(imgs) for q in imgs[i + 1:] if abs(fr(p) - fr(q)) <= 3 and (p, q) in avail]
(OUT / "pairs-v5seq.txt").write_text("".join(f"{p} {q}\n" for p, q in pairs))
print(len(imgs), "images", len(pairs), "temporal pairs (already matched)")
match_features.main(match_features.confs["superpoint+lightglue"], OUT / "pairs-v5seq.txt", features=OUT / "feats_masked.h5", matches=OUT / "matches_v5masked.h5", overwrite=True)
cam = json.loads((V / "cameras.json").read_text())
opts = pycolmap.ImageReaderOptions(camera_model=cam["model"], camera_params=",".join(map(str, cam["params"])))
t0 = time.time()
m = reconstruction.main(OUT / "sfm-v5seqm", V / "images", OUT / "pairs-v5seq.txt", OUT / "feats_masked.h5", OUT / "matches_v5masked.h5", image_list=imgs,
    camera_mode=pycolmap.CameraMode.SINGLE, image_options=opts,
    mapper_options={"ba_refine_focal_length": False, "ba_refine_principal_point": False, "ba_refine_extra_params": False})
print("time %.0f s" % (time.time() - t0)); print(m.summary())
C = collections.defaultdict(list); ups = []
for im in m.images.values():
    t = im.cam_from_world(); R = np.asarray(t.rotation.matrix()); C[fr(im.name)].append(-R.T @ np.asarray(t.translation)); ups.append(-R[1])
up = np.mean(ups, 0); up /= np.linalg.norm(up); ks = sorted(C); P = np.array([np.median(C[k], 0) for k in ks])
hz = P - np.outer(P @ up, up)
steps = np.linalg.norm(np.diff(hz, axis=0), axis=1); s = 1.22 / np.median(steps[steps > np.percentile(steps, 40)])
print("frames", ks[0], "..", ks[-1], len(ks))
for a, b in ((0, 40), (0, 50), (50, 98)):
    ia = ks.index(min(ks, key=lambda k: abs(k - a))); ib = ks.index(min(ks, key=lambda k: abs(k - b)))
    print(f"  {a}-{b}s: straight {np.linalg.norm(hz[ib] - hz[ia]) * s:.1f} m, path {steps[ia:ib].sum() * s:.1f} m, height change {(P[ib] - P[ia]) @ up * s:+.1f} m")
