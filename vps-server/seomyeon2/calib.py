"""Iteration 2 fix: video cameras had no focal prior, so every pair was verified with an F-matrix
(UNCALIBRATED), which is unstable for forward motion in plane-dominated corridors (floor, walls).
Give all cameras a trusted focal prior and re-verify (E-matrix, CALIBRATED) into out/database_calib.db.
Focal: photo EXIF 35 mm-equivalent 23-24 mm -> 2313-2414 px on 3520 px; video frames are the same 9:16 view
scaled by 1920/3520 -> ~1290 px (GLOMAP/incremental runs drifted between 1212 and 1375).  python calib.py [--f 1290]"""
import argparse, sqlite3, numpy as np, pycolmap
from s2 import OUT
from hloc.triangulation import estimation_and_geometric_verification

ap = argparse.ArgumentParser(); ap.add_argument("--f", type=float, default=1290.0); a = ap.parse_args()
dst = OUT / "database_calib.db"
s, c = sqlite3.connect(OUT / "database.db"), sqlite3.connect(dst); s.backup(c); s.close()
for cid, w, h in c.execute("select camera_id, width, height from cameras").fetchall():
    f = a.f * max(w, h) / 1920
    c.execute("update cameras set params=?, prior_focal_length=1 where camera_id=?", (np.array([f, w / 2, h / 2, 0.0]).tobytes(), cid))
    print("camera", cid, w, h, "f", round(f, 1))
c.execute("delete from two_view_geometries"); c.commit(); c.close()
estimation_and_geometric_verification(dst, OUT / "pairs-all.txt")
c = sqlite3.connect(dst)
print("configs", c.execute("select config, count(*), avg(rows) from two_view_geometries group by config").fetchall())
