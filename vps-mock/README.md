# vps-mock

Stand-in for the real VPS server (COLMAP + hloc), implementing API §7.1 of `요구사항명세서.md`.
It does no image matching: it holds a fixed transform `MAP_FROM_AR` and answers each request with
`pose = MAP_FROM_AR ∘ arPose ∘ GL_TO_CV` (map_from_cam, OpenCV camera axes), which is what the real
server is expected to return. The app then recovers `AR_from_map = MAP_FROM_AR⁻¹` exactly, so the
route lands at a fixed but non-trivial offset from where the AR session started.
Images are read and discarded (NFR-SEC-01).

## Run

```powershell
cd vps-mock
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt   # runtime: requirements.txt
.venv\Scripts\python -m pytest -q
.venv\Scripts\python -m uvicorn server:app --host 0.0.0.0 --port 8000
```

`--host 0.0.0.0` makes it reachable from a phone on the same Wi-Fi. Allow Python through the
Windows firewall for private networks if the phone can't connect. Find the PC's LAN IP with `ipconfig`.

## Point the app at it

```powershell
cd app
$env:EXPO_PUBLIC_VPS_URL = "http://192.168.0.10:8000"   # your PC's LAN IP
npx expo start --dev-client
```

Or put `EXPO_PUBLIC_VPS_URL=http://192.168.0.10:8000` in `app/.env.local`. Without it the app uses
the offline `MockLocalizer`. Plain `http://` is fine for this LAN test; the real server must be
HTTPS (NFR-SEC-04), and Android blocks cleartext HTTP in release builds.

## Settings (env vars)

| Var | Default | Meaning |
|---|---|---|
| `VPS_MAP_IDS` | `seomyeon-v1` | comma-separated known map ids, others get `unknown_map` |
| `MAP_FROM_AR` | yaw ≈ 40° + small tilt, offset `[12, -5, 30]` | JSON pose `{"position":[x,y,z],"rotation":[qx,qy,qz,qw]}` |
| `VPS_FAIL_RATE` | `0` | share of requests answered `no_match` (try `0.5` to see retries and the photo fallback) |
| `VPS_LATENCY_MS` | `300` | simulated processing time |
| `VPS_CONFIDENCE` | `0.85` | confidence on success (below the app's 0.6 threshold = discarded) |
| `VPS_INLIERS` | `400` | inliers on success |

## Try it by hand

```bash
curl http://localhost:8000/health
curl -F image=@frame.jpg \
  --form-string 'intrinsics={"fx":800,"fy":800,"cx":512,"cy":384,"width":1024,"height":768}' \
  --form-string 'arPose={"position":[0,0,0],"rotation":[0,0,0,1]}' \
  --form-string mapId=seomyeon-v1 \
  http://localhost:8000/v1/localize
```

`app/src/ar/__tests__/crosscheck.test.ts` hard-codes one server answer computed with the default
`MAP_FROM_AR`; if you change the default or the pose math, update both tests.
