import json
import os

os.environ["VPS_LATENCY_MS"] = "0"
os.environ["VPS_FAIL_RATE"] = "0"
os.environ.pop("MAP_FROM_AR", None)

from fastapi.testclient import TestClient  # noqa: E402

import server  # noqa: E402

client = TestClient(server.app)
INTRINSICS = {"fx": 800, "fy": 800, "cx": 512, "cy": 384, "width": 1024, "height": 768}
# Same AR pose as app/src/ar/__tests__/crosscheck.test.ts
AR_POSE = {"position": [1.5, 1.4, -2.0], "rotation": server.axis_angle([0.2, 1.0, -0.1], 1.3)}
GL_TO_CV = {"position": [0.0, 0.0, 0.0], "rotation": [1.0, 0.0, 0.0, 0.0]}


def post(map_id="seomyeon-v1", ar_pose=AR_POSE):
    return client.post(
        "/v1/localize",
        files={"image": ("frame.jpg", b"\xff\xd8not-really-a-jpeg", "image/jpeg")},
        data={"intrinsics": json.dumps(INTRINSICS), "arPose": json.dumps(ar_pose), "mapId": map_id},
    )


def close(a, b, tol=1e-9):
    assert all(abs(x - y) < tol for x, y in zip(a, b, strict=True)), (a, b)


def same_rot(a, b):
    sign = 1 if a[3] * b[3] >= 0 else -1  # q and -q are the same rotation
    close([v * sign for v in a], b)


def test_response_shape_and_errors():
    assert client.get("/health").json()["ok"] is True
    body = post().json()
    assert body["success"] is True
    assert len(body["pose"]["position"]) == 3 and len(body["pose"]["rotation"]) == 4
    assert {"confidence", "inliers", "elapsedMs"} <= body.keys()
    assert post(map_id="nope").json() == {"success": False, "reason": "unknown_map"}
    assert post(ar_pose={"position": [0, 0]}).status_code == 422


def test_pose_math_recovers_inverse_map_from_ar():
    vps_pose = post().json()["pose"]
    # The app's math (align.ts): map_from_arCam = vps * CV_TO_GL; AR_from_map = arPose * inv(map_from_arCam)
    map_from_ar_cam = server.compose(vps_pose, GL_TO_CV)
    ar_from_map = server.compose(AR_POSE, server.invert(map_from_ar_cam))
    expected = server.invert(server.MAP_FROM_AR)
    close(ar_from_map["position"], expected["position"])
    same_rot(ar_from_map["rotation"], expected["rotation"])
