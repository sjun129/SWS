"""Mock VPS localization server (API 7.1 of the requirements spec).

Stands in for the real COLMAP + hloc server. It holds a fixed rigid transform MAP_FROM_AR and
answers every request with the camera pose the real server would compute:

    pose = MAP_FROM_AR * arPose * GL_TO_CV

i.e. map_from_cam with OpenCV camera axes (x right, y down, z forward), the convention the app's
src/core/geo/align.ts `vpsPoseToMapFromArCamera` expects. The app then recovers AR_FROM_MAP =
inverse(MAP_FROM_AR) exactly. Images are read and discarded, never stored (NFR-SEC-01).

Pose = {"position": [x, y, z], "rotation": [qx, qy, qz, qw]} of frame B in frame A (A_from_B).

Env vars:
  VPS_MAP_IDS      comma-separated known map ids          (default "seomyeon-v1")
  MAP_FROM_AR      JSON Pose                               (default: see DEFAULT_MAP_FROM_AR)
  VPS_FAIL_RATE    0..1, share of requests answered no_match (default 0)
  VPS_LATENCY_MS   simulated processing time               (default 300)
  VPS_CONFIDENCE   confidence on success                   (default 0.85)
  VPS_INLIERS      inliers on success                      (default 400)
"""

import asyncio
import json
import math
import os
import random
import time

from fastapi import FastAPI, File, Form, HTTPException, UploadFile

Vec = list[float]
Pose = dict


def qmul(a: Vec, b: Vec) -> Vec:
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ]


def qnorm(q: Vec) -> Vec:
    n = math.sqrt(sum(v * v for v in q))
    return [v / n for v in q]


def qrot(q: Vec, v: Vec) -> Vec:
    x, y, z, _ = qmul(qmul(q, [v[0], v[1], v[2], 0.0]), [-q[0], -q[1], -q[2], q[3]])
    return [x, y, z]


def compose(a: Pose, b: Pose) -> Pose:
    """(A_from_B, B_from_C) -> A_from_C"""
    r = qrot(a["rotation"], b["position"])
    return {
        "position": [r[i] + a["position"][i] for i in range(3)],
        "rotation": qnorm(qmul(a["rotation"], b["rotation"])),
    }


def invert(t: Pose) -> Pose:
    qi = [-t["rotation"][0], -t["rotation"][1], -t["rotation"][2], t["rotation"][3]]
    p = qrot(qi, t["position"])
    return {"position": [-v for v in p], "rotation": qi}


def axis_angle(axis: Vec, rad: float) -> Vec:
    n = math.sqrt(sum(v * v for v in axis))
    s = math.sin(rad / 2) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(rad / 2)]


# 180 deg about x: OpenGL/AR camera axes -> OpenCV camera axes.
GL_TO_CV: Pose = {"position": [0.0, 0.0, 0.0], "rotation": [1.0, 0.0, 0.0, 0.0]}
# Non-trivial on purpose (mostly yaw plus a small tilt, and an offset), so a convention mix-up shows.
DEFAULT_MAP_FROM_AR: Pose = {"position": [12.0, -5.0, 30.0], "rotation": qnorm(axis_angle([0.1, 1.0, 0.05], 0.7))}


def parse_pose(s: str) -> Pose:
    p = json.loads(s)
    pos, rot = p["position"], p["rotation"]
    if len(pos) != 3 or len(rot) != 4:
        raise ValueError("pose needs position[3] and rotation[4]")
    return {"position": [float(v) for v in pos], "rotation": qnorm([float(v) for v in rot])}


MAP_IDS = {m.strip() for m in os.environ.get("VPS_MAP_IDS", "seomyeon-v1").split(",") if m.strip()}
MAP_FROM_AR = parse_pose(os.environ["MAP_FROM_AR"]) if os.environ.get("MAP_FROM_AR") else DEFAULT_MAP_FROM_AR
FAIL_RATE = float(os.environ.get("VPS_FAIL_RATE", "0"))
LATENCY_MS = int(os.environ.get("VPS_LATENCY_MS", "300"))
CONFIDENCE = float(os.environ.get("VPS_CONFIDENCE", "0.85"))
INLIERS = int(os.environ.get("VPS_INLIERS", "400"))


def server_pose(ar_pose: Pose, map_from_ar: Pose = MAP_FROM_AR) -> Pose:
    """map_from_cam (OpenCV camera axes) for an AR camera pose AR_from_cam (OpenGL camera axes)."""
    return compose(compose(map_from_ar, ar_pose), GL_TO_CV)


app = FastAPI(title="vps-mock")


@app.get("/health")
def health():
    return {"ok": True, "mapIds": sorted(MAP_IDS)}


@app.post("/v1/localize")
async def localize(
    image: UploadFile = File(...),
    intrinsics: str = Form(...),
    arPose: str = Form(...),
    mapId: str = Form(...),
):
    started = time.perf_counter()
    await image.read()  # consume and drop: nothing is kept (NFR-SEC-01)
    await image.close()
    try:
        k = json.loads(intrinsics)
        if not all(isinstance(k.get(f), (int, float)) for f in ("fx", "fy", "cx", "cy", "width", "height")):
            raise ValueError("intrinsics needs fx, fy, cx, cy, width, height")
        ar_pose = parse_pose(arPose)
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise HTTPException(status_code=422, detail=str(e))

    if mapId not in MAP_IDS:
        return {"success": False, "reason": "unknown_map"}
    await asyncio.sleep(LATENCY_MS / 1000)
    elapsed = round((time.perf_counter() - started) * 1000)
    if random.random() < FAIL_RATE:
        return {"success": False, "reason": "no_match", "elapsedMs": elapsed}
    return {
        "success": True,
        "pose": server_pose(ar_pose),
        "confidence": CONFIDENCE,
        "inliers": INLIERS,
        "elapsedMs": elapsed,
    }
