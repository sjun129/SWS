"""Copy of ~/vps/server/build_map.py whose only changes are --out-root (default ~/vps/candidates, never the live ~/vps/maps)
and --frame-from (reuse a map frame) and --up (known gravity in SfM coordinates, e.g. 0,1,0 for an ARCore-prior map; default = mean camera up as before).
python package.py <map_id> <sfm_dir> <feats.h5> <images_dir> --scale M [--camera-height U]

Writes <out-root>/<map_id>/:
  meta.json   paths, map frame (metric, y-up), thresholds
  global.npz  NetVLAD descriptors of the map images computed from GRAYSCALE versions, because the app
              sends luma-only frames (ViroReact captureVPSQueryFrame); keeps retrieval in one domain.

Map frame: x = corridor/principal axis, y = up (from the cameras' average up vector), z = x cross y,
origin on the floor below the start of the camera trajectory. Scale is metres per SfM unit; for the S06
corridor it was estimated from camera height / ceiling / width (about 3.2, +-10 %), see the report.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
import pycolmap
import torch
from hloc import extract_features, extractors
from hloc.utils.base_model import dynamic_load

import sys
sys.path.insert(0, str(Path.home() / "vps/server"))
from geometry import MapFrame  # noqa: E402


def cam_center_and_rot(img):
    r = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
    Rm = np.asarray(r.rotation.matrix())
    return -Rm.T @ np.asarray(r.translation), Rm


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("map_id"); ap.add_argument("sfm_dir", type=Path); ap.add_argument("feats", type=Path)
    ap.add_argument("images", type=Path)
    ap.add_argument("--scale", type=float, required=True, help="metres per SfM unit")
    ap.add_argument("--camera-height", type=float, default=None, help="camera height above floor in SfM units")
    ap.add_argument("--min-inliers", type=int, default=30)
    ap.add_argument("--out-root", type=Path, default=Path.home() / "vps/candidates")
    ap.add_argument("--up", default=None, help="gravity up in SfM coordinates, x,y,z")
    ap.add_argument("--frame-from", type=Path, default=None, help="reuse the map frame of another meta.json (same SfM coordinates), so route data stays valid")
    a = ap.parse_args()

    R = pycolmap.Reconstruction(a.sfm_dir)
    imgs = list(R.images.values())
    C = np.stack([cam_center_and_rot(i)[0] for i in imgs])
    mu = C.mean(0)
    axis = np.linalg.svd(C - mu, full_matrices=False)[2][0]
    up = np.array([float(v) for v in a.up.split(",")]) if a.up else np.mean([-cam_center_and_rot(i)[1][1] for i in imgs], 0)  # OpenCV camera -y is up
    if a.up:  # known gravity stays exact: level the principal axis instead of tilting up (a sloped walk tilted it ~1 deg)
        up /= np.linalg.norm(up); axis -= (axis @ up) * up; axis /= np.linalg.norm(axis)
    else:
        up -= (up @ axis) * axis; up /= np.linalg.norm(up)
    z = np.cross(axis, up)
    along = (C - mu) @ axis
    cam_h = a.camera_height if a.camera_height is not None else 0.0
    origin = mu + axis * along.min() - up * cam_h
    frame = MapFrame(a.scale, np.stack([axis, up, z]), origin)
    if a.frame_from:
        frame = MapFrame.from_json(json.loads(a.frame_from.read_text())["frame"])

    device = "cuda" if torch.cuda.is_available() else "cpu"
    conf = extract_features.confs["netvlad"]
    net = dynamic_load(extractors, conf["model"]["name"])(conf["model"]).eval().to(device)
    names, descs = [], []
    with torch.inference_mode():
        for img in imgs:
            g = cv2.imread(str(a.images / img.name), cv2.IMREAD_GRAYSCALE).astype(np.float32)
            s = 1024 / max(g.shape)
            if s < 1:
                g = cv2.resize(g, (round(g.shape[1] * s), round(g.shape[0] * s)), interpolation=cv2.INTER_AREA)
            x = torch.from_numpy(np.repeat(g[None], 3, 0) / 255.0)[None].float().to(device)
            descs.append(net({"image": x})["global_descriptor"][0].cpu().numpy())
            names.append(img.name)
    out = a.out_root / a.map_id
    out.mkdir(parents=True, exist_ok=True)
    np.savez(out / "global.npz", names=np.array(names), desc=np.stack(descs).astype(np.float32))
    ext = frame.point(C[np.argmax(along)])
    meta = {
        "mapId": a.map_id, "sfm": str(a.sfm_dir.resolve()), "feats": str(a.feats.resolve()),
        "frame": frame.to_json(), "minInliers": a.min_inliers, "images": len(names),
        "note": f"scale {a.scale} m/unit (estimate); trajectory end at map x={ext[0]:.1f} m",
    }
    (out / "meta.json").write_text(json.dumps(meta, indent=2))
    print(json.dumps({k: meta[k] for k in ("mapId", "images", "note")}))
    print("camera height above origin (m):", float(np.median([frame.point(c)[1] for c in C])))


if __name__ == "__main__":
    main()
