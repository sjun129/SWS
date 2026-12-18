"""SLAM input: every 5th frame (6 fps) of each video, 540x960 (MASt3R-SLAM works at 512 px anyway).
Names <ms since start>.jpg like images/v*/ so map frames can be matched by time. Intrinsics at this size: f 645, c (270, 480).
python slam_frames.py   (vps venv; only reads the videos)  -> ~/vps/data/seomyeon2/slam/frames/v5101/..."""
import cv2
from multiprocessing import Pool
from s2 import D, RAW, manifest, image_name


def run(mov):
    out = D / "slam/frames" / image_name(mov); out.mkdir(parents=True, exist_ok=True)
    c = cv2.VideoCapture(str(RAW / mov)); fps = c.get(cv2.CAP_PROP_FPS); i = n = 0
    while True:
        ok = c.grab()
        if not ok: break
        if i % 5 == 0:
            _, fr = c.retrieve(); assert fr.shape[:2] == (1920, 1080)
            cv2.imwrite(str(out / f"{round(i / fps * 1000):07d}.jpg"), cv2.resize(fr, (540, 960), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92]); n += 1
        i += 1
    print(mov, n, "frames", flush=True)


with Pool(4) as p: p.map(run, sorted(f for f in manifest() if f.endswith(".MOV")))
