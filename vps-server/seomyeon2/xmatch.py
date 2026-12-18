"""Diagnostic: verified matches (database_calib.db) between a time window of one video and every other video,
binned by the other video's time.  python xmatch.py v5101 495 640 [bin_s]  -> which places it really sees."""
import sqlite3, sys, collections
from s2 import OUT, video_time

v, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]); bs = float(sys.argv[4]) if len(sys.argv) > 4 else 30
c = sqlite3.connect(OUT / "database_calib.db"); name = dict(c.execute("select image_id, name from images")); M = 2147483647
H = collections.Counter(); P = collections.Counter()
for p, rows in c.execute("select pair_id, rows from two_view_geometries where rows >= 40"):
    n0, n1 = name[p // M], name[p % M]
    for x, y in ((n0, n1), (n1, n0)):
        tx = video_time(x)
        if x.startswith(v + "/") and tx is not None and a <= tx < b:
            ty = video_time(y)
            if ty is None: P[y[7:15]] += 1
            elif abs(ty - tx) > 6 or not y.startswith(v + "/"): H[(y.split("/")[0], int(ty // bs * bs))] += rows
for (w, t), n in sorted(H.items()): print(f"{w} {t:4d}-{t + bs:.0f}s: {n} inlier matches")
print("photos:", sorted(P.items())[:40])
