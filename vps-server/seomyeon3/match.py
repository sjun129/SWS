"""Step 3: pairs from the ARCore poses + LightGlue + one COLMAP database (all frames, holdout included) with
RANSAC verification (independent of the poses, so drifted revisits are not rejected).
Pairs for frame i: |dt| <= 2.5 s (sequential); within 8 m (3D) and overlapping view (forward vectors within 60 deg and the
points 3 m ahead within 5 m): up to LOCAL nearest with |dt| <= 30 s and up to REVISIT nearest with |dt| > 30 s (revisits:
forward vectors within 72 deg, 3 m-ahead points within 6 m). Bridges (pt2): up to BRIDGE frames 2.5-45 s away within 25 m that
look the same way (forward within 45 deg, 6 m-ahead points within 6 m), farthest in time first: they span the 20 s holdout
gaps and short stretches without triangulated points (stairs, pans).
Camera: one PINHOLE camera with the ARCore intrinsics (1080x1920)."""
import json, numpy as np, pycolmap
from scipy.spatial import cKDTree
from hloc import match_features, reconstruction
from hloc.triangulation import import_features, import_matches, estimation_and_geometric_verification
from s3 import D, IMAGES, OUT, track, progress

LOCAL, REVISIT, BRIDGE = 8, 12, 4
rows = [l.split("\t") for l in (D / "frames.tsv").read_text().splitlines() if l.strip()]
names = [r[0] for r in rows]; t = np.array([float(r[2]) for r in rows])
q = np.array([[float(v) for v in r[4].split()] for r in rows])
from scipy.spatial.transform import Rotation
R = Rotation.from_quat(q[:, [1, 2, 3, 0]]).as_matrix(); tv = q[:, 4:]
C = -np.einsum("nji,nj->ni", R, tv); fwd = R[:, 2, :]  # camera z axis in world
ahead = C + 3 * fwd
pairs = set(); add = lambda i, j: pairs.add((min(i, j), max(i, j))) if i != j else None
for i in range(len(names)):
    for j in range(i + 1, len(names)):
        if t[j] - t[i] > 2.5: break
        add(i, j)
nseq = len(pairs)
tree = cKDTree(C)
for i, nb in enumerate(tree.query_ball_point(C, 8.0)):
    nb = np.array([j for j in nb if j != i and (fwd[i] @ fwd[j] > 0.5 and np.linalg.norm(ahead[i] - ahead[j]) < 5
                   or abs(t[j] - t[i]) > 30 and fwd[i] @ fwd[j] > 0.3 and np.linalg.norm(ahead[i] - ahead[j]) < 6)], int)
    if not len(nb): continue
    d = np.linalg.norm(C[nb] - C[i], axis=1); far = np.abs(t[nb] - t[i]) > 30
    for m, k in ((~far, LOCAL), (far, REVISIT)):
        for j in nb[m][np.argsort(d[m])][:k]: add(i, j)
nloc = len(pairs)
ahead6 = C + 6 * fwd
for i, nb in enumerate(tree.query_ball_point(C, 25.0)):
    nb = [j for j in nb if 2.5 < abs(t[j] - t[i]) <= 45 and fwd[i] @ fwd[j] > 0.7 and np.linalg.norm(ahead6[i] - ahead6[j]) < 6]
    for j in sorted(nb, key=lambda j: -abs(t[j] - t[i]))[:BRIDGE]: add(i, j)
nrev = sum(abs(t[i] - t[j]) > 30 for i, j in pairs)
msg = f"pairs: {nseq} sequential, {nloc - nseq} pose-neighbour, {len(pairs) - nloc} bridge ({nrev} with |dt|>30 s); total {len(pairs)}"
print(msg, flush=True); progress(msg)
pf = OUT / "pairs-all.txt"; pf.write_text("".join(f"{names[i]} {names[j]}\n" for i, j in sorted(pairs)))
match_features.main(match_features.confs["superpoint+lightglue"], pf, features=OUT / "feats_masked.h5", matches=OUT / "matches.h5")

d, _ = track(); c = d["camera"]
db = OUT / "database.db"
if db.exists(): db.unlink()
reconstruction.create_empty_db(db)
reconstruction.import_images(IMAGES, db, pycolmap.CameraMode.SINGLE, names)
ids = reconstruction.get_image_ids(db)
with pycolmap.Database.open(db) as dbh:
    cams = dbh.read_all_cameras(); cam = cams[0] if isinstance(cams, list) else next(iter(cams.values()))
    assert (cam.width, cam.height) == (1080, 1920), (cam.width, cam.height)
    cam.model = "PINHOLE"; cam.params = [c["fx"], c["fy"], c["cx"], c["cy"]]; cam.has_prior_focal_length = True
    dbh.update_camera(cam)
    import_features(ids, dbh, OUT / "feats_masked.h5")
    import_matches(ids, dbh, pf, OUT / "matches.h5")
estimation_and_geometric_verification(db, pf, verbose=False)
with pycolmap.Database.open(db) as dbh:
    msg = f"database: {dbh.num_images()} images, {dbh.num_verified_image_pairs()} verified pairs"
print(msg); progress(msg)
