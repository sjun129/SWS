"""Step 5b: GLOMAP "registers" images that see almost no 3D points and parks them kilometres away.
Deregister (a) images with < --min-points 3D points, (b) video frames far from the median of their own
video's registered neighbours within +-3 s, (c) photos far from every other camera.
Raw model is kept in out/sfm-<v>/raw/, the cleaned one replaces out/sfm-<v>/.  python clean.py map seg0 ..."""
import argparse, shutil, numpy as np, pycolmap
from s2 import OUT, video_time

ap = argparse.ArgumentParser(); ap.add_argument("variants", nargs="+"); ap.add_argument("--min-points", type=int, default=30)
ap.add_argument("--far", type=float, default=10.0, help="outlier distance in median 0.5 s steps")
a = ap.parse_args()
for v in a.variants:
    d = OUT / f"sfm-{v}"; raw = d / "raw"
    if not raw.exists():
        raw.mkdir(); [shutil.copy(f, raw) for f in d.glob("*.bin")]
    R = pycolmap.Reconstruction(raw); n0 = R.num_reg_images()
    low = [i for i in R.reg_image_ids() if R.images[i].num_points3D < a.min_points]
    for i in low: R.deregister_frame(R.images[i].frame_id)  # one trivial frame per image
    C = {}
    for i in R.reg_image_ids():
        im = R.images[i]; c = im.cam_from_world(); Rm = np.asarray(c.rotation.matrix()); C[i] = -Rm.T @ np.asarray(c.translation)
    vid = {}
    for i in C:
        n = R.images[i].name
        if video_time(n) is not None: vid.setdefault(n.split("/")[0], []).append((video_time(n), i))
    steps = []
    for tr in vid.values():
        tr.sort(); steps += [np.linalg.norm(C[j] - C[i]) for (t0, i), (t1, j) in zip(tr, tr[1:]) if t1 - t0 < 0.8]
    u0 = float(np.median(steps)); far = []
    for tr in vid.values():
        T = np.array([t for t, _ in tr]); I = [i for _, i in tr]
        for k, (t, i) in enumerate(tr):
            nb = [C[I[j]] for j in np.where((np.abs(T - t) <= 3) & (np.arange(len(T)) != k))[0]]
            if len(nb) >= 2 and np.linalg.norm(C[i] - np.median(nb, 0)) > a.far * u0: far.append(i)
    allC = np.array(list(C.values())); ids = list(C)
    for i in C:
        if R.images[i].name.startswith("photos/"):
            dd = np.linalg.norm(allC - C[i], axis=1); dd[ids.index(i)] = np.inf
            if dd.min() > a.far * u0: far.append(i)
    for i in set(far): R.deregister_frame(R.images[i].frame_id)
    R.tear_down()  # drop unregistered images: server.py / package.py iterate every image in the model
    R.write(d)
    print(f"[{v}] {n0} -> {R.num_reg_images()} images (removed {len(low)} with < {a.min_points} points, {len(set(far))} position outliers; step {u0:.3f} u)", flush=True)
