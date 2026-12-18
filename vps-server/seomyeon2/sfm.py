"""Step 5: SfM on a subset of out/database.db (no re-matching).  python sfm.py <variant>[@mode] ... [--inc]
variant: map (holdout excluded), ref (all images), seg0/seg1/seg2 (map images of one segment, s2.SEGS order)
mode:    all (default) | seq (same video |dt| <= 3 s only) | xN (seq + other pairs with >= N verified inliers) | ph (photos only)
--inc:   incremental mapper instead of global (GLOMAP).  --db database_calib.db: see calib.py.  Largest model -> out/sfm-<variant>[@mode][-inc]/."""
import argparse, sqlite3, time, pycolmap
from s2 import IMAGES, OUT, SEGS, manifest, segment_of, video_time, holdout, map_images

ap = argparse.ArgumentParser(); ap.add_argument("variants", nargs="+"); ap.add_argument("--inc", action="store_true")
ap.add_argument("--db", default="database.db", help="base database under out/ (database_calib.db: calibrated re-verification, tag suffix -cal)")
a = ap.parse_args()
M2 = 2147483647
man = manifest()


def seq(p, q):
    tp, tq = video_time(p), video_time(q)
    return tp is not None and tq is not None and p.split("/")[0] == q.split("/")[0] and abs(tp - tq) <= 3


for spec in a.variants:
    v, mode = (spec.split("@") + ["all"])[:2]
    keep = set(map_images() + holdout()) if v == "ref" else set(map_images()) if v == "map" else \
        {n for n in map_images() if segment_of(n, man) == SEGS[int(v[3:])]}
    if mode == "ph": keep = {n for n in keep if n.startswith("photos/")}
    tag = spec + ("-cal" if a.db != "database.db" else "") + ("-inc" if a.inc else ""); d = OUT / f"sfm-{tag}"; d.mkdir(exist_ok=True); db = d / "database.db"
    if db.exists(): db.unlink()
    s, c = sqlite3.connect(OUT / a.db), sqlite3.connect(db); s.backup(c); s.close()
    name = dict(c.execute("select image_id, name from images"))
    minx = int(mode[1:]) if mode.startswith("x") else 0
    drop = []
    for p, rows in c.execute("select pair_id, rows from two_view_geometries"):
        n0, n1 = name[p // M2], name[p % M2]
        if n0 not in keep or n1 not in keep or (mode == "seq" and not seq(n0, n1)) or (minx and not seq(n0, n1) and rows < minx):
            drop.append((p,))
    c.executemany("delete from two_view_geometries where pair_id=?", drop); c.commit()
    left = c.execute("select count(*) from two_view_geometries where rows > 0").fetchone()[0]; c.close()
    print(f"[{tag}] {len(keep)} images, {left} verified pairs kept", flush=True)
    t0 = time.time()
    if a.inc:
        recs = pycolmap.incremental_mapping(db, IMAGES, d / "models", pycolmap.IncrementalPipelineOptions())
    else:
        recs = pycolmap.global_mapping(db, IMAGES, d / "models", pycolmap.GlobalPipelineOptions())
    recs = sorted(recs.values(), key=lambda r: -r.num_reg_images()); sizes = [r.num_reg_images() for r in recs]
    recs[0].write(d)
    print(f"[{tag}] {time.time() - t0:.0f} s | registered {sizes[0]}/{len(keep)} ({sizes[0] / len(keep):.1%}) in largest | "
          f"models {len(sizes)} sizes {sizes[:10]}", flush=True)
    print(f"[{tag}]", recs[0].summary().replace("\n", " "), flush=True)
