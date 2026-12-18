"""Step 1: frames at 2 fps (sharpest of each 0.5 s slot, OpenCV applies the rotation metadata), ARCore pose per frame,
holdout = 20 s every 200 s (from 100 s, ~10 %), contact sheets (1 thumb / 10 s) for the route summary.
Writes images/f/*.jpg, frames.tsv (name, index, t, tracking, qw qx qy qz tx ty tz = COLMAP cam_from_world), images_*.txt"""
import cv2, numpy as np
from scipy.spatial.transform import Rotation
from s3 import D, SESSION, IMAGES, VIZ, track, arcore_cam_from_world, progress

FPS_OUT = 2.0
d, F = track(); T = F[:, 0]
(IMAGES / "f").mkdir(parents=True, exist_ok=True); VIZ.mkdir(exist_ok=True)
cap = cv2.VideoCapture(str(SESSION / "video.mp4"))
n_vid = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); print("video frames", n_vid, "track frames", len(F), flush=True)
slot_best, chosen = {}, {}  # open slot -> (sharpness, index, frame); written slot -> index
thumbs = {}
i = 0
while True:
    ok, fr = cap.read()
    if not ok: break
    if i == 0: print("frame shape", fr.shape, flush=True)
    t = T[min(i, len(T) - 1)]; s = int(t * FPS_OUT)
    g = cv2.cvtColor(cv2.resize(fr, (270, 480), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    sh = cv2.Laplacian(g, cv2.CV_64F).var()
    if F[min(i, len(F) - 1), 8] == 1 and (s not in slot_best or sh > slot_best[s][0]): slot_best[s] = (sh, i, fr)
    if int(t / 10) not in thumbs: thumbs[int(t / 10)] = cv2.resize(fr, (135, 240), interpolation=cv2.INTER_AREA)
    for k in [k for k in slot_best if k < s]:
        _, j, im = slot_best.pop(k); cv2.imwrite(str(IMAGES / f"f/{round(T[j] * 1000):07d}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 95]); chosen[k] = j
    i += 1
    if i % 5000 == 0: print(i, flush=True)
for k, (_, j, im) in slot_best.items():
    cv2.imwrite(str(IMAGES / f"f/{round(T[j] * 1000):07d}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 95]); chosen[k] = j
rows, names, hold = [], [], []
for k in sorted(chosen):
    j = chosen[k]; t = T[j]; n = f"f/{round(t * 1000):07d}.jpg"; R, tv = arcore_cam_from_world(F[j])
    qx, qy, qz, qw = Rotation.from_matrix(R).as_quat()
    rows.append(f"{n}\t{j}\t{t:.3f}\t{int(F[j, 8])}\t" + " ".join(f"{v:.7f}" for v in (qw, qx, qy, qz, *tv)))
    names.append(n); (hold if t >= 100 and (t - 100) % 200 < 20 else []).append(n)
(D / "frames.tsv").write_text("\n".join(rows) + "\n")
(D / "images_all.txt").write_text("\n".join(names) + "\n"); (D / "holdout.txt").write_text("\n".join(hold) + "\n")
(D / "images_map.txt").write_text("\n".join(n for n in names if n not in set(hold)) + "\n")
ks = sorted(thumbs)
for p in range(0, len(ks), 60):  # 60 thumbs = 10 min per sheet, 12 x 5, time label on each
    sheet = np.zeros((5 * 260, 12 * 135, 3), np.uint8)
    for q, k in enumerate(ks[p:p + 60]):
        r, c = divmod(q, 12); sheet[r * 260:r * 260 + 240, c * 135:(c + 1) * 135] = thumbs[k]
        cv2.putText(sheet, f"{k * 10}s", (c * 135 + 3, r * 260 + 256), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
    cv2.imwrite(str(VIZ / f"sheet_{p // 60}.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 85])
msg = f"prep: {len(names)} frames at {FPS_OUT} fps, holdout {len(hold)} ({len(hold) / len(names):.1%}, 20 s every 200 s from 100 s), map {len(names) - len(hold)}"
print(msg); progress(msg)
