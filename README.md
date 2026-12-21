<p align="center">
  <img src="app/assets/images/wordmark.png" width="156" alt="BeGo">
</p>

# BeGo | 부산 도시철도 다국어 AR 길안내

**“2호선으로 갈아타야 하는 건 알겠는데, 눈앞의 두 통로 중 어디로 가야 할까?”**

BeGo는 부산 지하철이 낯선 외국인 여행자가 승차권을 고르고, 환승하고, 하차 후 목적지 입구까지 찾아가도록 돕는 Android 앱입니다. 갈림길에서 휴대폰을 들면 카메라 화면 속 통로 위에 경로선을 표시합니다. 위치를 잡기 어려울 때는 현장 사진을 보고 다음 지점을 확인할 수 있습니다.

![지하철 통로 위에 파란 경로선을 표시하는 BeGo AR 안내 콘셉트](BeGo_AR_경로선.png)

*AR 안내 콘셉트 이미지입니다. 실제 앱은 서면역 일부 구간에서 시험 중입니다.*

**2026.12 · 야르렁팀 · 기술 프로토타입**<br>
**모바일** React Native, TypeScript, Expo SDK 58, ViroReact, ARCore<br>
**시각 측위** Python, FastAPI, NetVLAD, SuperPoint, LightGlue

## 김해공항에서 롯데백화점 부산본점까지

부산 도시철도 전 노선을 목표로 기획하고, 경전철 환승과 복층 역사 내 이동을 함께 검증할 수 있는 여정을 시연 사례로 선택했습니다.

| 여행자가 마주하는 질문 | BeGo의 안내 | 구현 |
| --- | --- | --- |
| 김해공항에서 어떤 표를 사야 할까? | 경전철 이용 여부와 체류 기간을 반영해 승차권을 비교합니다. 경전철 환승이 불가능한 표는 해당 여정에서 제외합니다. | [승차권 추천](app/src/features/ticket/recommend.ts) |
| 사상역에서 어디로 갈아탈까? | 경전철에서 도시철도 2호선으로 갈아타는 순서와 이동 지점을 보여 줍니다. | [여정 화면](app/src/app/journey.tsx) |
| 서면역에서 백화점까지 어떻게 갈까? | 2호선 승강장에서 대합실을 거쳐 백화점 지하 입구까지 안내합니다. 도착 지점은 지상 출구와 구분합니다. | [서면역 시연 경로](app/src/data/seomyeon3-demo-b.json) |

## 주요 개발 기여

### 1. 목적지 검색과 역내 도보 경로 연결

[카카오 장소 검색](app/src/features/places/usePlaceSearch.tsx) 결과를 앱에서 지원하는 목적지와 연결했습니다. 네트워크가 끊기거나 검색 키가 없을 때도 내장 목록에서 목적지를 고를 수 있습니다. [다국어 안내](app/src/core/i18n)는 한국어, 영어, 일본어, 중국어 간체와 번체를 지원합니다.

승강장과 개찰구, 계단, 연결통로를 노드로 두고 이동 가능한 방향과 소요 시간을 간선에 기록했습니다. [A* 경로 탐색기](app/src/core/route/astar.ts)는 예상 이동 시간을 기준으로 경로를 찾습니다. 좌표가 없는 사진 안내 구간에서는 거리 추정값을 0으로 두어 같은 코드로 다익스트라 탐색을 수행합니다.

### 2. 카메라 영상에서 AR 경로선까지

| 단계 | 처리 방식 |
| --- | --- |
| 실내 지도 구축 | [서면역 매핑 도구](vps-server/seomyeon3)로 촬영 데이터에서 3차원 지도를 만들고, [도보 경로](vps-server/seomyeon3/demo_route.py)를 같은 좌표계에 배치했습니다. |
| 위치와 방향 추정 | [VPS 서버](vps-server/server.py)가 NetVLAD로 유사한 장면을 찾고 SuperPoint와 LightGlue로 특징점을 대응시켜 지도 속 카메라 위치와 방향을 추정합니다. |
| 화면에 경로 표시 | [좌표 변환 모듈](app/src/core/geo/align.ts)에서 VPS 지도와 ARCore 좌표계를 맞춘 뒤 [AR 화면](app/src/ar/ArNavScreen.tsx)에 도보 경로를 표시합니다. |

### 3. 서면역 현장 테스트에서 발견한 문제와 대응

**멀리 갈수록 경로선이 바닥에서 떠 보였습니다.** 카메라의 기울기 오차가 경로 전체에 전달되는 문제를 줄이기 위해 지도 정렬에는 수평 회전만 반영하고, 위아래 방향은 ARCore의 중력 기준을 따르도록 바꿨습니다. 바닥을 감지하지 못할 때는 카메라 아래 1.3m를 기준으로 삼습니다. 경로 전체에 같은 높이 보정값을 적용해 계단의 높이 차이를 유지합니다. [정렬 테스트](app/src/core/__tests__/align4dof.test.ts)

**촬영자가 걸었던 선과 사용자가 걷는 위치가 달랐습니다.** [경로 표시 로직](app/src/ar/ground.ts)에서 시작점을 사용자 쪽으로 최대 2m 옮기고, 앞으로 9m에 걸쳐 원래 경로로 합류하도록 했습니다. 화면에 그리는 선만 조정하므로 지도 원본과 경로 탐색 결과는 유지됩니다. [바닥 보정 테스트](app/src/ar/__tests__/ground.test.ts)

**대합실과 승강장이 평면상 겹쳐 다른 층으로 잡히기도 했습니다.** [구역 판정 로직](app/src/ar/zone.ts)에서 출발 구역과 높이를 확인하고, 다른 층에서 강한 일치가 나오면 출발지 변경을 제안합니다. 걷는 중에는 직전에 지나던 경로 주변에서 진행 위치를 찾습니다. [층과 구역 판정 테스트](app/src/ar/__tests__/zone.test.ts)

## 검증 결과와 남은 과제

[앱 v17 소스](https://github.com/sjun129/SWS/commit/8cb147d07f216b9f31d00756dffad7b777de851d)에서 아래 명령으로 확인했습니다.

| 검증 | 결과 |
| --- | --- |
| Jest 자동화 테스트 | 테스트 묶음 20개, **92개 테스트 통과** |
| TypeScript 타입 검사 | 오류 0건 |
| 안내 데이터 검사 | 역 데이터 5개, 노드 59개, 간선 56개, 여정 3개, 운임 옵션 5개에서 오류 0건 |

이 수치는 코드와 데이터의 검증 결과입니다. 역 데이터 5개가 모두 실시간 AR 측위를 지원하는 것은 아닙니다. 서면역에서는 첫 위치 확인에 걸리는 시간, 층 오인식률, 도움 없이 목적지에 도착한 비율을 추가로 측정할 계획입니다. 일부 이동 시간은 시연용 추정값입니다.

## 로컬에서 실행하기

Node.js 22.18 이상과 npm을 사용합니다. 검증 환경은 Node.js 24.14.1입니다.

```bash
git clone https://github.com/sjun129/SWS.git
cd SWS/app
npm ci
npm run validate-data
npm run typecheck
npm test -- --runInBand
```

AR 화면은 ViroReact 네이티브 모듈을 사용합니다. Android SDK와 JDK를 준비하고 ARCore 지원 기기를 연결한 뒤 `app` 디렉터리에서 `npm run android`로 개발 빌드를 실행하세요. Expo Go에서는 AR 화면을 실행할 수 없습니다.

외부 서비스를 연결하려면 `app/.env.local`에 필요한 항목만 설정하세요.

| 환경 변수 | 용도 | 설정하지 않았을 때 |
| --- | --- | --- |
| `EXPO_PUBLIC_KAKAO_JS_KEY` | 카카오 장소 검색용 JavaScript 키. [앱의 웹 도메인 설정](app/src/features/places/usePlaceSearch.tsx)과 키에 등록한 도메인이 일치해야 합니다. | 내장 목적지 목록 사용 |
| `EXPO_PUBLIC_VPS_URL` | 기기에서 접근할 수 있는 VPS 서버 기본 주소 | 경로 시작 위치를 반환하는 모의 측위 사용 |

실시간 측위에는 [서버](vps-server/server.py)와 [시연 경로에 대응하는 지도 패키지](vps-server/seomyeon3/DEMO_AND_LIVE.md)가 필요합니다. 모의 측위로는 실제 위치 정확도를 평가할 수 없습니다.
