"""Shared paths and name helpers for the Seomyeon reshoot (run everything from ~/vps/data/seomyeon2).
Image names: photos/IMG_xxxx.jpg, v5101/0012500.jpg (video IMG_5101, t = 12.500 s)."""
from pathlib import Path

D = Path.home() / "vps/data/seomyeon2"
RAW, IMAGES, OUT = D / "raw", D / "images", D / "out"
SEGS = ["1호선-롯백", "롯백-1호선", "1호선 내부"]
SEG_EN = {"1호선-롯백": "L1-to-Lotte", "롯백-1호선": "Lotte-to-L1", "1호선 내부": "L1-inside"}


def manifest():
    """raw file name -> segment"""
    return {f: s for s, f in (l.split("\t") for l in (D / "manifest.tsv").read_text(encoding="utf-8").splitlines() if l.strip())}


def image_name(raw):  # raw photo / video name -> image dir name
    return f"photos/{raw}" if raw.endswith(".jpg") else "v" + raw[4:8]


def segment_of(name, man=None):
    man = man or manifest()
    d, f = name.split("/")
    return man[f] if d == "photos" else man[f"IMG_{d[1:]}.MOV"]


def video_time(name):  # seconds, or None for photos
    d, f = name.split("/")
    return None if d == "photos" else int(f[:7]) / 1000


def holdout():
    return [l.strip() for l in (D / "holdout.txt").read_text().splitlines() if l.strip()]


def map_images():
    return [l.strip() for l in (D / "images_map.txt").read_text().splitlines() if l.strip()]


def gravity(C, up_cam):
    """Up vector from camera centres C (n,3) and the mean image-up direction up_cam. The mean image-up is tilted
    by the phone's pitch while walking, so: planar route -> normal of the centres' best-fit plane;
    nearly straight route -> up_cam with its component along the walking axis removed. Sign follows up_cam."""
    import numpy as np
    X = C - np.median(C, 0); r = np.linalg.norm(X, axis=1); X = X[r <= np.percentile(r, 95)]
    _, S, Vt = np.linalg.svd(X - X.mean(0), full_matrices=False)
    u = Vt[2] if S[1] / S[0] >= 0.15 else up_cam - (up_cam @ Vt[0]) * Vt[0]
    u = u / np.linalg.norm(u)
    return u if u @ up_cam > 0 else -u
