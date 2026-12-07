# BeGo 프로젝트 분석

2026-12-07 · 부산 도시철도 서면역 1차 실증

## 결론

BeGo는 사전 정의 여정, 다국어 승차권 가이드, A* 실내 그래프, 사진 안내 화면, ViroReact AR과 VPS 클라이언트 및 서버 구현을 갖춘 프로토타입이다. 서면역 실제 안내는 **동선과 사진 검증, 지도 패키지 확보, 실측 축척 및 실기기 정합**이 선행되어야 한다. 현재 그래프의 유효성 검사는 통과하지만, 앱이 사용하는 추정 좌표와 활성 간선은 현장에서 확인하지 않았다. 승차권 기능의 구현 범위는 결제 수단 안내와 추천이다.

## 조사 범위와 자료

- 작업 루트의 앱, 서버, 모의 서버, 데이터, 네이티브 생성물과 촬영 디렉터리를 확인했다. 의존성·빌드·캐시 디렉터리는 설치 및 산출물 확인에 사용했다. 로컬 설정의 값과 QR 내용은 분석에 포함하지 않았다.
- 상위 폴더의 [요구사항명세서 v0.4](../요구사항명세서.docx)를 요구사항 기준으로 사용했다. [시장조사](../시장조사_부산.docx)는 발권 방법 비교, 영어·번체 우선 지원, 서면역 단일 동선 실증, 사진 대체 안내의 배경이다. 통계와 서비스 현황은 자료의 서술이며 이번 구현 점검에서 별도로 갱신하지 않았다.
- 첨부 ZIP의 README, CSV, JSON 및 지도는 데이터 출처와 신뢰도 근거로 사용했다. 문서의 개발 일정, 외부 확인 항목, 예제 명령은 참고 자료다. 인접 작업의 주차장 추천 테스트 보고서는 BeGo 결과에 포함하지 않았다.
- 현재 제품 표기는 BeGo로 통일했다. 앱 표시명은 이미 BeGo다. 패키지 이름·slug·네이티브 식별자 및 기존 README에는 이전 이름이 남아 있어 배포 식별자의 영향과 문서 정리를 구분해 다룬다.

## 디렉터리와 파일 역할

| 경로 | 역할 |
| --- | --- |
| 루트 | `.gitignore`는 의존성·캐시·네이티브 생성물 제외. 루트 PNG 두 장은 개발 연결용 QR 파일. 이번 분석 문서 6개를 루트에 추가 |
| `app/app.json`, `package.json`, `package-lock.json`, `tsconfig.json` | Expo/Viro 플러그인 및 플랫폼 설정, 실행·검증 스크립트, 버전 잠금, 타입 설정 |
| `app/AGENTS.md`, `README.md`, `.gitignore`, `.claude/`, `.env.local` | 저장소 작업 지침, 앱 소개와 명령, 제외 규칙, 도구 설정, 로컬 환경 변수 |
| `app/android/`, `.expo/`, `node_modules/` | Android 프로젝트·APK와 Gradle 산출물, Expo 생성 상태, 설치 의존성. iOS 네이티브 결과 미확인 |
| `app/assets/` | 플랫폼 아이콘·스플래시·웹 아이콘, SVG UI 아이콘, 배경·캐릭터·화면 시각 자료 |
| `app/src/app/_layout.tsx`, `index.tsx`, `destinations.tsx`, `trip.tsx` | 라우트·상태 공급자, 출발 선택/홈, 목적지, 여정 요약·환승 경고·안내 진입 |
| `app/src/app/ticket.tsx`, `video/[id].tsx`, `settings.tsx` | 결제 수단 비교/추천, 영상 플레이어와 미등록 화면, 언어 및 설정 화면 |
| `app/src/app/permission.tsx`, `ar.tsx`, `guide.tsx`, `arrived.tsx` | 카메라 목적/대체 선택, AR 진입, 사진 단계 이동, 도착 화면 |
| `app/src/state/{lang,trip}.tsx`, `ui/` | 언어·여정 Context, Button/NavHeader/Screen/TabBar, 색과 UI 문구 |
| `app/src/core/` | `types.ts` 스키마, `validate.ts` 무결성 검사, `route/astar.ts` 시간 가중 탐색, `geo/align.ts` 포즈 합성, `vps/localizer.ts` 전송 계층, `vps/policy.ts` 재측위·실패 기준, `i18n/` 언어 JSON·문장 템플릿 |
| `app/src/ar/` | `ArNavScreen.tsx` 측위·추적·HUD, `ArScene.tsx` Viro 렌더링, `ArUnavailable.tsx` 및 `.web.tsx` 대체 화면, `capture.ts` 프레임, `camera.ts` 카메라 축, `config.ts` VPS 선택, `content.ts` AR 도형·라벨, `route.ts` 진행률·최근접, `log.ts` CSV |
| `app/src/features/`, `app/scripts/` | 운임 추천, 정적 시간표 조회, 영상 목록, 데이터 검증과 시간표 갱신 |
| `app/src/data/` | 역별 `seomyeon.json`, `sasang.json`, `s06.json`, `trips.json`, `timetable.json`, `fares.json`, 정적 로딩 `index.ts` |
| `app/src/**/__tests__/`, `features/**/*.test.ts` | 경로·검증·번역·API·위치 정책·프레임·포즈·로그·운임·시간표 테스트와 fixture |
| `vps-mock/` | `server.py` FastAPI 고정 좌표 변환/실패·지연 시뮬레이션, `test_server.py` 계약과 변환 테스트, README·요구 패키지·로컬 가상환경 |
| `vps-server/` | `equirect_to_views.py` 영상 프레임·투영, `build_sfm_views.py` hloc/COLMAP, `build_map.py` 지도 패키징, `geometry.py` 좌표 변환, `server.py` 조회·PnP API, `test_geometry.py` 단위 시험과 `smoke_test.py` 지도 포함 이미지 시험 |
| `test/` | `S06/` HEIC 53장, `stations/seomyeon/` 안내도·키맵과 MP4 8개, 루트 MP4 1개. 앱 정적 미디어 및 독립 성능 평가 세트와 구분 |

## 실제 기술 스택

| 계층 | 확인한 구성과 버전 |
| --- | --- |
| 앱 런타임 | Expo 58.0.26, React Native 0.88.1, React/React DOM 19.3.0, React Native Web 0.21.4, Expo Router 58.0.32, ViroReact `@reactvision/react-viro` 3.2.2, Expo Dev Client 58.0.21 |
| 앱 모듈 | Expo Image 58.0.18, Expo Video 58.0.14, Expo Localization 58.0.5, Expo Constants 58.0.16, Expo Linking 58.0.17, Metro Runtime 58.0.17, Expo Status Bar 58.0.5, Expo Build Properties 58.0.12, Safe Area Context 5.11.1, Screens 4.30.1, WebView 14.0.1 |
| 검사 환경 | Node 24.14.1, TypeScript 6.0.3, Jest 30.5.2, jest-expo 58.0.15, Python 3.14.3 |
| 모의 API | 로컬 가상환경 FastAPI 0.165.0, Uvicorn 0.54.0, python-multipart 0.0.34, pytest 9.2.0, HTTPX 0.28.1 |
| 실제 VPS 코드 | FastAPI, hloc, PyCOLMAP/COLMAP, SuperPoint, LightGlue, NetVLAD, OpenCV, PyTorch, NumPy, h5py. 서버 버전 잠금과 구동 중인 GPU 환경은 미확인 |
| 경로·저장 | 앱 TypeScript A*와 정적 JSON, Expo Image. 서버는 COLMAP 재구성과 HDF5, NPZ와 JSON 메타데이터를 소비. 애플리케이션용 SQL·NoSQL DB 또는 이관 스크립트 미확인 |

명세의 주요 알고리즘과 라이브러리는 코드에 반영되어 있다. 원격 정적 호스팅, 사람 영역 제거와 클라우드 GPU 운영은 증빙이 부족하다. SDK나 VPS 라이브러리 교체보다 먼저 현재 환경·지도 버전과 실행 결과를 재현한다.

## 구현 범위와 연결 상태

- **구현 확인** 사전 정의 출발지 3개, 목적지 목록, 정적 여정 요약과 환승 경고, 언어 상태, 결제 안내·추천 로직, 사진 화면의 이전/다음과 행동 템플릿, 간선 비활성화, VPS 교체 인터페이스와 모의 API.
- **부분 구현** 역·출구 병기, 실제 출구 도보 시간, 기간권 비교, 도착 후 방향, 사진 대체 전체 흐름, AR 라인과 안전 경고, 재측위·재탐색, 지도 구축·패키징·실제 서버와의 연결. 데이터 검증은 3역 39노드 38간선, 3여정, 결제 수단 5개에서 통과했다. 서면은 25노드/25간선, 사상은 9/9, S06은 5/4다.
- **미연결 또는 미구현** 발권·환승 V1/V2 파일, 원격 운임 갱신, 서비스 동선별 실사 사진, GPS 기반 역사 추정, 독립 평가 정답, 사람 마스킹, 현장 기준 축척·정합, 서버 실패나 추적 손실 뒤 자동 사진 전환. 기존 사진 화면은 상대 경로 자리표시자를 실제 이미지로 로드하지 못한다.
- **앱과 서버** `EXPO_PUBLIC_VPS_URL` 유무로 HTTP와 인앱 Mock을 선택한다. HTTP는 `/v1/localize`에 JPEG, intrinsics, arPose, mapId와 선택 prior를 보낸다. 서버는 `/health`와 `/v1/localize`를 제공한다. Mock은 고정 변환을 반환하고 인앱 Mock은 시작 포즈를 반환한다. 실제 지도는 읽을 수 있는 패키지와 일치하는 mapId가 필요하다. 서버 접속과 배포 상태는 확인하지 않았다. 예전 필드 테스트의 multipart 오류와 수정은 클라이언트 주석에 설명되어 있으며 현재 Android/iOS에서 재검증이 필요하다.
- **데이터 품질** 서면역 출구·층 구조에는 공개 자료 근거가 있다. 실내 노드 좌표, 개찰구, 승강장과 출구의 연결, 이동시간은 추정값을 포함한다. 사상역은 사진용 가상 그래프다. S06은 복도 실험 자료이며 축척 추정값의 근거와 산출물 검증이 남아 있다.

## 실행과 검증

| 검사 | 결과 |
| --- | --- |
| `npm run typecheck` | 통과 |
| `npm test -- --runInBand --no-cache` | 12개 스위트, 44개 통과 |
| `npm run validate-data` | 오류 0. 노드 참조와 도달성에 대한 검사이며 실물 통행, 사진 실재, 실제 좌표 정합은 별도 |
| 모의 API pytest | 2개 통과. Starlette TestClient·HTTPX 관련 폐기 예고 1건 |
| 실제 서버 기하 pytest | 시스템 Python에 pytest 없음. Mock 가상환경에서 NumPy 부재로 수집 실패 |
| Expo 웹·Android JS export | 오프라인, 로컬 환경 변수 파일 로딩 비활성 상태에서 모두 통과. 화면 상호작용, 네이티브 빌드 및 AR 실기기 시험은 별도 |
| A* 경로 비교 | 현재 세 역에서 모든 순서 있는 노드 쌍에 계단 회피 켬/끔을 적용한 1,462개 비용을 휴리스틱 0 탐색과 비교했고 모두 일치했다. 서면 10/25개, S06 3/4개 활성 간선에서 직선거리/1.2m/s가 간선 시간보다 커 향후 그래프에서 최단성을 별도 확인해야 한다 |
| Android 실기기 | 약 61.3MB의 기존 APK 확인. ADB에 연결된 기기가 없어서 설치·실행·AR·권한은 미확인. APK 총 크기와 역사 데이터 50MB 기준은 별개 |
| iOS·실제 VPS | iOS 실행 증빙, 지도 패키지 및 GPU/서버 환경이 없어 미시험 |
| Expo lint | ESLint와 Expo ESLint 설정이 없다. 로컬 CLI는 선행 조건 실패 시 자동 설치 경로로 진입하므로 이번 조사에서 실행하지 않았다 |

## 중복 및 유지보수

- 서면 원본 GIF 2개는 SHA-256이 동일하다. 첨부 지도 원본 일부도 작업 트리와 동일하다. 출처의 호선 정보를 유지하면서, 후속 배포본에서 별칭으로 공통 파일을 참조할 수 있다.
- `core/i18n/`과 `ui/strings.ts` 두 문구 체계를 사용한다. 동작과 번역 키를 확인한 뒤 중복 문구만 정리한다. 오프라인 Mock과 FastAPI Mock은 각각 UI 개발과 HTTP 계약 검증에 쓰인다.
- README에는 예전 이름, 화면 placeholder 설명, 서면·요금 데이터의 이전 상태가 있다. 제품명·자료 링크와 현황을 갱신할 때 번들 식별자는 별도 판단한다.
- APK·QR·캐시·촬영 원본은 역할과 접근 범위를 기록한다. 로컬 캐시의 접근 거부 경고가 있었으며 기존 상태와 파일을 보존했다.

[요구사항 체크리스트](REQUIREMENTS_CHECKLIST.md) · [공간 데이터 통합](DATA_INTEGRATION_PLAN.md) · [영상과 VPS](VPS_PIPELINE_STATUS.md) · [로드맵](DEVELOPMENT_ROADMAP.md) · [이슈](ISSUES.md)
