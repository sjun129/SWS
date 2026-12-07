"""End-to-end convention check against a running server: python smoke_test.py <mapId> <images_dir> [url]

Sends map images the way the phone does (grayscale, rotated to the sensor's landscape orientation, with
matching intrinsics and an AR pose that carries gravity) and checks the returned map-frame pose against
the known one. Images are part of the map, so errors should be ~0: this validates rotation handling,
axis conventions, scale and the `prior` filter end to end, not accuracy (see s06_reanalyze for that).
"""
import json
import sys
import time
from pathlib import Path

import cv2
import httpx
import numpy as np
import pycolmap

from geometry import GL_TO_CV, MapFrame, matrix_to_quat, quat_to_matrix, rot_k, rotate_intrinsics

map_id, images = sys.argv[1], Path(sys.argv[2])
url = sys.argv[3] if len(sys.argv) > 3 else "http://127.0.0.1:8000"
meta = json.loads((Path.home() / "vps/maps" / map_id / "meta.json").read_text())
frame = MapFrame.from_json(meta["frame"])
rec = pycolmap.Reconstruction(meta["sfm"])
imgs = sorted(rec.images.values(), key=lambda i: i.name)
picks = [i for i in imgs if i.name.startswith("photos/")][::2][:10] + [i for i in imgs if i.name.startswith("frames/")][::30] or imgs[::400]
SENSOR_K = 3  # portrait phone, landscape sensor: the sensor image is the upright image rotated 90 deg clockwise

rows = []
for n, img in enumerate(picks):
    cfw = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
    R_cw, t_cw = np.asarray(cfw.rotation.matrix()), np.asarray(cfw.translation)
    c = -R_cw.T @ t_cw
    cam = rec.cameras[img.camera_id]
    f, cx, cy = cam.params[0], cam.params[1], cam.params[2]  # SIMPLE_RADIAL / SIMPLE_PINHOLE layout
    gray = cv2.imread(str(images / img.name), cv2.IMREAD_GRAYSCALE)
    s = min(1.0, 1024 / max(gray.shape))
    gray = cv2.resize(gray, (round(gray.shape[1] * s), round(gray.shape[0] * s)), interpolation=cv2.INTER_AREA)
    sensor = np.ascontiguousarray(np.rot90(gray, SENSOR_K))
    fx, fy, scx, scy, w, h = rotate_intrinsics(f * s, f * s, cx * s, cy * s, gray.shape[1], gray.shape[0], SENSOR_K)
    R_sensor_w = rot_k(SENSOR_K) @ R_cw  # sensor camera (OpenCV axes) from SfM world
    R_map_sensor_cv = frame.R @ R_sensor_w.T
    ar_pose = {"position": [float(v) for v in frame.point(c)], "rotation": matrix_to_quat(R_map_sensor_cv @ GL_TO_CV)}
    prior = {"position": [float(v) for v in frame.point(c) + np.array([3.0, 0, -2.0])], "radiusM": 15} if n % 2 else None
    ok, jpg = cv2.imencode(".jpg", sensor, [cv2.IMWRITE_JPEG_QUALITY, 90])
    form = {"intrinsics": json.dumps({"fx": fx, "fy": fy, "cx": scx, "cy": scy, "width": w, "height": h}),
            "arPose": json.dumps(ar_pose), "mapId": map_id}
    if prior:
        form["prior"] = json.dumps(prior)
    t0 = time.perf_counter()
    r = httpx.post(f"{url}/v1/localize", data=form, files={"image": ("frame.jpg", jpg.tobytes(), "image/jpeg")}, timeout=30).json()
    rt = (time.perf_counter() - t0) * 1000
    if not r.get("success"):
        rows.append((img.name, False, r.get("reason"), None, None, rt, r)); continue
    perr = np.linalg.norm(np.asarray(r["pose"]["position"]) - frame.point(c))
    dR = quat_to_matrix(r["pose"]["rotation"]).T @ R_map_sensor_cv
    aerr = np.degrees(np.arccos(np.clip((np.trace(dR) - 1) / 2, -1, 1)))
    rows.append((img.name, True, r["inliers"], perr, aerr, rt, r))

for name, ok, inl, perr, aerr, rt, r in rows:
    extra = f"prior={'on' if r.get('priorUsed') else 'off'} k={r.get('uprightK')} server={r.get('elapsedMs')}ms"
    print(f"{name:28s} {'OK ' if ok else 'FAIL'} inl={inl!s:>5} pos_err={'-' if perr is None else f'{perr:.3f}m':>8} "
          f"rot_err={'-' if aerr is None else f'{aerr:.2f}deg':>9} roundtrip={rt:.0f}ms {extra}")
good = [x for x in rows if x[1]]
print(f"SUMMARY {len(good)}/{len(rows)} ok; max pos err {max(x[3] for x in good):.3f} m; max rot err {max(x[4] for x in good):.2f} deg; "
      f"median roundtrip {np.median([x[5] for x in rows]):.0f} ms")
