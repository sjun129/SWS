"""Real VPS localization server (API 7.1 + optional `prior`), hloc SuperPoint + LightGlue + NetVLAD.

Run:  cd ~/vps/server && ../.venv/bin/uvicorn server:app --host 0.0.0.0 --port 8000
Maps: every ~/vps/maps/<mapId>/meta.json (see build_map.py) is loaded at startup. A map whose meta has
"group": G is also reachable as mapId G: area sub-maps of one station (e.g. two look-alike platforms kept
in separate models) whose frames all place them in one shared station frame. A group request tries the
sub-maps near the prior (all of them without one) and answers with the best result.

POST /v1/localize (multipart): image (JPEG, any orientation), intrinsics (JSON fx fy cx cy width height of
that image), arPose (JSON AR_from_cam, OpenGL axes), mapId, optional prior (JSON {"position":[x,y,z],
"radiusM": r} in the map frame): restricts retrieval to map images within r metres, which stops the
repeated-structure mix-ups seen in the S06 test. Falls back to the whole map if fewer than 3 images match.
Response: {success, pose (map_from_cam, OpenCV axes, metres, y-up), confidence, inliers, elapsedMs,
priorUsed, candidates} or {success: false, reason}. Images are decoded in memory and never stored.
"""
import asyncio
import json
import os
import time
from pathlib import Path

import cv2
import h5py
import numpy as np
import pycolmap
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from hloc import extract_features, extractors, match_features, matchers
from hloc.utils.base_model import dynamic_load

from geometry import MapFrame, map_pose_from_cam_from_world, rotate_intrinsics, upright_k

MAPS_DIR = Path(os.environ.get("VPS_MAPS_DIR", Path.home() / "vps/maps"))
TOP_K = int(os.environ.get("VPS_TOP_K", "10"))
RETRY_TOP_K = int(os.environ.get("VPS_RETRY_TOP_K", str(TOP_K)))
MAX_SIDE = 1024
DEV = "cuda" if torch.cuda.is_available() else "cpu"


def _model(module, conf):
    return dynamic_load(module, conf["model"]["name"])(conf["model"]).eval().to(DEV)


SUPERPOINT = _model(extractors, extract_features.confs["superpoint_aachen"])
NETVLAD = _model(extractors, extract_features.confs["netvlad"])
LIGHTGLUE = _model(matchers, match_features.confs["superpoint+lightglue"])


class Map:
    def __init__(self, meta_path: Path):
        meta = json.loads(meta_path.read_text())
        self.id, self.min_inliers = meta["mapId"], int(meta.get("minInliers", 30))
        self.group = meta.get("group")
        self.frame = MapFrame.from_json(meta["frame"])
        self.rec = pycolmap.Reconstruction(meta["sfm"])
        g = np.load(meta_path.parent / "global.npz")
        self.names = [str(n) for n in g["names"]]
        self.gdesc = torch.from_numpy(g["desc"]).to(DEV)
        by_name = {i.name: i for i in self.rec.images.values()}
        self.db = []  # per map image: keypoints, descriptors, image size, point3D id per keypoint, map-frame centre
        with h5py.File(meta["feats"], "r") as fd:
            for n in self.names:
                img, grp = by_name[n], fd[n]
                r = img.cam_from_world() if callable(img.cam_from_world) else img.cam_from_world
                Rm = np.asarray(r.rotation.matrix())
                p3d = np.array([p.point3D_id if p.has_point3D() else -1 for p in img.points2D], dtype=np.int64)
                self.db.append({
                    "kp": torch.from_numpy(grp["keypoints"].__array__()).float().to(DEV),
                    "desc": torch.from_numpy(grp["descriptors"].__array__()).float().to(DEV),
                    "size": tuple(int(v) for v in grp["image_size"].__array__()),
                    "p3d": p3d,
                    "center": self.frame.point(-Rm.T @ np.asarray(r.translation)),
                })


MAPS = {m.id: m for m in (Map(p) for p in sorted(MAPS_DIR.glob("*/meta.json")))}
GROUPS: dict[str, list[Map]] = {}
for _m in MAPS.values():
    if _m.group:
        GROUPS.setdefault(_m.group, []).append(_m)
LOCK = asyncio.Lock()  # ponytail: one request at a time on the single GPU; a queue/batching if load grows
app = FastAPI(title="vps")


@app.get("/health")
def health():
    return {"ok": True, "mapIds": sorted(set(MAPS) | set(GROUPS)), "device": DEV}


def _parse(s: str, what: str) -> dict:
    try:
        return json.loads(s)
    except ValueError:
        raise HTTPException(422, f"{what} is not valid JSON")


@torch.inference_mode()
def _localize(m: Map, gray: np.ndarray, K: dict, ar_rot, prior, top_k=TOP_K):
    k = upright_k(ar_rot)
    gray = np.ascontiguousarray(np.rot90(gray, k))
    fx, fy, cx, cy, w, h = rotate_intrinsics(K["fx"], K["fy"], K["cx"], K["cy"], K["width"], K["height"], k)
    s = min(1.0, MAX_SIDE / max(gray.shape))
    small = cv2.resize(gray, (round(gray.shape[1] * s), round(gray.shape[0] * s)), interpolation=cv2.INTER_AREA) if s < 1 else gray
    x = torch.from_numpy(small.astype(np.float32) / 255.0)[None, None].to(DEV)

    pred = SUPERPOINT({"image": x})
    kp = pred["keypoints"][0]
    kp = (kp + 0.5) / s - 0.5  # back to the (rotated) full-resolution pixel grid
    desc = pred["descriptors"][0]
    gq = NETVLAD({"image": x.repeat(1, 3, 1, 1)})["global_descriptor"][0]

    cand = list(range(len(m.names)))
    prior_used = False
    if prior is not None:
        p, r = np.asarray(prior["position"], dtype=float), float(prior.get("radiusM", 15))
        near = [i for i in cand if np.linalg.norm(m.db[i]["center"] - p) <= r]
        if len(near) >= 3:
            cand, prior_used = near, True
    sims = m.gdesc[cand] @ gq
    top = [cand[i] for i in torch.topk(sims, min(top_k, len(cand))).indices.tolist()]

    q2, p3, seen = [], [], set()
    for i in top:
        d = m.db[i]
        out = LIGHTGLUE({
            "image0": torch.empty((1, 1, gray.shape[0], gray.shape[1])), "keypoints0": kp[None], "descriptors0": desc[None],
            "image1": torch.empty((1, 1, d["size"][1], d["size"][0])), "keypoints1": d["kp"][None], "descriptors1": d["desc"][None],
        })
        m0 = out["matches0"][0].cpu().numpy()
        for qi, di in enumerate(m0):
            if di < 0:
                continue
            pid = d["p3d"][di]
            if pid >= 0 and (qi, pid) not in seen:
                seen.add((qi, pid)); q2.append(qi); p3.append(pid)
    if len(q2) < 4:
        return {"success": False, "reason": "no_match", "priorUsed": prior_used, "candidates": len(top)}

    pts2d = kp.cpu().numpy()[q2].astype(np.float64) + 0.5  # COLMAP pixel convention
    pts3d = np.stack([m.rec.points3D[pid].xyz for pid in p3])
    cam = pycolmap.Camera(model="PINHOLE", width=int(w), height=int(h), params=[fx, fy, cx + 0.5, cy + 0.5])
    ret = pycolmap.estimate_and_refine_absolute_pose(pts2d, pts3d, cam, estimation_options={"ransac": {"max_error": 12}})
    inliers = int(ret["num_inliers"]) if ret else 0
    if inliers < m.min_inliers:
        return {"success": False, "reason": "low_inliers", "inliers": inliers, "priorUsed": prior_used, "candidates": len(top)}
    cfw = ret["cam_from_world"]
    pose = map_pose_from_cam_from_world(np.asarray(cfw.rotation.matrix()), np.asarray(cfw.translation), m.frame, k)
    # ponytail: confidence = inlier count saturating at 150; replace with a calibrated score after the PoC
    return {"success": True, "pose": pose, "confidence": round(min(1.0, inliers / 150), 3), "inliers": inliers,
            "priorUsed": prior_used, "candidates": len(top), "uprightK": k}


def localize_with_retry(m, gray, intrinsics, rotation, prior):
    first = _localize(m, gray, intrinsics, rotation, prior)
    if RETRY_TOP_K <= TOP_K or not first["success"] or first["confidence"] >= 0.6:
        return first
    second = _localize(m, gray, intrinsics, rotation, prior, RETRY_TOP_K)
    if second["success"] and second["confidence"] >= 0.6:
        displacement = np.subtract(second["pose"]["position"], first["pose"]["position"])
        if np.linalg.norm(displacement) <= 1.0:
            return second
    return first


@app.post("/v1/localize")
async def localize(image: UploadFile = File(...), intrinsics: str = Form(...), arPose: str = Form(...),
                   mapId: str = Form(...), prior: str | None = Form(None)):
    t0 = time.perf_counter()
    data = await image.read()
    await image.close()
    K, ar, pr = _parse(intrinsics, "intrinsics"), _parse(arPose, "arPose"), (_parse(prior, "prior") if prior else None)
    if not all(isinstance(K.get(f), (int, float)) for f in ("fx", "fy", "cx", "cy", "width", "height")):
        raise HTTPException(422, "intrinsics needs fx, fy, cx, cy, width, height")
    targets = GROUPS.get(mapId) or ([MAPS[mapId]] if mapId in MAPS else [])
    if not targets:
        return {"success": False, "reason": "unknown_map"}
    if pr is not None and len(targets) > 1:
        p, r = np.asarray(pr["position"], dtype=float), float(pr.get("radiusM", 15))
        near = [m for m in targets if any(np.linalg.norm(d["center"] - p) <= r for d in m.db)]
        targets = near or targets
    gray = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
    del data  # nothing about the image is kept (NFR-SEC-01)
    if gray is None:
        raise HTTPException(422, "image is not a decodable JPEG/PNG")
    async with LOCK:
        results = [await asyncio.to_thread(localize_with_retry, m, gray, K, ar["rotation"], pr) for m in targets]
    # ponytail: sequential tries, ~110 ms per sub-map; stop early on a strong hit if groups grow
    res = max(results, key=lambda x: (x["success"], x.get("inliers", 0)))
    if len(targets) > 1:
        res["subMap"] = targets[results.index(res)].id
    res["elapsedMs"] = round((time.perf_counter() - t0) * 1000)
    return res
