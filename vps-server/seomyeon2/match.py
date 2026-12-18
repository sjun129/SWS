"""Step 4: pairs + LightGlue + one COLMAP database (all images, holdout included) with geometric verification.
Pairs: same video |dt| <= 3 s; NetVLAD top-K over map images; forced top-X between the two opposite walks
(1호선-롯백 <-> 롯백-1호선); holdout photos -> top-K map images (only used by the reference reconstruction).
Map / per-segment / reference variants are cut from this one database by sfm.py (no re-verification)."""
import argparse, h5py, numpy as np, pycolmap, torch
from hloc import match_features, reconstruction
from hloc.triangulation import import_features, import_matches, estimation_and_geometric_verification
from s2 import D, IMAGES, OUT, manifest, segment_of, video_time, holdout, map_images

ap = argparse.ArgumentParser()
ap.add_argument("--k", type=int, default=20)
ap.add_argument("--cross", type=int, default=5)
a = ap.parse_args()

man = manifest(); M = map_images(); H = holdout(); allimgs = M + H
with h5py.File(OUT / "global.h5", "r") as f:
    G = torch.from_numpy(np.stack([f[n]["global_descriptor"][()] for n in allimgs]).astype(np.float32)).cuda()
nm = len(M); seg = np.array([segment_of(n, man) for n in allimgs])
vid = np.array([n.split("/")[0] for n in allimgs]); t = np.array([video_time(n) or -1e9 for n in allimgs])
pairs = set()
add = lambda i, j: pairs.add((min(i, j), max(i, j))) if i != j else None

# sequential
for i in range(nm):
    for j in range(i + 1, nm):
        if vid[i] == vid[j] and vid[i] != "photos" and abs(t[i] - t[j]) <= 3: add(i, j)
nseq = len(pairs)

S = (G[:nm] @ G[:nm].T).cpu().numpy(); np.fill_diagonal(S, -np.inf)
for i in range(nm):
    for j in np.argsort(-S[i])[:a.k]: add(i, j)
nret = len(pairs) - nseq

A, B = np.where(seg[:nm] == "1호선-롯백")[0], np.where(seg[:nm] == "롯백-1호선")[0]
for P, Q in ((A, B), (B, A)):
    for i in P:
        for j in Q[np.argsort(-S[i, Q])[:a.cross]]: add(i, j)
ncross = len(pairs) - nseq - nret

Sh = (G[nm:] @ G[:nm].T).cpu().numpy()
for h in range(len(H)):
    for j in np.argsort(-Sh[h])[:a.k]: add(nm + h, j)
print(f"pairs: {nseq} sequential, {nret} retrieval, {ncross} forced opposite-walk, {len(pairs) - nseq - nret - ncross} holdout; total {len(pairs)}", flush=True)
pf = OUT / "pairs-all.txt"; pf.write_text("".join(f"{allimgs[i]} {allimgs[j]}\n" for i, j in sorted(pairs)))

match_features.main(match_features.confs["superpoint+lightglue"], pf, features=OUT / "feats_masked.h5", matches=OUT / "matches.h5")

db = OUT / "database.db"
reconstruction.create_empty_db(db)
reconstruction.import_images(IMAGES, db, pycolmap.CameraMode.PER_FOLDER, allimgs)
ids = reconstruction.get_image_ids(db)
with pycolmap.Database.open(db) as d:
    import_features(ids, d, OUT / "feats_masked.h5")
    import_matches(ids, d, pf, OUT / "matches.h5")
estimation_and_geometric_verification(db, pf, verbose=False)
print("database done", flush=True)
