"""360 video -> pinhole views for SfM: python equirect_to_views.py <videos_dir> <out_dir> [--every 1.0] [--views 8] [--size 384]

Each equirectangular frame (every --every seconds) is cut into --views horizontal views, 90 deg FOV,
yaw = k * 360/views, pitch 0, as square grayscale-ready JPEGs with exact pinhole intrinsics
(f = size/2, principal point at the centre). Writes:
  <out>/images/<video>/<frame>_y<yaw>.jpg
  <out>/cameras.json   {"model": "PINHOLE", "params": [f, f, c, c], "width": size, "height": size}
  <out>/pairs-seq.txt  adjacent yaws of the same frame + same yaw of the next 1-2 frames (rig-like
                       pairs SfM would otherwise miss; merge with retrieval pairs).
Source resolution bounds detail: a 90 deg view of a W-wide equirect has about W/4 px of real detail,
so --size above that only upsamples.
"""
import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np


def view_maps(W: int, H: int, size: int, yaw_deg: float):
    f = size / 2  # 90 deg FOV
    u, v = np.meshgrid(np.arange(size) + 0.5, np.arange(size) + 0.5)
    x, y, z = (u - size / 2) / f, (v - size / 2) / f, np.ones_like(u)  # OpenCV camera: x right, y down, z fwd
    a = math.radians(yaw_deg)
    dx, dz = x * math.cos(a) + z * math.sin(a), -x * math.sin(a) + z * math.cos(a)
    n = np.sqrt(dx**2 + y**2 + dz**2)
    lon, lat = np.arctan2(dx, dz), np.arcsin(-y / n)
    mx = ((lon / (2 * math.pi) + 0.5) * W).astype(np.float32)
    my = ((0.5 - lat / math.pi) * H).astype(np.float32)
    return mx, my


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("videos", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--every", type=float, default=1.0)
    ap.add_argument("--views", type=int, default=8)
    ap.add_argument("--size", type=int, default=384)
    a = ap.parse_args()
    yaws = [i * 360 / a.views for i in range(a.views)]
    pairs, total, maps = [], 0, {}
    for vid in sorted(a.videos.glob("*.mp4")):
        cap = cv2.VideoCapture(str(vid))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        step = max(1, round(fps * a.every))
        odir = a.out / "images" / vid.stem
        odir.mkdir(parents=True, exist_ok=True)
        idx, k, names = 0, 0, []
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if idx % step == 0:
                H, W = frame.shape[:2]
                if (W, H) not in maps:
                    maps[(W, H)] = [view_maps(W, H, a.size, y) for y in yaws]
                row = []
                for y, (mx, my) in zip(yaws, maps[(W, H)]):
                    name = f"{vid.stem}/{k:05d}_y{int(y):03d}.jpg"
                    img = cv2.remap(frame, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
                    cv2.imwrite(str(a.out / "images" / name), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
                    row.append(name)
                names.append(row)
                k += 1
            idx += 1
        for i, row in enumerate(names):
            for j in range(a.views):
                pairs.append((row[j], row[(j + 1) % a.views]))  # neighbouring yaws, 45 deg overlap
                for d in (1, 2):
                    if i + d < len(names):
                        pairs.append((row[j], names[i + d][j]))  # same direction, next frames
        total += len(names) * a.views
        print(f"{vid.name}: {len(names)} frames -> {len(names) * a.views} views")
    f = a.size / 2
    (a.out / "cameras.json").write_text(json.dumps({"model": "PINHOLE", "params": [f, f, a.size / 2, a.size / 2], "width": a.size, "height": a.size}))
    (a.out / "pairs-seq.txt").write_text("".join(f"{p} {q}\n" for p, q in pairs))
    print(f"total {total} views, {len(pairs)} sequential pairs -> {a.out}")


if __name__ == "__main__":
    main()
