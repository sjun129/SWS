"""Step 1-2: frames (~2 fps, sharpest frame of each 0.5 s window, near-duplicate stills dropped),
photo links, holdout split, image lists.  python prep.py [--still 3.0] [--seed 0]
Videos carry rotate=90 metadata; OpenCV applies it (CAP_PROP_ORIENTATION_AUTO), frames come out 1080x1920 portrait."""
import argparse, random, os
from multiprocessing import Pool
import cv2, numpy as np
from s2 import D, RAW, IMAGES, SEGS, manifest, image_name, segment_of

ap = argparse.ArgumentParser()
ap.add_argument("--still", type=float, default=3.0, help="mean abs diff (0-255, 64x114 gray) below which a frame counts as a still")
ap.add_argument("--seed", type=int, default=0)
a = ap.parse_args()


def extract(mov):
    out = IMAGES / image_name(mov); out.mkdir(parents=True, exist_ok=True)
    c = cv2.VideoCapture(str(RAW / mov)); fps = c.get(cv2.CAP_PROP_FPS)
    rows, best, win, i, last = [], None, 0, 0, None  # best = (sharpness, frame, t)

    def flush():
        nonlocal last
        if best is None: return
        s, fr, t = best
        small = cv2.resize(cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY), (64, 114), interpolation=cv2.INTER_AREA).astype(np.float32)
        diff = 999.0 if last is None else float(np.abs(small - last[0]).mean())
        # a still is dropped only if the last kept frame is < 2 s old, so |dt| <= 3 s sequential pairs never break
        keep = last is None or diff >= a.still or t - last[1] >= 2.0
        if keep:
            assert fr.shape[:2] == (1920, 1080), fr.shape
            cv2.imwrite(str(out / f"{round(t * 1000):07d}.jpg"), fr, [cv2.IMWRITE_JPEG_QUALITY, 95]); last = (small, t)
        rows.append((mov, round(t, 3), round(s, 1), round(diff, 2), int(keep)))

    while True:
        ok, fr = c.read()
        if not ok: break
        t = i / fps; w = int(t * 2)
        if w != win: flush(); best, win = None, w
        g = cv2.cvtColor(cv2.resize(fr, (270, 480), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        s = cv2.Laplacian(g, cv2.CV_64F).var()
        if best is None or s > best[0]: best = (s, fr, t)
        i += 1
    flush()
    print(mov, i, "frames read,", sum(r[-1] for r in rows), "/", len(rows), "kept", flush=True)
    return rows


man = manifest()
movs = sorted(f for f in man if f.endswith(".MOV"))
with Pool(4) as p:
    rows = [r for rs in p.map(extract, movs) for r in rs]
(D / "frames.tsv").write_text("video\tt\tsharp\tdiff\tkept\n" + "".join("\t".join(map(str, r)) + "\n" for r in rows))

(IMAGES / "photos").mkdir(parents=True, exist_ok=True)
photos = sorted(f for f in man if f.endswith(".jpg"))
for f in photos:
    l = IMAGES / "photos" / f
    if not l.exists(): os.symlink(RAW / f, l)

# holdout: ~10 % of each segment's photos, one random photo per equal slice of the (time-ordered) route
rng = random.Random(a.seed); hold = []
for s in SEGS:
    ps = sorted(f for f in photos if man[f] == s)  # IMG numbers are chronological
    n = round(len(ps) / 10)
    for k in range(n):
        hold.append(image_name(rng.choice(ps[k * len(ps) // n:(k + 1) * len(ps) // n])))
(D / "holdout.txt").write_text("".join(h + "\n" for h in hold))
H = set(hold)
allimgs = sorted(str(p.relative_to(IMAGES)) for p in IMAGES.rglob("*.jpg"))
(D / "images_all.txt").write_text("".join(n + "\n" for n in allimgs))
(D / "images_map.txt").write_text("".join(n + "\n" for n in allimgs if n not in H))
for s in SEGS:
    ns = [n for n in allimgs if segment_of(n, man) == s]
    print(s, len(ns), "images,", sum(n.startswith("photos/") for n in ns), "photos,", sum(n in H for n in ns), "holdout")
print(len(allimgs), "images total,", len(H), "holdout")
