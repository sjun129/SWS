"""Iteration 3: photo skeleton. Retrieval over all images picked mostly video frames, so photos had few photo-photo
pairs. Add: photo sequence (IMG number +-5, photos are chronological) + NetVLAD top-10 among photos (holdout included,
the reference model needs them). Matches are appended to out/matches.h5 and verified into out/database_calib.db."""
import h5py, numpy as np, pycolmap
from hloc import match_features, reconstruction
from hloc.triangulation import import_matches, estimation_and_geometric_verification
from s2 import OUT, map_images, holdout

ph = sorted(n for n in map_images() + holdout() if n.startswith("photos/"))
with h5py.File(OUT / "global.h5", "r") as f: G = np.stack([f[n]["global_descriptor"][()] for n in ph]).astype(np.float32)
S = G @ G.T; np.fill_diagonal(S, -np.inf)
old = {tuple(sorted(l.split())) for l in (OUT / "pairs-all.txt").read_text().splitlines() if l.strip()}
new = set()
for i in range(len(ph)):
    for j in list(range(max(0, i - 5), min(len(ph), i + 6))) + list(np.argsort(-S[i])[:10]):
        if i != j and tuple(sorted((ph[i], ph[j]))) not in old: new.add(tuple(sorted((ph[i], ph[j]))))
pf = OUT / "pairs-photos.txt"; pf.write_text("".join(f"{p} {q}\n" for p, q in sorted(new))); print(len(ph), "photos,", len(new), "new pairs", flush=True)
match_features.main(match_features.confs["superpoint+lightglue"], pf, features=OUT / "feats_masked.h5", matches=OUT / "matches.h5")
db = OUT / "database_calib.db"; ids = reconstruction.get_image_ids(db)
with pycolmap.Database.open(db) as d: import_matches(ids, d, pf, OUT / "matches.h5")
estimation_and_geometric_verification(db, pf)
with open(OUT / "pairs-all.txt", "a") as f: f.write(pf.read_text())
print("done", flush=True)
