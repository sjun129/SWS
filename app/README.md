# Busan Metro Buddy (prototype app)

Expo SDK 58 + expo-router + ViroReact. Specs: `../../요구사항명세서.md`, `../../기획서.md`.

## Commands

```bash
npm install
npm test               # jest (jest-expo preset), core unit tests
npm run typecheck      # tsc --noEmit
npm run validate-data  # NFR-MNT-02 data checks, exits 1 on errors (Node >= 22.18, no extra deps)
npx expo run:android   # needs a development build: ViroReact does NOT run in Expo Go
```

ViroReact needs a dev build (`npx expo run:ios|android` or `eas build --profile development`) and a
real ARKit/ARCore device. `ios/` and `android/` are generated; configure native bits in `app.json`.

## Layout

```
src/app/            expo-router routes (placeholders)
  _layout.tsx         Stack                                   SCREENS
  index.tsx           language select + entry                 SCREENS
  destinations.tsx    destination list                        SCREENS
  trip.tsx            trip summary + warnings                 SCREENS
  ticket.tsx          ticket guide                            SCREENS
  guide.tsx           photo step guide (also the AR fallback) SCREENS
  video/[id].tsx      expo-video player                       SCREENS
  ar.tsx              AR navigation                           AR
src/core/           pure TS, no React (stage 1, shared)
  types.ts            Station/Node/Edge/Destination (spec 6.1), Trip, TicketOption, Pose
  route/astar.ts      findRoute
  geo/align.ts        AR <-> map frame alignment
  vps/localizer.ts    Localizer, HttpLocalizer, MockLocalizer
  vps/policy.ts       relocalize / fallback rules
  i18n/               t(), en.json, zh-Hant.json (zh-Hans.json, ja.json empty -> en)
  validate.ts         data checks used by the script and tests
  __tests__/          one test file per module
src/data/           FICTIONAL sample data (see `_note` in each file)
  seomyeon.json       VPS station, nodes with pos, stairs + elevator alternatives, 1 disabled edge
  sasang.json         light rail -> Line 2 transfer, photo-only (no pos)
  trips.json          Gimhae Airport -> Sasang -> Seomyeon exit 7
  fares.json          5 payment options, all verified:false, prices null
  index.ts            typed exports: stations, trips, fares
scripts/validate-data.ts
```

Ownership: SCREENS agent owns `src/app/*` except `ar.tsx`; AR agent owns `src/app/ar.tsx`, the mock
VPS server and any `src/ar/` it adds. `src/core` and `src/data` are shared; change interfaces there
only with a matching test update. No one needs to touch `package.json` for planned work.

Import rule: inside `src/core`, runtime imports use explicit `.ts` extensions (`"./route/astar.ts"`),
because `validate-data` runs on Node's built-in type stripping. Metro and jest accept both forms.

## Core interfaces

```ts
// route/astar.ts
findRoute(station: Station, fromId: string, toId: string, opts?: { avoidStairs?: boolean }): Edge[] | null
routeSeconds(route: Edge[]): number

// geo/align.ts   Pose {position: Vec3, rotation: Quat[x,y,z,w]} of B in A == transform A_from_B
computeArFromMap(vpsPose: Pose, arPose: Pose): Pose      // T_ar_from_map
mapToAr(arFromMap: Pose, p: Vec3): Vec3
arToMap(arFromMap: Pose, p: Vec3): Vec3
vpsPoseToMapFromArCamera(vpsPose: Pose): Pose            // the ONLY server-convention adapter
composePose, invertPose, transformPoint, quatMul, quatFromAxisAngle, rotate

// vps/localizer.ts
interface Localizer { localize(req: LocalizeRequest): Promise<LocalizeResult> }
LocalizeRequest { imageUri, intrinsics {fx,fy,cx,cy,width,height}, arPose: Pose, mapId }
LocalizeResult  { success, pose?, confidence?, inliers?, elapsedMs?, roundTripMs?, reason? }
new HttpLocalizer(baseUrl: string, timeoutMs = 5000)     // POST {baseUrl}/v1/localize multipart
new MockLocalizer({ pose?, successRate?, delayMs?, confidence? })
createLocalizer({ kind: "http", baseUrl, timeoutMs? } | { kind: "mock", ...MockLocalizerOptions })

// vps/policy.ts   defaults: 30 m, 3 failures, confidence 0.6 (placeholder, OPEN-3), 5000 ms
DEFAULT_VPS_POLICY: VpsPolicyConfig
initialVpsState(): VpsState                 // also used to resume AR from photo mode
shouldRelocalize(state, arPos: Vec3, arrivedAt?: Node | null, cfg?): boolean
nextVpsState(state, result, arPosAtCapture: Vec3, cfg?): { state: VpsState; accepted: boolean }
isAcceptable(result, cfg?): boolean
trackingLossTimedOut(lostForMs: number, cfg?): boolean

// i18n
t(lang: Lang, key: TKey, vars?: Record<string, string | number>): string
tx(text: Text, lang: Lang): string           // data names, fallback en
stepSentence(lang: Lang, edge: Edge, to: Node): string
detectLang(localeTags: readonly string[]): UiLang   // pass getLocales().map(l => l.languageTag)

// validate.ts
validateAll(stations, trips, fares): string[]
```

AR loop sketch: `shouldRelocalize` → capture image + `arPose` → `localize` → `nextVpsState`; if
`accepted`, `T = computeArFromMap(result.pose, arPose)` and place nodes with `mapToAr(T, node.pos)`.
Keep drawing with the previous `T` while a request is in flight. `state.mode === "photo"` →
navigate to `/guide` from the last known node.
