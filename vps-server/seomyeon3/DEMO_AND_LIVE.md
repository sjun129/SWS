# 서면역 seomyeon3 시연 경로와 라이브 등록 준비

## 1. 시연 경로 데이터의 좌표계

| 항목 | 내용 |
|---|---|
| 파일 | `app/src/data/seomyeon3-demo-a.json` (경로 A), `seomyeon3-demo-b.json` (경로 B, 전체 지도 후보가 생기면 추가) |
| 생성 스크립트 | `vps-server/seomyeon3/demo_route.py A|B` (서버 `~/vps/data/seomyeon3/scripts/`) |
| 좌표계 | 후보 지도 패키지 `meta.json`의 `frame`이 정의하는 **VPS 지도 프레임**. 서버가 응답하는 `map_from_cam` 위치와 같은 프레임이다. |
| 변환 | `p_map = scale · R · (p_sfm − origin)` (서버 `geometry.MapFrame.point`). `p_sfm`은 BA로 보정한 카메라 중심(ARCore 기반 SfM 좌표)이다. |
| 단위 | 미터. `scale = 1.0`이다(ARCore 미터 스케일을 그대로 쓴다). |
| 축 | `+y` = 위(중력, ARCore +Y와 정확히 같다. `package.py --up 0,1,0`), `x` = 지도 카메라들의 수평 주축, `z = x × y`. 오른손 좌표계이다. |
| 높이 | 노드 `pos`와 `via`는 **바닥 점**이다(카메라 중심에서 1.29 m 아래, metrics의 바닥 피크). `content.ts`의 가정(node.pos는 바닥, 지도 +y는 위)과 맞는다. |
| 앱 쪽 변환 | **추가 변환은 없다.** 앱은 `align.ts computeArFromMap`(VPS 응답 + AR 포즈)으로 `arFromMap`을 만들고, `mapToAr`로 노드와 via를 그대로 AR 공간에 옮긴다. 앱에는 `map_from_sfm`을 적용하는 코드가 없고, 그 변환은 서버(MapFrame) 안에서 끝난다. |
| via | ±2 s로 평활한 궤적에서 약 2 m 간격으로 뽑은 점이며, 걷는 순서를 따른다(`route.ts routePoints`가 노드 사이에 끼워 넣는다). |
| 주의 | 지도를 다시 패키징하면(`origin`과 `R`이 바뀌면) 경로 파일도 `demo_route.py`로 다시 만들어야 한다. 경로와 지도는 한 쌍이다. |

### 경로 A (B1 시연용, 지도 `seomyeon3-b1`)
1호선 대합실(1345 s) → 두 대합실이 만나는 곳(1398 s, 계단 내려감) → 2호선 대합실 서쪽(1460 s) → 7·9번 출구 사이(1511 s) → 벽돌 바닥 통로(1545 s) → 롯데백화점 입구(1574 s).
노드 6개, via 78개, 길이 207.6 m이다. 모든 구간을 촬영 때 한 방향으로만 지났다.
앱: 설정 → "서면역 AR 데모 A (B1 → 롯데백화점)" → `/permission?station=seomyeon3a&from=a_l1_concourse&to=a_lotte`.

### 경로 B (전체 시연용, `vpsMapId` = `seomyeon3-full`, 앱 연결은 하지 않았다)
`app/src/data/seomyeon3-demo-b.json`. 촬영 동선을 따르되, 왕복한 구간은 롯데 쪽으로 가는 회차만 쓴다.

| 노드 | 촬영 시각 | 층 | 메모 |
|---|---|---|---|
| b_l2_platform 2호선 승강장 (중앙, 열차 하차 위치) | 334 s | B3 | 서쪽(롯데 쪽) 회차 334~422 s |
| b_b3_stairs 2호선 승강장 계단 (B3→B2) | 512 s | B3 | 촬영 영상에서는 **계단**으로 올라갔다(에스컬레이터가 아니다) |
| b_l2_hall 2호선 환승홀 | 535 s | B2 | 동쪽 회차 535~608 s |
| b_l1_stairs 1호선 승강장 가는 계단 | 810 s | B2 | |
| b_l1_platform 1호선 승강장 | 860 s | B2 | 860~880 s |
| b_b1_stairs 1호선 대합실 가는 계단 | 1299 s | B2 | |
| b_l1_concourse → … → b_lotte | 1345~1574 s | B1 | 경로 A와 같다 |

노드 12개, via 162개, 길이 438.6 m이다. `validateStation`과 출발→도착 경로 탐색을 통과했다.
**좌표 공유:** `seomyeon3-full-all`은 `package.py --frame-from`으로 `seomyeon3-full`과 같은 MapFrame을 쓴다. 따라서 라이브에 full-all을 올리면 이 파일의 `vpsMapId`만 `seomyeon3-full-all`로 바꾸면 된다. 경로 점은 full-all 궤적의 바닥 점에서 중앙값 0.16 m, 최대 0.47 m 안에 있다.

## 1b. 후보 지도

| 후보 | 모델 | 프레임 | 용도 |
|---|---|---|---|
| `seomyeon3-b1` | pt3 지도에서 1320 s 이후만 자름 (`out/sfm-b1`) | 969 | **라이브 등록됨** (오케스트레이터, 12/10) |
| `seomyeon3-full` | pt4 지도 (`out/sfm-map`), 전 구간 | 3,324 (holdout 제외) | holdout 측위 평가용 |
| `seomyeon3-full-all` | pt4 ref (`out/sfm-ref`), 전 구간 | 3,684 (전체) | **최종 라이브 후보** (미등록). 측위 품질은 `seomyeon3-full`의 holdout 결과로 판단한다 |

`~/vps/data/seomyeon3/out/`의 `sfm-b1`, `sfm-map`, `sfm-ref`, `feats_masked.h5`는 라이브와 후보 지도가 참조하므로 지우거나 덮어쓰지 말 것.

## 2. 라이브 등록 절차 (준비만 했다. 실행은 사용자 승인 뒤 오케스트레이터가 한다)

대상: `vps.service` (`/etc/systemd/system/vps.service`, User sang94082, `uvicorn server:app`, port 8000).
서버는 **시작할 때** `~/vps/maps/*/meta.json`을 모두 읽고, 각 지도 이미지의 특징을 GPU 메모리에 올린다. 따라서 지도를 추가하거나 빼려면 재시작이 필요하다.

1. 사전 확인
   - `cat ~/vps/candidates/seomyeon3-b1/meta.json`: `sfm`과 `feats`가 가리키는 `~/vps/data/seomyeon3/out/sfm-b1`과 `out/feats_masked.h5`(2.1 GB)가 있는지 확인한다. 이 두 경로는 등록 후에도 지우거나 옮기면 안 된다.
   - `nvidia-smi`로 GPU 여유를 확인한다(현재 라이브 2.2 GB / 46 GB).
   - `curl -s localhost:8000/health`로 현재 `mapIds`를 기록해 둔다(`["s06-v1","seomyeon-v1"]`).
2. 등록: `cp -r ~/vps/candidates/seomyeon3-b1 ~/vps/maps/seomyeon3-b1` (`meta.json`과 `global.npz`만 복사된다)
3. 재시작: `sudo systemctl restart vps.service` → `journalctl -u vps.service -n 50` → `curl -s localhost:8000/health`에 `seomyeon3-b1`이 보이는지 확인한다.
4. 확인: holdout 프레임 한 장을 `/v1/localize`로 보내(mapId `seomyeon3-b1`) 성공하는지 본다. `loc_eval.py`와 같은 내부 파라미터(fx 1287.05, cx 545.73, cy 956.91, 1080×1920)를 쓴다.
5. 되돌리기: `rm -r ~/vps/maps/seomyeon3-b1 && sudo systemctl restart vps.service` → health에서 원래 `mapIds`로 돌아왔는지 확인한다. 후보 원본(`~/vps/candidates/`)과 데이터는 남아 있으므로 언제든 다시 등록할 수 있다.

최종 후보 `seomyeon3-full-all`도 같은 절차를 따른다(위의 `seomyeon3-b1`을 `seomyeon3-full-all`로 바꾸면 된다).
- 복사: `cp -r ~/vps/candidates/seomyeon3-full-all ~/vps/maps/seomyeon3-full-all` (58 MB, `meta.json`과 `global.npz`)
- 참조 파일: `out/sfm-ref` (136 MB), `out/feats_masked.h5`
- GPU: 현재 라이브(s06-v1 + seomyeon3-b1)가 2.3 GB를 쓴다. 3,684장이 더해져도 46 GB 안에서 충분하다.
- 앱: `seomyeon3-demo-b.json`의 `vpsMapId`를 `seomyeon3-full-all`로 바꾼다(좌표는 그대로 쓴다).
- `seomyeon3-b1`과 함께 올려도 되고, full-all이 B1을 포함하므로 b1을 빼도 된다. 다만 경로 A 파일은 b1 프레임 기준이므로 b1을 빼면 A를 full-all 기준으로 다시 만들어야 한다(`demo_route.py`에서 A의 `map_id`/`model`을 바꾼다).
