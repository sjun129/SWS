"""Split Seomyeon into area sub-models so look-alike platforms never share a model.
Reuses feats.h5 / matches.h5; each area keeps only pairs whose both images are in it.
Boundary frames are shared (overlap) so the sub-models can be chained into one frame later."""
import json, sys, pycolmap
from pathlib import Path
from hloc import reconstruction
V = Path("data/seomyeon/views"); OUT = V / "out"
def rng(v, a, b): return [(v, a, b)]
AREAS = {  # (video, first frame, last frame) inclusive; overlaps of ~5 frames at area borders
    "l1":   rng("v3", 0, 9999) + rng("v4", 0, 9999) + rng("v5", 66, 9999),
    "l2":   rng("v6", 0, 9999) + rng("v5", 0, 40) + rng("v7", 92, 9999),
    "hall": rng("v1", 0, 9999) + rng("v2", 0, 9999) + rng("v8", 0, 9999) + rng("v5", 34, 72) + rng("v7", 0, 98),
}
names = sorted(str(p.relative_to(V / "images")) for p in (V / "images").rglob("*.jpg"))
cam = json.loads((V / "cameras.json").read_text())
opts = pycolmap.ImageReaderOptions(camera_model=cam["model"], camera_params=",".join(map(str, cam["params"])))
pairs_all = [l.split() for l in (OUT / "pairs-noxline.txt").read_text().splitlines() if l.strip()]
for area in sys.argv[1:] or AREAS:
    def keep(n):
        v, f = n.split("/")[0], int(n.split("/")[1][:5])
        return any(v == vv and a <= f <= b for vv, a, b in AREAS[area])
    imgs = [n for n in names if keep(n)]; S = set(imgs)
    pairs = OUT / f"pairs-{area}.txt"
    pairs.write_text("".join(f"{p} {q}\n" for p, q in pairs_all if p in S and q in S))
    print(area, len(imgs), "images", flush=True)
    m = reconstruction.main(OUT / f"sfm-{area}", V / "images", pairs, OUT / "feats.h5", OUT / "matches.h5", image_list=imgs,
        camera_mode=pycolmap.CameraMode.SINGLE, image_options=opts,
        mapper_options={"ba_refine_focal_length": False, "ba_refine_principal_point": False, "ba_refine_extra_params": False})
    print(area, "RESULT", m.summary() if m else "failed", flush=True)
