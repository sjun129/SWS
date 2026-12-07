"""Keep cross-video links only when strongly verified, then global SfM; report the station checks.
python xfilter.py <min_inliers> ...   (one run per threshold)"""
import sys, sqlite3, shutil, time, collections, numpy as np, pycolmap
from pathlib import Path
O = Path("data/seomyeon/views/out"); SRC = O / "sfm-masked/database.db"; M = 2147483647


def checks(r, tag):
    C = collections.defaultdict(list); ups = []
    for im in r.images.values():
        t = im.cam_from_world(); R = np.asarray(t.rotation.matrix()); C[im.name.rsplit("_y", 1)[0]].append(-R.T @ np.asarray(t.translation)); ups.append(-R[1])
    up = np.mean(ups, 0); up /= np.linalg.norm(up); fr = {k: np.median(v, 0) for k, v in C.items()}
    hz = lambda P: P - np.outer(P @ up, up)
    st = [np.linalg.norm(hz((fr[k] - fr[p])[None])[0]) for k in fr for p in [f"{k.split('/')[0]}/{int(k.split('/')[1]) - 1:05d}"] if p in fr]
    st = np.array(st); s = 1.22 / np.median(st[st > np.percentile(st, 40)])
    g = lambda v, a=0, b=9999: np.array([fr[k] for k in sorted(fr) if k.startswith(v + "/") and a <= int(k.split("/")[1]) <= b])
    def ax(P): q = hz(P - np.median(P, 0)); q = q[np.linalg.norm(q, axis=1) < np.percentile(np.linalg.norm(q, axis=1), 90)]; return np.linalg.svd(q)[2][0]
    P34, P6 = np.vstack([g("v3"), g("v4")]), g("v6")
    dh = (np.median(P34, 0) - np.median(P6, 0)) @ up * s
    ang = np.degrees(np.arccos(abs(ax(P34) @ ax(P6))))
    e = g("v5", 48, 98); climb = (np.median(e[-5:], 0) - np.median(e[:5], 0)) @ up * s if len(e) > 10 else float("nan")
    w = g("v5", 0, 48); walk = np.linalg.norm(hz((w[-1] - w[0])[None])[0]) * s if len(w) > 2 else float("nan")
    print(f"[{tag}] frames {len(fr)}/912 | L1-L2 platform height {dh:+.1f} m (want +5) | axis angle {ang:.0f} (want 72) | v5 climb {climb:+.1f} m | v5 platform walk {walk:.0f} m", flush=True)


for thr in map(int, sys.argv[1:]):
    d = O / f"sfm-x{thr}"; d.mkdir(exist_ok=True); db = d / "database.db"
    s, t = sqlite3.connect(SRC), sqlite3.connect(db); s.backup(t); s.close()
    name = {i: n for i, n in t.execute("select image_id, name from images")}
    drop = [pid for pid, rows in t.execute("select pair_id, rows from two_view_geometries")
            if name[pid // M].split("/")[0] != name[pid % M].split("/")[0] and rows < thr]
    t.executemany("delete from two_view_geometries where pair_id=?", [(p,) for p in drop]); t.commit(); t.close()
    print(f"thr {thr}: dropped {len(drop)} weak cross-video links", flush=True)
    t0 = time.time(); recs = pycolmap.global_mapping(db, O.parent / "images", d / "models")
    r = max(recs.values(), key=lambda r: r.num_reg_images()); r.write(d)
    print(f"  global {time.time() - t0:.0f} s, {r.num_reg_images()} images, components {len(recs)}", flush=True)
    checks(r, f"global thr {thr}")
