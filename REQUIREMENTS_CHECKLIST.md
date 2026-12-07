# BeGo 요구사항 체크리스트

2026-12-07 기준. [요구사항명세서 v0.4](../요구사항명세서.docx) §4·§5의 FR 60개와 NFR 27개를 모두 검토했다. NFR에는 원문 우선순위가 지정되어 있지 않다. FR의 M·S·C·W는 원문 표기를 따른다. §7의 요청·응답 규격과 §9의 시험 계획은 판정 근거로 사용했다.

**판정 집계** 부분 완료 43개, 완료 13개, 미구현 17개, 오류 발생 2개, 검증 필요 12개. 완료는 기재한 구현 범위의 판정이다. 서면 현장, 물리적 동선 또는 실기기 측정이 인수 조건이면 코드가 있어도 부분 완료 또는 검증 필요로 표시했다. 오류 발생 두 건은 현재 화면 제어 흐름에서 명세와 다른 동작이 확인된 항목이며 실기기 재현 시험은 남아 있다. W 여섯 항목은 4주 개발 범위에서 제외한다. 기존 계단 회피 구현은 현황에 포함했다.

Must의 우선순위는 검증 경로와 실제 사진 확보, 자동 사진 전환, 지도 패키지 재사용 검증과 실측 축척, 실제 기기의 카메라 업로드 및 정합 순이다. 상세 기준은 [개발 로드맵](DEVELOPMENT_ROADMAP.md)에 있다.

## FR-LANG

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-LANG-01 | 앱을 처음 실행하면 기기 언어를 감지해서 지원 언어 중 하나를 기본값으로 선택해야 합니다. | M | 부분 완료 | [`app/src/core/i18n/index.ts`](app/src/core/i18n/index.ts), [`app/src/state/lang.tsx`](app/src/state/lang.tsx) | ko와 zh-HK/MO/Hant도 자동 선택, 명세의 기본값과 차이 | 자동 선택 정책을 확정하고 로캘 회귀 테스트 |
| FR-LANG-02 | 사용자가 언제든 언어를 바꿀 수 있어야 합니다. | M | 부분 완료 | [`app/src/app/settings.tsx`](app/src/app/settings.tsx), [`app/src/state/lang.tsx`](app/src/state/lang.tsx), [`app/src/ui/strings.ts`](app/src/ui/strings.ts) | Context 즉시 변경 경로 있음, 하드코딩 문구와 전체 화면 미검증 | 모든 라우트·접근성 문구를 언어별로 확인 |
| FR-LANG-03 | 역 이름과 출구 안내에는 사용자의 언어와 함께 한글 원문을 병기해야 합니다. | M | 부분 완료 | [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/app/arrived.tsx`](app/src/app/arrived.tsx), [`app/src/ar/content.ts`](app/src/ar/content.ts) | 여정·사진·도착 등 일부 병기, AR HUD 등 누락 가능 | 공통 표기와 화면별 인수 점검 |
| FR-LANG-04 | 카메라, 위치, 동작 센서 권한을 요청하기 전에 사용 목적을 사용자 언어로 설명해야 합니다. | M | 부분 완료 | [`app/src/app/permission.tsx`](app/src/app/permission.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/app.json`](app/app.json) | 카메라 사전 설명, 위치·동작 센서 흐름 미확인. AR 직접 진입은 별도 | 센서별 실제 사용 및 진입점마다 사전 안내 확인 |

## FR-TRIP

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-TRIP-01 | 사용자는 미리 정한 목적지 목록(서면 주요 관광지, 숙소 밀집 지역)에서 목적지를 고를 수 있어야 합니다. | M | 완료 | [`app/src/app/destinations.tsx`](app/src/app/destinations.tsx), [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json) | 고정 목적지 선택과 한글 병기 구현 | 실기기에서 목록 표시 확인 |
| FR-TRIP-02 | 목적지마다 가장 가까운 역과 출구를 보여줘야 합니다. | M | 부분 완료 | [`app/src/app/destinations.tsx`](app/src/app/destinations.tsx), [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json) | 역·출구 매핑 있음, 서면 도보 시간 미입력·최단 확인 없음 | 현장에서 출구와 도보 시간 실측 |
| FR-TRIP-03 | 출발 지점을 선택할 수 있어야 합니다. | M | 완료 | [`app/src/app/index.tsx`](app/src/app/index.tsx), [`app/src/data/trips.json`](app/src/data/trips.json) | 요구한 세 출발지의 사전 정의 여정 선택 | 세 출발지 화면 전환 점검 |
| FR-TRIP-04 | 여정 요약에는 탈 노선, 환승 지점, 하차역, 출구, 예상 소요 시간을 순서대로 보여줘야 합니다. | M | 완료 | [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/data/trips.json`](app/src/data/trips.json) | 순서와 시간 표시 구현, 정적 분 단위 추정값 포함 | 노출 시간의 근거를 갱신 |
| FR-TRIP-05 | 환승 방식이 특이한 구간이면 여정 요약에 경고를 표시해야 합니다. | M | 완료 | [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/data/trips.json`](app/src/data/trips.json), [`app/src/core/i18n/`](app/src/core/i18n/) | 두 종류의 환승 경고 연결 | 영어·번체 문구와 현장 규칙 확인 |
| FR-TRIP-06 | 노선 간 이동(역과 역 사이)은 정적 노선 데이터로 계산합니다. | M | 부분 완료 | [`app/src/data/trips.json`](app/src/data/trips.json), [`app/src/features/timetable/next.ts`](app/src/features/timetable/next.ts) | 미리 정의한 여정과 정적 시간표 조회, 역 간 노선 그래프 계산 없음 | 지원 세 출발지의 정적 계산 범위를 확정하고 경로를 교차 검증 |

## FR-TICKET

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-TICKET-01 | 사용할 수 있는 결제 수단(현금 발매기, 부산도시철도 앱, 위챗페이, 비짓부산패스, 교통카드)을 비교해서 보여줘야 합니다. | M | 부분 완료 | [`app/src/app/ticket.tsx`](app/src/app/ticket.tsx), [`app/src/data/fares.json`](app/src/data/fares.json), [`app/src/features/ticket/recommend.ts`](app/src/features/ticket/recommend.ts) | 5개 데이터가 있으나 경전철 여정에서는 비추천 수단을 목록에서 제외 | 비교 목록과 추천 여부를 구분하고 안내 정보 확인 |
| FR-TICKET-02 | 사용자의 여정에 맞는 결제 수단을 추천해야 합니다. | M | 부분 완료 | [`app/src/features/ticket/recommend.ts`](app/src/features/ticket/recommend.ts), [`app/src/app/ticket.tsx`](app/src/app/ticket.tsx) | 경전철 필터와 2일 기준 순위 테스트 있음, 1·3일권 실질 비교 없음 | 승차 예상 횟수·가격·유효 구간으로 비교 |
| FR-TICKET-03 | 승차권 가이드 화면에서 "결제 수단 고르기" 영상(V1)을 재생할 수 있어야 합니다. | M | 미구현 | [`app/src/features/video/sources.ts`](app/src/features/video/sources.ts), [`app/src/app/video/[id].tsx`](app/src/app/video/[id].tsx) | V1 URI가 null | 영어·번체 자막 포함 V1 연결과 재생 시험 |
| FR-TICKET-04 | 요금, 승차권 종류, 환승 규칙은 앱 코드가 아니라 원격 데이터 파일로 관리해야 합니다. | M | 부분 완료 | [`app/src/data/fares.json`](app/src/data/fares.json), [`app/src/data/index.ts`](app/src/data/index.ts) | 앱 번들 JSON, 원격 갱신 없음 | 버전 있는 HTTPS JSON과 마지막 유효 캐시 |
| FR-TICKET-05 | 부산도시철도 앱이나 위챗페이 같은 외부 서비스로 바로 이동하는 링크를 제공합니다. | C | 미구현 | [`app/src/app/ticket.tsx`](app/src/app/ticket.tsx), [`app/src/data/fares.json`](app/src/data/fares.json) | 외부 이동 UI 연결 확인 안 됨 | Must 검증 후 공식 스토어·딥링크와 실패 처리 |

## FR-MAP

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-MAP-01 | 서면역 시연 경로를 평일 낮과 혼잡 시간대에 각각 촬영해야 합니다. | M | 부분 완료 | [`test/stations/seomyeon/video/`](test/stations/seomyeon/video/) | 8개 영상 확인, 동일 시연 동선의 두 시간대 촬영과 메타데이터 미확인 | 클립별 날짜·시간대·동선·개방 구간 매핑 |
| FR-MAP-07 | 1주차에 허가가 필요 없는 장소(교내 복도 등)의 테스트 지도를 만들어서 VPS 측위를 먼저 검증해야 합니다. | M | 부분 완료 | [`test/S06/`](test/S06/), [`app/src/data/s06.json`](app/src/data/s06.json), [`vps-server/smoke_test.py`](vps-server/smoke_test.py) | 복도 입력 사진과 지도 설정, 코드에 과거 작업 흔적. 모델 패키지와 정답 기반 성공률·오차 미확보 | S06 결과물·환경·로그 회수 후 독립 평가 |
| FR-MAP-02 | 촬영 이미지로 COLMAP 3D 지도를 만들고, hloc 측위에 필요한 특징점과 이미지 검색 인덱스를 생성해야 합니다. | M | 부분 완료 | [`vps-server/build_sfm_views.py`](vps-server/build_sfm_views.py), [`vps-server/build_map.py`](vps-server/build_map.py) | 재구성·패키징 코드, 서면 모델·특징점·인덱스 미확보 | 기존 결과물의 로딩·정합성 검사 후 누락 단계만 수행 |
| FR-MAP-03 | 3D 지도의 축척을 실제 거리(m)에 맞춰야 합니다. | M | 부분 완료 | [`vps-server/build_map.py`](vps-server/build_map.py), [`app/src/data/s06.json`](app/src/data/s06.json) | 스케일 적용 기능, S06 3.2m/SfM 단위는 약 ±10% 추정. 서면 실측 없음 | 2개 이상 현장 기준과 보정·독립 확인 |
| FR-MAP-04 | 역 내부 그래프의 노드를 지도 좌표계 위에 배치해야 합니다. | M | 부분 완료 | [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json), [`app/src/core/types.ts`](app/src/core/types.ts) | 숫자 좌표는 역 로컬 추정, VPS 프레임 미정합 | 검증 경로의 시설과 꺾임점을 지도 버전에 고정 |
| FR-MAP-05 | 측위 성능 평가용 사진(지도 구축에 쓰지 않은 사진)을 시간대별로 따로 확보해야 합니다. | M | 미구현 | [`test/`](test/), [`vps-server/smoke_test.py`](vps-server/smoke_test.py) | 독립 평가 사진의 시간대·정답 매니페스트 없음 | 촬영 세션 단위로 분리하고 기준 포즈·위치 기록 |
| FR-MAP-06 | 지도 구축과 평가에 쓰는 이미지의 사람 얼굴은 흐림 처리한 뒤 보관해야 합니다. | M | 미구현 | [`vps-server/equirect_to_views.py`](vps-server/equirect_to_views.py) | 저장 전 얼굴 비식별화 단계 없음 | 처리·검수된 파생본만 지도와 평가에 사용 |

## FR-VPS

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-VPS-01 | 앱은 측위를 요청할 때 카메라 이미지, 촬영 순간의 AR 카메라 위치·방향, 렌즈 정보(내부 파라미터)를 서버로 보내야 합니다. | M | 부분 완료 | [`app/src/ar/capture.ts`](app/src/ar/capture.ts), [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts), [`vps-mock/test_server.py`](vps-mock/test_server.py) | 동일 프레임 JPEG·렌즈·포즈와 multipart 구현. 변경 후 양 플랫폼 실제 업로드 미확인 | 제어된 엔드포인트에서 필드·크기·타이밍 확인 |
| FR-VPS-02 | 서버는 이미지 검색, 특징점 매칭(SuperPoint + LightGlue), PnP로 지도 좌표계 기준의 위치·방향을 계산해서 신뢰도와 함께 돌려줘야 합니다. | M | 부분 완료 | [`vps-server/server.py`](vps-server/server.py) | 검색·매칭·PnP 응답 코드. 지도·가중치·환경·실제 실행 미검증 | S06 재사용 지도와 서면 지도 각각 스모크 |
| FR-VPS-03 | 서버는 특징점 매칭 전에 세그멘테이션으로 사람 영역을 제거해야 합니다. | M | 미구현 | [`vps-server/server.py`](vps-server/server.py) | 사람 마스크가 특징점에 적용되지 않음 | 질의 특징점에서 사람 영역 제거 및 전후 비교 |
| FR-VPS-04 | 사람 영역 제거는 설정으로 켜고 끌 수 있어야 합니다. | S | 미구현 | [`vps-server/server.py`](vps-server/server.py) | 마스킹 설정 없음 | 동일 평가 세트용 설정 토글 |
| FR-VPS-05 | 앱은 측위 결과와 촬영 순간의 AR 카메라 위치로 AR 좌표계와 지도 좌표계 사이의 변환을 계산해야 합니다. | M | 부분 완료 | [`app/src/core/geo/align.ts`](app/src/core/geo/align.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/ar/__tests__/crosscheck.test.ts`](app/src/ar/__tests__/crosscheck.test.ts) | Mock 및 변환 테스트. 서면 실제 바닥 정합 미검증 | 기준점 위치·카메라 방향·바닥 겹침 실측 |
| FR-VPS-06 | 앱은 시작 지점, 갈림길 노드 도착 시, 마지막 측위 이후 일정 거리(기본 30m, 설정 가능)를 이동했을 때 재측위해야 합니다. | M | 부분 완료 | [`app/src/core/vps/policy.ts`](app/src/core/vps/policy.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 초기·갈림길·30m 구현. 화면 실동작, 점프 및 실패 재시도 확인 필요 | 기기에서 트리거별 요청 횟수와 갱신 기록 |
| FR-VPS-07 | 신뢰도가 임계값보다 낮은 결과는 버리고 다시 시도해야 합니다. 연속으로 일정 횟수(기본 3회) 실패하면 사진 안내 모드로 전환해야 합니다. | M | 오류 발생 | [`app/src/core/vps/policy.ts`](app/src/core/vps/policy.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 3회 실패 후 UI가 photo 상태를 ar로 되돌려 계속 재시도 | 설정값 연결 후 마지막 확인 노드부터 자동 전환 인수 시험 |
| FR-VPS-08 | 서버 응답을 기다리는 동안에도 기존 정합 상태로 경로선을 계속 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 요청 중 이전 변환 유지, 기기에서 프레임 속도 미측정 | 지연 주입 중 라인·화면 유지 확인 |
| FR-VPS-09 | 측위 요청마다 성공 여부, 신뢰도, 인라이어 수, 응답 시간, 시간대를 기록해야 합니다. | M | 부분 완료 | [`app/src/ar/log.ts`](app/src/ar/log.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts) | 세션 메모리·공유 CSV 제공. 시간대 분류와 전체 실패 케이스의 처리 시간 누락 | 지도 버전·시험 세션·실패 분류를 기록하고 공유 결과 확인 |
| FR-VPS-10 | 개발자용 디버그 화면에서 정합 결과, 신뢰도, 인라이어 수를 볼 수 있어야 합니다. | S | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/app/settings.tsx`](app/src/app/settings.tsx) | 길게 누르기로 디버그 열림, 설정 화면 토글 없음 | 개발 설정에서 연결하고 공개 빌드 노출 제어 |
| FR-VPS-11 | 측위 모듈은 인터페이스로 분리해서, VPS가 기준에 못 미칠 때 다른 방식(Cloud Anchors 등)으로 바꿀 수 있어야 합니다. | S | 완료 | [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts), [`app/src/ar/config.ts`](app/src/ar/config.ts) | Localizer 인터페이스와 HTTP·Mock 대체 구조 | 신규 구현체에 계약 테스트 재사용 |

## FR-LOC

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-LOC-01 | 지하 진입 직전의 위치 정보로 사용자가 있는 역을 추정합니다. | S | 미구현 | [`app/app.json`](app/app.json), [`app/src/app/index.tsx`](app/src/app/index.tsx) | 권한 목적 문자열이 있으나 역 추정 경로 없음 | 지상에서 역 반경 제안과 사용 거부 흐름 시험 |
| FR-LOC-02 | 위치로 역을 판별하지 못하면 사용자가 역과 현재 지점(예: 2호선 승강장)을 직접 선택할 수 있어야 합니다. | M | 부분 완료 | [`app/src/app/index.tsx`](app/src/app/index.tsx), [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 출발 여정·목적지 선택과 정해진 from 진입, 역사와 현재 노드 직접 선택 미확인 | 검증된 시작 노드 선택 UI 연동 |
| FR-LOC-03 | 출구 번호판과 노선 안내판을 이미지 마커로 인식해서 위치를 보정합니다. | W | 미구현 | [`app/src/core/types.ts`](app/src/core/types.ts) | 이미지 마커 보정 런타임 없음 | 4주 범위 제외 |
| FR-LOC-04 | 기압계의 상대적인 변화로 층 이동을 감지합니다. | W | 미구현 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 기압계 기반 층 추정 없음 | 4주 범위 제외 |

## FR-ROUTE

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-ROUTE-01 | 역 내부 그래프에서 현재 노드부터 목표 노드까지 최단 경로를 계산해야 합니다. | M | 부분 완료 | [`app/src/core/route/astar.ts`](app/src/core/route/astar.ts), [`app/src/core/__tests__/astar.test.ts`](app/src/core/__tests__/astar.test.ts) | 단방향·시간 가중치·좌표 없는 경우 테스트. 현재 전수 비교는 일치했으나 서면 활성 간선 25개 중 10개가 휴리스틱 하한 조건을 위반 | Dijkstra 비교 및 하한 성립 검증 |
| FR-ROUTE-02 | "계단 없는 경로" 옵션을 선택하면 계단 간선을 제외합니다. | W | 완료 | [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/core/route/astar.ts`](app/src/core/route/astar.ts) | 기존 계단 제외 및 일반 경로 제안 구현, 실제 무장애 동선 미검증 | 기존 기능으로 기록, 4주 범위 추가 작업 제외 |
| FR-ROUTE-03 | 사용자가 경로를 벗어나면 현재 위치에서 경로를 다시 계산해야 합니다. | M | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/ar/route.ts`](app/src/ar/route.ts) | 5m 초과 시 가까운 노드 탐색. 층·도달 가능성·거리 기반 현장 검증 없음 | 같은 층 후보와 유효 동선으로 제한하고 지연 측정 |
| FR-ROUTE-04 | 노드와 간선에는 좌표, 층, 계단 여부, 이동 시간, 사진, 행동 유형을 저장해야 합니다. | M | 완료 | [`app/src/core/types.ts`](app/src/core/types.ts), [`app/src/core/validate.ts`](app/src/core/validate.ts) | 요구 필드 스키마에 존재. 값과 미디어 유효성은 별도 검증 | 스키마에 근거·지도 버전 검증을 결합 |

## FR-AR

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-AR-01 | 정합이 완료되면 ViroReact로 카메라 화면 위 바닥에 경로선을 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/ArScene.tsx`](app/src/ar/ArScene.tsx), [`app/src/ar/content.ts`](app/src/ar/content.ts) | Viro 경로선 코드 존재, 서면 실제 바닥 중첩 미검증 | 검증 노드와 경로선을 실기기 대조 |
| FR-AR-02 | 갈림길, 에스컬레이터, 개찰구 같은 행동 지점에 방향 화살표와 짧은 문장을 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/content.ts`](app/src/ar/content.ts), [`app/src/ar/ArScene.tsx`](app/src/ar/ArScene.tsx) | 근접 화살표와 문구 생성, 수직 구간 수평 투영이 0이면 화살표 없음 | 실제 진입·도착 지점과 반경 조정 |
| FR-AR-03 | 출구, 엘리베이터, 개찰구 같은 랜드마크에 라벨을 표시합니다. | S | 부분 완료 | [`app/src/ar/content.ts`](app/src/ar/content.ts), [`app/src/ar/ArScene.tsx`](app/src/ar/ArScene.tsx) | 출구·엘리베이터·개찰구 라벨 병기, 정확한 배치 미확인 | 현장 시설별 가시성과 위치 대조 |
| FR-AR-04 | 화면 하단에 남은 거리, 남은 단계 수, 다음 행동을 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 상단에 남은 거리·ETA·행동. 하단 표시와 잔여 단계 수 없음 | 요구값 모두 노출하고 갱신 확인 |
| FR-AR-05 | 측위 시작 전과 측위 중에는 "카메라를 통로 쪽으로 들어 주세요" 같은 안내를 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/core/i18n/`](app/src/core/i18n/) | 대기·요청·실패 안내, ready 상태 배지 숨김 | 정합 완료 포함 상태 전이 시험 |
| FR-AR-06 | AR 추적을 일정 시간(기본 5초) 이상 잃으면 사진 안내 모드로 자동 전환해야 합니다. | M | 오류 발생 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/core/vps/policy.ts`](app/src/core/vps/policy.ts) | 추적 불량이면 루프가 즉시 반환, 5초 자동 사진 전환 미연결 | 추적 손실 타이머와 마지막 확인 노드 연결 |
| FR-AR-07 | 사진 안내 모드에서 AR 모드로 돌아갈 수 있어야 합니다. | S | 부분 완료 | [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/app/permission.tsx`](app/src/app/permission.tsx) | VPS 역에 복귀 버튼·재진입 코드, 현장 재측위 미검증 | 사진 단계 위치에서 새 정합 확인 |
| FR-AR-08 | 에스컬레이터와 계단 구간에서는 화면을 보지 말라는 안전 안내를 표시해야 합니다. | M | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 계단 플래그·에스컬레이터 행동 경고. 실제 구간 유형과 진입 시점 미검증 | 현장 검증 그래프로 경고 시점 확인 |

## FR-PHOTO

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-PHOTO-01 | 한 단계마다 진행 방향 사진 1장, 화살표, 문장 1개를 보여줘야 합니다. | M | 부분 완료 | [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json), [`app/src/data/sasang.json`](app/src/data/sasang.json) | 화살표·문장은 생성. 단계별 실사 경로는 자리표시자 | 서면 1개·사상 1개 동선마다 현장 사진과 로딩 시험 |
| FR-PHOTO-02 | 사용자는 "다음"과 "이전"으로 단계를 이동할 수 있어야 합니다. | M | 완료 | [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/ui/Button.tsx`](app/src/ui/Button.tsx) | 이전·다음·첫 단계 비활성 처리 구현 | 실기기 엄지 동선과 접근성 확인 |
| FR-PHOTO-03 | 사용자가 처음부터 사진 안내 모드를 선택할 수 있어야 합니다. | M | 부분 완료 | [`app/src/app/permission.tsx`](app/src/app/permission.tsx), [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 카메라 없이 진입 가능한 경로 있음, 실사 데이터 없는 상태 | 권한 거부·오프라인으로 실제 사진 종단 시험 |
| FR-PHOTO-04 | 안내 문장은 행동 유형과 노드 이름을 조합한 언어별 템플릿으로 만들어야 합니다. | M | 완료 | [`app/src/core/i18n/index.ts`](app/src/core/i18n/index.ts), [`app/src/core/i18n/`](app/src/core/i18n/), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 행동과 노드 이름 조합, 단위 테스트 있음 | 증분 데이터의 행동별 문장 검증 |

## FR-GUIDE

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-GUIDE-01 | 환승 규칙(V2) 영상을 제공해야 합니다. | M | 미구현 | [`app/src/features/video/sources.ts`](app/src/features/video/sources.ts), [`app/src/app/video/[id].tsx`](app/src/app/video/[id].tsx) | V2 URI가 null | 영어·번체 자막 포함 V2 연결 |
| FR-GUIDE-04 | 출구 번호 읽기(V3) 영상을 제공합니다. | W | 미구현 | [`app/src/features/video/sources.ts`](app/src/features/video/sources.ts) | V3 미등록 | 4주 범위 제외 |
| FR-GUIDE-02 | 여정 중 관련 지점에 도착하면 해당 영상을 추천합니다. | W | 미구현 | [`app/src/app/trip.tsx`](app/src/app/trip.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 현장 도착 트리거로 영상 추천 없음 | 4주 범위 제외 |
| FR-GUIDE-03 | 영상에는 요금 금액을 직접 넣지 않아야 합니다. | M | 검증 필요 | [`app/src/features/video/sources.ts`](app/src/features/video/sources.ts), [`app/src/data/fares.json`](app/src/data/fares.json) | V1·V2 완성본 없음 | 완성본의 음성·화면·자막 금액 미포함 확인 |

## FR-FB

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-FB-01 | 목표 출구에 도착하면 도착 화면을 보여줘야 합니다. | M | 부분 완료 | [`app/src/app/arrived.tsx`](app/src/app/arrived.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 출구와 목적지명 표시, 실제 목적지 방향 정보 없음 | 출구별 방향과 정확한 도착 조건 확인 |
| FR-FB-02 | 도착 화면에서 만족도(도움이 되었는지)를 수집합니다. | W | 미구현 | [`app/src/app/arrived.tsx`](app/src/app/arrived.tsx) | 만족도 제출 없음 | 4주 범위 제외 |
| FR-FB-03 | 테스트 기간에는 사진 모드 전환 횟수, 소요 시간, 도착 성공 여부를 기록합니다. | S | 미구현 | [`app/src/ar/log.ts`](app/src/ar/log.ts), [`app/src/app/arrived.tsx`](app/src/app/arrived.tsx) | 측위 요청 로그만 존재, 사진 전환·소요 시간·도착 성공 세션 로그 없음 | 익명 이벤트와 내보내기 추가 |

## NFR-PERF

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-PERF-01 | AR 화면의 프레임 속도 · 대상 기기에서 30fps 이상 | 미지정 | 검증 필요 | [`app/src/ar/ArScene.tsx`](app/src/ar/ArScene.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 30fps 실기기 기록 없음 | 대상 폰별 장면과 fps 계측 |
| NFR-PERF-02 | VPS 측위 응답 시간 (요청부터 결과 수신까지) · 2초 이내 (서버 처리 1초 이내 목표) | 미지정 | 검증 필요 | [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts), [`vps-server/server.py`](vps-server/server.py) | RTT·서버 시간 필드 있음, 2초·1초의 독립 실측 없음 | 실제 네트워크와 동시 요청에서 분위수·타임아웃 측정 |
| NFR-PERF-03 | 경로 재계산 시간 · 100ms 이내 | 미지정 | 검증 필요 | [`app/src/core/route/astar.ts`](app/src/core/route/astar.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 100ms 현장 기기 기준 측정 없음 | 검증 그래프에서 재탐색 구간 계측 |
| NFR-PERF-04 | 사진 단계 전환 시간 · 1초 이내 (다음 단계 사진을 미리 불러옴) | 미지정 | 미구현 | [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 다음 사진 사전 로드 없음, 1초 미측정 | 선로딩·실패 복구·전환 시간 계측 |
| NFR-PERF-05 | 측위 요청 이미지 크기 · 장변 1024px 이하 JPEG로 줄여서 전송 시간을 줄임 | 미지정 | 부분 완료 | [`app/src/ar/capture.ts`](app/src/ar/capture.ts), [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts) | 1024px 인수·JPEG 전송 구조, 실기기 출력 확인 필요 | 양쪽 플랫폼에서 실제 업로드 크기·형식 확인 |

## NFR-ACC

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-ACC-01 | VPS 측위 성공률 (평일 낮) · 70~80% 이상 | 미지정 | 검증 필요 | [`vps-server/smoke_test.py`](vps-server/smoke_test.py), [`app/src/ar/log.ts`](app/src/ar/log.ts) | 평일 낮 독립 평가 결과 없음 | 시도 전체와 허용 오차의 성공 정의를 고정하고 집계 |
| NFR-ACC-02 | VPS 측위 위치 오차 · 1~2m 이내 | 미지정 | 검증 필요 | [`vps-server/smoke_test.py`](vps-server/smoke_test.py), [`vps-server/geometry.py`](vps-server/geometry.py) | 실측 정답과 1~2m 비교 기록 없음 | 폰 실제 위치와 결과를 m로 대조 |
| NFR-ACC-03 | 혼잡 시간대 측위 성공률 · 목표치 대신 측정값을 기록하고, 사람 영역 제거 전후를 비교 | 미지정 | 검증 필요 | [`vps-server/server.py`](vps-server/server.py), [`app/src/ar/log.ts`](app/src/ar/log.ts) | 혼잡 데이터 분류와 마스킹 A/B 없음 | 같은 혼잡 세트에서 전후 성공·오차 비교 |
| NFR-ACC-04 | 경로 데이터 정합성 · 모든 승강장에서 모든 출구까지 경로가 존재해야 합니다(자동 검증). | 미지정 | 부분 완료 | [`app/src/core/validate.ts`](app/src/core/validate.ts), [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json) | 현재 추정 그래프의 승강장→출구 도달 검사는 실행 통과. 현장 보장 없음 | 실사 검증된 범위에서 물리적 도달성 교차 확인 |

## NFR-AVL

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-AVL-01 | VPS 서버, AR 추적, 위치 정보 중 어느 하나가 실패해도 사진 안내 모드로 여정을 끝까지 안내할 수 있어야 합니다. | 미지정 | 부분 완료 | [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 수동 사진과 일부 실패 선택창 있음, 자동 전환·실사 콘텐츠 부족 | 서버·추적·권한별 사진으로 도착하는 시험 |
| NFR-AVL-02 | 여정을 시작할 때 해당 역의 사진과 데이터를 미리 받아 두어서 통신이 잠시 끊겨도 안내가 이어져야 합니다. | 미지정 | 미구현 | [`app/src/data/index.ts`](app/src/data/index.ts), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 정적 JSON 번들, 여정 시작 시 사진 캐시 없음 | 버전별 사진 패키지 및 끊김 복구 검증 |
| NFR-AVL-03 | VPS 서버가 응답하지 않으면(기본 5초 시간 초과) 측위 실패로 처리해야 합니다. | 미지정 | 완료 | [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts), [`app/src/core/__tests__/localizer.test.ts`](app/src/core/__tests__/localizer.test.ts) | 5초 기본 AbortController 구현 | 실연결 지연을 주입해 전환 경로 검증 |

## NFR-UX

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-UX-01 | 주요 조작은 한 손 엄지로 할 수 있어야 하며, 버튼 크기는 44pt 이상이어야 합니다. | 미지정 | 부분 완료 | [`app/src/ui/Button.tsx`](app/src/ui/Button.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx), [`app/src/app/settings.tsx`](app/src/app/settings.tsx) | 공통 버튼과 일부 44 크기 적용, 모든 조작 면적·엄지 접근 미검증 | 화면별 클릭 영역과 실기기 조작성 측정 |
| NFR-UX-02 | 혼잡하고 조명이 밝은 역사에서도 읽을 수 있도록 고대비 색상과 큰 글씨를 사용해야 합니다. | 미지정 | 검증 필요 | [`app/src/ui/colors.ts`](app/src/ui/colors.ts), [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 디자인 토큰과 안전 안내 있음, 역사 밝기·영상 배경 대비 미실측 | 대비와 글씨 읽기 과제 실기기 확인 |
| NFR-UX-03 | 소음 환경을 고려해서 영상에는 항상 자막을 넣어야 합니다. | 미지정 | 미구현 | [`app/src/features/video/sources.ts`](app/src/features/video/sources.ts), [`app/src/app/video/[id].tsx`](app/src/app/video/[id].tsx) | 완성 영상 및 자막 확인 불가 | V1·V2 두 언어 자막 시청 시험 |
| NFR-UX-04 | 화면 낭독기(VoiceOver, TalkBack)로 사진 안내 모드를 이용할 수 있어야 합니다. | 미지정 | 검증 필요 | [`app/src/app/guide.tsx`](app/src/app/guide.tsx), [`app/src/ui/Button.tsx`](app/src/ui/Button.tsx) | 일부 접근성 속성, 기기 낭독 탐색 미시험 | VoiceOver·TalkBack으로 사진 속 동선과 조작 관찰 |

## NFR-RES

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-RES-01 | AR 모드의 배터리 소모 · 20분 연속 사용 시 10% 이내 (테스트에서 측정) | 미지정 | 검증 필요 | [`app/src/ar/ArScene.tsx`](app/src/ar/ArScene.tsx), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 20분 연속 배터리 기록 없음 | 기종·밝기·시작 충전 상태를 기록하여 시험 |
| NFR-RES-02 | 역 하나의 앱 데이터 용량 (사진, 그래프) · 50MB 이내 | 미지정 | 검증 필요 | [`app/src/data/`](app/src/data/), [`app/src/app/guide.tsx`](app/src/app/guide.tsx) | 실제 사진 포함 역사 패키지 없음 | 릴리스에 쓰는 역사별 그래프·사진 배포 바이트 집계 |
| NFR-RES-03 | 측위 요청 빈도 · 연속 측위 대신 시작 지점, 갈림길, 이동 거리 기준으로만 요청 | 미지정 | 부분 완료 | [`app/src/core/vps/policy.ts`](app/src/core/vps/policy.ts), [`app/src/ar/ArNavScreen.tsx`](app/src/ar/ArNavScreen.tsx) | 위치 트리거와 쿨다운 있으나 연속 실패 시 무기한 재시도 가능 | 자동 전환 복원 후 트리거·실패별 요청 횟수 측정 |

## NFR-SEC

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-SEC-01 | 측위 요청 이미지는 자체 VPS 서버에서 측위에만 사용하고, 기본적으로 저장하지 않아야 합니다. | 미지정 | 부분 완료 | [`vps-server/server.py`](vps-server/server.py), [`vps-mock/server.py`](vps-mock/server.py), [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts) | 애플리케이션에서 영구 저장 경로 없음. 임시 스풀·프록시·오류 로그 보존 미확인 | 운영 계층과 실패 경로까지 이미지 보존 확인 |
| NFR-SEC-02 | 성능 분석을 위해 요청 이미지를 저장하는 경우에는 테스트 참가자의 동의를 받고, 얼굴을 흐림 처리해야 합니다. | 미지정 | 검증 필요 | [`vps-server/server.py`](vps-server/server.py), [`test/`](test/) | 서버의 평가 이미지 저장 기능 없음, 별도 참가자 동의·비식별화 증빙 미확인 | 저장을 사용하는 시험에 동의·흐림·보관기간 기록 |
| NFR-SEC-03 | 회원가입을 받지 않고, 개인 식별 정보를 수집하지 않아야 합니다. | 미지정 | 완료 | [`app/src/app/_layout.tsx`](app/src/app/_layout.tsx), [`app/src/state/`](app/src/state/), [`app/src/ar/log.ts`](app/src/ar/log.ts), [`vps-server/server.py`](vps-server/server.py) | 회원가입·명시적 식별자 수집 경로 없음. 운영 접근 로그는 별도 확인 | 운영 로그 정책과 수집 필드 검토 |
| NFR-SEC-04 | 앱과 VPS 서버, 정적 호스팅 사이의 통신은 HTTPS로만 해야 합니다. | 미지정 | 부분 완료 | [`app/src/ar/config.ts`](app/src/ar/config.ts), [`app/src/core/vps/localizer.ts`](app/src/core/vps/localizer.ts), [`vps-mock/README.md`](vps-mock/README.md) | URL HTTP 허용, 앱·VPS·정적 배포의 HTTPS 강제 미확인 | 배포용 HTTPS 검증 및 고정 엔드포인트 점검 |

## NFR-MNT

| 요구사항 ID | 요구사항 | 우선순위 | 구현 상태 | 관련 파일 | 문제점 | 개선 방안 |
| --- | --- | --- | --- | --- | --- | --- |
| NFR-MNT-01 | 역 데이터(그래프, 사진 목록, 관광지 매핑)는 역마다 파일 하나로 관리해야 합니다. | 미지정 | 완료 | [`app/src/data/seomyeon.json`](app/src/data/seomyeon.json), [`app/src/data/sasang.json`](app/src/data/sasang.json), [`app/src/data/s06.json`](app/src/data/s06.json) | 역별 그래프·사진 참조·목적지 파일 구조 | 승인 배포물에서도 파일 경계 유지 |
| NFR-MNT-02 | 데이터 검증 스크립트로 존재하지 않는 노드 참조, 누락된 사진, 도달할 수 없는 출구, 누락된 번역, VPS 경로 노드의 좌표 누락을 검사해야 합니다. | 미지정 | 부분 완료 | [`app/scripts/validate-data.ts`](app/scripts/validate-data.ts), [`app/src/core/validate.ts`](app/src/core/validate.ts) | 참조·번역·도달·좌표와 사진 문자열 검사. 사진 실제 존재·현장 검증 상태 미검사 | 자산 로드·지도 버전과 활성 승인 검사 |
| NFR-MNT-03 | 출구 공사나 통로 폐쇄가 생기면 간선을 비활성화하는 것만으로 경로에 반영되어야 합니다. | 미지정 | 완료 | [`app/src/core/route/astar.ts`](app/src/core/route/astar.ts), [`app/src/core/__tests__/astar.test.ts`](app/src/core/__tests__/astar.test.ts) | enabled=false 우회 동작, 번들 갱신 필요 | 폐쇄 변경 시 검증과 롤백 절차 적용 |
| NFR-MNT-04 | VPS 서버의 임계값(신뢰도, 인라이어 수)과 사람 영역 제거 여부는 코드 수정 없이 설정 파일로 바꿀 수 있어야 합니다. | 미지정 | 부분 완료 | [`vps-server/server.py`](vps-server/server.py), [`vps-server/build_map.py`](vps-server/build_map.py), [`app/src/core/vps/policy.ts`](app/src/core/vps/policy.ts) | minInliers는 메타 설정, confidence 계산과 앱 임계값 하드코딩, 사람 마스크 설정 없음 | 버전 관리하는 설정과 검증 범위 정의 |
