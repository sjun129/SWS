"""Global rotation averaging only (GLOMAP's first stage) over the verified pair graph of database_calib.db, map images.
GLOMAP's positions collapsed on this footage (iterations.md), its rotations need no positions; SLAM rotations drift
(arcs/spirals). Writes out/ra_rotations.npz: names, R_cw (n,3,3).   python ra.py [--with-holdout]"""
import argparse, sqlite3, numpy as np, pycolmap
from s2 import IMAGES, OUT, map_images, holdout

ap = argparse.ArgumentParser(); ap.add_argument("--with-holdout", action="store_true"); a = ap.parse_args()
keep = set(map_images() + (holdout() if a.with_holdout else []))
d = OUT / "ra"; d.mkdir(exist_ok=True); db = d / "database.db"
if db.exists(): db.unlink()
s, c = sqlite3.connect(OUT / "database_calib.db"), sqlite3.connect(db); s.backup(c); s.close()
name = dict(c.execute("select image_id, name from images")); M2 = 2147483647
c.executemany("delete from two_view_geometries where pair_id=?",
              [(p,) for p, in c.execute("select pair_id from two_view_geometries") if name[p // M2] not in keep or name[p % M2] not in keep])
c.commit(); c.close()
o = pycolmap.GlobalPipelineOptions()
for k in ("skip_track_establishment", "skip_global_positioning", "skip_bundle_adjustment", "skip_retriangulation"): setattr(o.mapper, k, True)
recs = pycolmap.global_mapping(db, IMAGES, d / "models", o)
names, Rs = [], []
for r in recs.values():
    for i in r.reg_image_ids():
        im = r.images[i]; names.append(im.name); Rs.append(np.asarray(im.cam_from_world().rotation.matrix()))
print("components", [r.num_reg_images() for r in recs.values()], "rotations", len(names), "of", len(keep))
np.savez(OUT / ("ra_rotations_all.npz" if a.with_holdout else "ra_rotations.npz"), names=np.array(names), R_cw=np.array(Rs),
         comp=np.concatenate([[k] * r.num_reg_images() for k, r in enumerate(recs.values())]))
