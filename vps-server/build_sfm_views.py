"""SfM for pinhole views cut from 360 video: python build_sfm_views.py <views_dir> [--k 15]

<views_dir> is the output of equirect_to_views.py (images/, cameras.json, pairs-seq.txt).
Same features/matcher as the S06 build (superpoint_aachen + superpoint+lightglue, NetVLAD retrieval),
plus the rig-like sequential pairs. All views share one exactly known PINHOLE camera, so intrinsics are
fixed instead of estimated. Writes <views_dir>/out/{feats,global,matches}.h5 and <views_dir>/out/sfm,
ready for: python build_map.py <map_id> <views_dir>/out/sfm <views_dir>/out/feats.h5 <views_dir>/images --scale M
"""
import argparse
import json
from pathlib import Path

import pycolmap
from hloc import extract_features, match_features, pairs_from_retrieval, reconstruction

ap = argparse.ArgumentParser()
ap.add_argument("views", type=Path)
ap.add_argument("--k", type=int, default=15, help="retrieval neighbours per image")
a = ap.parse_args()

images, out = a.views / "images", a.views / "out"
out.mkdir(exist_ok=True)
names = sorted(str(p.relative_to(images)).replace("\\", "/") for p in images.rglob("*.jpg"))
feats, gfeats, matches = out / "feats.h5", out / "global.h5", out / "matches.h5"

extract_features.main(extract_features.confs["superpoint_aachen"], images, image_list=names, feature_path=feats)
extract_features.main(extract_features.confs["netvlad"], images, image_list=names, feature_path=gfeats)

retr = out / "pairs-retrieval.txt"
pairs_from_retrieval.main(gfeats, retr, a.k)
pairs = out / "pairs.txt"
seen, lines = set(), []
for line in (retr.read_text() + "\n" + (a.views / "pairs-seq.txt").read_text()).splitlines():
    if not line.strip():
        continue
    p, q = line.split()
    key = tuple(sorted((p, q)))
    if p != q and key not in seen:
        seen.add(key)
        lines.append(f"{p} {q}\n")
pairs.write_text("".join(lines))
print(f"{len(names)} images, {len(lines)} pairs")

match_features.main(match_features.confs["superpoint+lightglue"], pairs, features=feats, matches=matches)

cam = json.loads((a.views / "cameras.json").read_text())
opts = pycolmap.ImageReaderOptions(camera_model=cam["model"], camera_params=",".join(map(str, cam["params"])))
model = reconstruction.main(
    out / "sfm", images, pairs, feats, matches, image_list=names,
    camera_mode=pycolmap.CameraMode.SINGLE, image_options=opts,
    mapper_options={"ba_refine_focal_length": False, "ba_refine_principal_point": False, "ba_refine_extra_params": False},
)
print(model.summary() if model else "reconstruction failed")
