/**
 * AR navigation (FR-AR-*, FR-VPS-*). Route: /ar?station=&from=&to=[&noStairs=1].
 * Never leaves AR and never interrupts it: failed fixes only change the status pill and localization keeps
 * retrying; the photo guide is always one tap away in the bottom panel. Only when AR cannot run at all
 * (no AR map / route, or no camera) a sheet offers photo guide + back / allow camera.
 */
import {
  ViroARSceneNavigator,
  ViroTrackingStateConstants,
  checkPermissions,
  requestRequiredPermissions,
  type ViroAnchor,
  type ViroTrackingState,
} from "@reactvision/react-viro";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { Animated, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArScene, type ArSceneProps } from "./ArScene.tsx";
import { captureFrame } from "./capture.ts";
import { bearingTo, compassOffset, facingYaw, headingFromMap, smoothHeading } from "./hud.ts";
import { VPS_URL, makeLocalizer } from "./config.ts";
import { mockStartPose, sceneContent } from "./content.ts";
import { localizeLog, logEntry, toCsv } from "./log.ts";
import { dist, distanceToArrival, nearestNode, polylineProgress, routeNodes, routePoints } from "./route.ts";
import { checkZone, recentCandidate, searchSection, searchStation, stackedMap, startPrior, suggestedArea, walkSegment, type Candidate } from "./zone.ts";
import { floorAt } from "./ground.ts";
import { alignmentTilt, arToMap, computeArFromMap, poseLerp } from "../core/geo/align.ts";
import { stepSentence, t, tx } from "../core/i18n/index.ts";
import { findRoute } from "../core/route/astar.ts";
import type { EdgeAction, Node, Pose, Vec3 } from "../core/types.ts";
import type { LocalizeResult } from "../core/vps/localizer.ts";
import { isAcceptable, initialVpsState, nextVpsState, shouldRelocalize } from "../core/vps/policy.ts";
import { stations } from "../data/index.ts";
import { resumeStep } from "../features/ar/handoff.ts";
import { useGuideProgress } from "../state/trip.tsx";
import { useLang } from "../state/lang.tsx";
import { setStatusBarStyle } from "expo-status-bar";
import { Button } from "../ui/Button.tsx";
import * as sz from "../ui/theme.ts";
import { colors, radius } from "../ui/theme.ts";
import { lt, shortName } from "../ui/strings.ts";

type Status = "idle" | "localizing" | "ready" | "failed";
/** Why AR stopped; failed/lost can resume, noVps/noCamera cannot start here. */
type Fallback = "noVps" | "noCamera";

const TICK_MS = 500;
const BLEND_MS = 400; // glide to a new alignment instead of snapping (fixes now arrive every few seconds)
const OFF_ROUTE_M = 5; // FR-ROUTE-03
const ARRIVE_M = 3; // "arrived at a node" radius for relocalize nodes and the destination
const RETRY_GAP_MS = 1000; // give the user a moment to re-aim between attempts
// Search radius for the server's prior (map frame, m): wide around the chosen start before the first
// fix, tighter around the predicted position afterwards. See the S06 repeated-structure analysis.
const PRIOR_TRACKING_RADIUS_M = 15;
const EMPTY_SCENE = { pull: 0, path: [], arrows: [], labels: [] };

export default function ArScreen() {
  const { lang } = useLang();
  const insets = useSafeAreaInsets();
  // Light status-bar icons over the camera only while this screen is focused. A mounted <StatusBar>
  // would keep them white on the light screens pushed on top of it (status bar looked empty).
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, []),
  );
  const params = useLocalSearchParams<{ station?: string; from?: string; to?: string; noStairs?: string; reloc?: string; resume?: string }>();
  // Set when AR took over a photo-guide route (features/ar/handoff.ts): that route's params, for arrival and fallback.
  const resume = useMemo(() => (params.resume ? (JSON.parse(params.resume) as { station: string; from: string; to: string; noStairs?: string }) : null), [params.resume]);
  // `reloc=1` opens with the re-locate sheet showing (design review / QA of Figma 08).
  const [forceReloc, setForceReloc] = useState(params.reloc === "1");
  const station = stations[params.station ?? ""];
  const toId = params.to ?? "";
  const avoidStairs = params.noStairs === "1";

  const [fromId, setFromId] = useState(params.from ?? "");
  const route = useMemo(
    () => (station ? findRoute(station, fromId, toId, { avoidStairs }) : null),
    [station, fromId, toId, avoidStairs],
  );
  const nodes = useMemo(() => (station && route ? routeNodes(station, route, fromId) : []), [station, route, fromId]);
  const { pts, edgeOf } = useMemo(() => routePoints(nodes, route ?? []), [nodes, route]);

  const [permitted, setPermitted] = useState(false);
  const [arFromMap, setArFromMap] = useState<Pose | null>(null);
  const stacked = station?.vpsMapId === stackedMap;
  const [segment, setSegment] = useState<number | null>(null);
  const [camMap, setCamMap] = useState<Vec3 | null>(null);
  const [camAr, setCamAr] = useState<Pose | null>(null); // camera pose snapshot for the HUD mini-map
  const [suggestion, setSuggestion] = useState<Node | null>(null);
  const [tracking, setTracking] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  // Photo-only station or bad params: known at first render, so no effect needed.
  const [fallback, setFallback] = useState<Fallback | null>(() => (!station?.vpsMapId || !route ? "noVps" : null));
  const [debug, setDebug] = useState(false);
  const [last, setLast] = useState<LocalizeResult | null>(null);
  const [failures, setFailures] = useState(0);

  const [localizer] = useState(() => makeLocalizer(station && route ? mockStartPose(station, route, fromId) : { position: [0, 0, 0], rotation: [0, 0, 0, 1] }));
  const navRef = useRef<ViroARSceneNavigator>(null);
  const alignRef = useRef<Pose | null>(null); // latest arFromMap for the async loop (state lags a render)
  const shown = useRef<{ pose: Pose | null; anim: number }>({ pose: null, anim: 0 }); // what the scene draws
  const showAlignment = (to: Pose) => {
    const from = shown.current.pose;
    const anim = ++shown.current.anim;
    const t0 = Date.now();
    const step = () => {
      if (anim !== shown.current.anim) return; // a newer fix took over
      const t = from ? Math.min(1, (Date.now() - t0) / BLEND_MS) : 1;
      shown.current.pose = t < 1 ? poseLerp(from!, to, t) : to;
      setArFromMap(shown.current.pose);
      if (t < 1) requestAnimationFrame(step);
    };
    step();
  };
  const [tilt, setTilt] = useState<ReturnType<typeof alignmentTilt> | null>(null);
  const [floor, setFloor] = useState<ReturnType<typeof floorAt> | null>(null);
  const planes = useRef(new Map<string, ViroAnchor>());
  const onPlane = useCallback((a: ViroAnchor) => {
    if (a?.type === "plane") planes.current.set(a.anchorId, a);
  }, []);
  const onRemoved = useCallback((a?: ViroAnchor) => {
    if (a) planes.current.delete(a.anchorId);
    else planes.current.clear();
  }, []);
  const cam = useRef<Pose | null>(null);
  const loop = useRef({
    generation: 0,
    pending: null as Candidate | null,
    alternate: null as Candidate | null,
    segment: null as number | null,
    vps: initialVpsState(),
    inFlight: false,
    nextAttemptAt: 0,
    tracking: 0 as number,
    lastRelocNode: "",
    done: false,
  });

  /** Nearest route node to the camera once aligned, else the current start node. */
  const lastNode = useCallback((): string => {
    if (!arFromMap || !cam.current) return fromId;
    if (stacked) return nodes[edgeOf[loop.current.segment ?? 0] ?? 0]?.id ?? fromId;
    return nearestNode(nodes, arToMap(arFromMap, cam.current.position))?.id ?? fromId;
  }, [arFromMap, fromId, nodes, stacked, edgeOf]);

  /** User chose the photo guide (button or fallback sheet). */
  const goGuide = useCallback(
    (from: string) => {
      loop.current.done = true;
      router.replace({
        pathname: "/guide",
        params: resume
          ? { ...resume, step: String(resumeStep(resume, from)) }
          : { station: params.station ?? "", from, to: toId, ...(avoidStairs ? { noStairs: "1" } : {}) },
      });
    },
    [params.station, toId, avoidStairs, resume],
  );

  /** Ask again; once the OS stops showing the prompt, its settings page is the only way to grant it. */
  const askCamera = async () => {
    if ((await requestRequiredPermissions(["camera"])).camera) {
      setPermitted(true);
      setFallback(null);
    } else void Linking.openSettings();
  };

  // Photo-only station, bad params, or no camera -> ask the user (no auto switch).
  useEffect(() => {
    if (!station?.vpsMapId || !route) return;
    (async () => {
      const ok = (await checkPermissions(["camera"])).camera || (await requestRequiredPermissions(["camera"])).camera;
      if (ok) setPermitted(true);
      else setFallback("noCamera");
    })();
    // Runs once on mount: later reroutes must not re-ask for permission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mini-map heading: from the VPS map (Station.mapNorth) once aligned; before that, AR yaw + a compass offset taken
  // while the phone is tilted (hud.ts). An Animated value at HEADING_MS, so turning never re-renders the screen.
  const [heading] = useState(() => new Animated.Value(0)); // degrees, unwrapped
  const [headingSrc, setHeadingSrc] = useState<"map" | "compass" | null>(null);
  useEffect(() => {
    let compass: number | null = null; // rad, latest compass heading of the phone's top edge
    let offset: number | null = null;
    let smooth: number | null = null;
    let src: "map" | "compass" | null = null;
    let sub: { remove(): void } | null = null;
    let alive = true;
    void (async () => {
      try {
        // Android only starts the compass with location permission (true north needs it).
        const { granted } = await Location.requestForegroundPermissionsAsync();
        if (!granted || !alive) return;
        const s = await Location.watchHeadingAsync((h) => {
          compass = (((h.trueHeading >= 0 ? h.trueHeading : h.magHeading) * Math.PI) / 180);
        });
        if (alive) sub = s;
        else s.remove();
      } catch {
        // No compass: the rose stays as drawn until VPS alignment.
      }
    })();
    const north = station?.mapNorth;
    const id = setInterval(() => {
      const c = cam.current;
      const a = shown.current.pose;
      let h: number | null = null;
      let next: "map" | "compass" = "compass";
      if (c && a && north) {
        h = headingFromMap(c, a, north);
        next = "map";
      } else if (compass !== null) {
        const o = c ? compassOffset(c, compass) : null;
        if (o !== null) offset = smoothHeading(offset, o, 0.1);
        h = !c ? compass : offset !== null ? facingYaw(c) + offset : null;
      }
      if (h === null) return;
      smooth = smoothHeading(smooth, h, 0.25);
      heading.setValue((smooth * 180) / Math.PI);
      if (next !== src) setHeadingSrc((src = next));
    }, HEADING_MS);
    return () => {
      alive = false;
      clearInterval(id);
      sub?.remove();
    };
  }, [station, heading]);
  const [roseTurn, uprightTurn] = useMemo(
    () => [
      heading.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "-360deg"] }),
      heading.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] }),
    ],
    [heading],
  );

  const onCamera = useCallback((p: Pose) => {
    cam.current = p;
  }, []);

  const onTracking = useCallback((s: ViroTrackingState) => {
    const L = loop.current;
    L.tracking = s;
    const normal = s === ViroTrackingStateConstants.TRACKING_NORMAL;
    setTracking(normal);
    if (!normal) {
      L.pending = L.alternate = null;
      setSuggestion(null);
    }
  }, []);

  // Localization loop + off-route check, one tick every 500 ms.
  useEffect(() => {
    if (!permitted || !station?.vpsMapId || !route) return;
    const mapId = station.vpsMapId;
    const section = stacked ? searchSection(fromId, pts, edgeOf) : [];

    const localize = async (camPos: Vec3) => {
      const L = loop.current;
      const nav = navRef.current?.arSceneNavigator;
      if (!nav) return;
      const generation = L.generation;
      L.inFlight = true;
      // Keep "failed" (re-locate sheet) up between retries; only a fix or "restart here" clears it, else it flickers.
      if (!L.vps.lastFixArPos) setStatus((s) => (s === "failed" ? s : "localizing"));
      try {
        const frame = await captureFrame(nav).catch(() => ({ error: "capture_failed" }));
        if (L.done || generation !== L.generation) return;
        const arPos = "error" in frame ? camPos : frame.arPose.position;
        // Where the current alignment says the camera is (null before the first fix).
        const predicted = alignRef.current ? arToMap(alignRef.current, arPos) : null;
        const startPos = station.nodes.find((n) => n.id === fromId)?.pos;
        const confirmation = recentCandidate(L.pending ?? L.alternate, Date.now());
        const center = predicted ?? (confirmation && arToMap(confirmation, arPos));
        const prior = center
          ? { position: center, radiusM: PRIOR_TRACKING_RADIUS_M }
          : startPos && !(stacked && searchStation(L.vps.consecutiveFailures))
            ? startPrior(startPos, section, L.vps.consecutiveFailures)
            : undefined;
        let result: LocalizeResult =
          "error" in frame ? { success: false, reason: `capture: ${frame.error}` } : await localizer.localize({ ...frame, mapId, prior });
        if (L.done || generation !== L.generation) return;
        // The server has no map for this station (not deployed, or retired): retrying can never
        // succeed, so stop and offer the photo guide instead of "still looking" forever.
        if (result.reason === "unknown_map") {
          localizeLog.push(logEntry(result, false));
          setLast(result);
          L.done = true;
          setFallback("noVps");
          return;
        }
        if (L.tracking !== ViroTrackingStateConstants.TRACKING_NORMAL) return;
        if (stacked && startPos && !("error" in frame) && isAcceptable(result)) {
          const candidate = computeArFromMap(result.pose!, frame.arPose);
          const now = Date.now();
          const reason = checkZone(fromId, startPos, arPos, candidate, alignRef.current, recentCandidate(L.pending, now), section);
          const differentArea = reason === "wrong_level" || reason === "outside_start";
          const area = differentArea ? suggestedArea(result.pose!.position, nodes, pts, edgeOf) : null;
          const previous = recentCandidate(L.alternate, now);
          const consistent = area?.pos && previous && !checkZone(area.id, area.pos, arPos, candidate, null, previous,
            pts.filter((_, i) => nodes[edgeOf[i]]?.id === area.id || nodes[edgeOf[i - 1]]?.id === area.id));
          setSuggestion(consistent && area.id !== fromId ? area : null);
          L.alternate = area && area.id !== fromId ? { alignment: candidate, at: now } : null;
          L.pending = !alignRef.current && reason && reason !== "wrong_level" && reason !== "outside_start" ? { alignment: candidate, at: now } : null;
          if (reason) result = { ...result, success: false, reason };
        } else if (result.success) {
          result = { ...result, success: false, reason: "low_confidence" };
        }
        if (result.reason === "confirming") {
          localizeLog.push(logEntry(result, false));
          setLast(result);
          setStatus("localizing");
          return;
        }
        if (!recentCandidate(L.alternate, Date.now())) setSuggestion(null);
        const { state, accepted } = nextVpsState(L.vps, result, arPos, undefined, predicted);
        L.vps = state;
        localizeLog.push(logEntry(result, accepted));
        setLast(result);
        setFailures(state.consecutiveFailures);
        if (accepted && !("error" in frame)) {
          setTilt(alignmentTilt(result.pose!, frame.arPose));
          alignRef.current = computeArFromMap(result.pose!, frame.arPose);
          showAlignment(alignRef.current); // old alignment stays until here (FR-VPS-08)
          setStatus("ready");
        } else if (state.mode === "photo") {
          // FR-AR-06 (owner decision): no popup, no switch. Say so in the pill and keep trying;
          // the policy stops relocalizing in "photo" mode, so put it back in "ar" (failures stay counted).
          L.vps = { ...state, mode: "ar" };
          setStatus("failed");
        } else if (!L.vps.lastFixArPos) setStatus((s) => (s === "failed" ? s : "idle"));
      } finally {
        L.inFlight = false;
        const now = Date.now();
        L.nextAttemptAt = now + (recentCandidate(L.pending ?? L.alternate, now) ? 300 : RETRY_GAP_MS);
      }
    };

    const id = setInterval(() => {
      const L = loop.current;
      if (L.done) return;
      const c = cam.current;
      if (!c || L.tracking !== ViroTrackingStateConstants.TRACKING_NORMAL) return;

      let arrived: Node | null = null;
      if (arFromMap) {
        const ground = floorAt(c.position, planes.current.values());
        const p = arToMap(arFromMap, [c.position[0], ground.y, c.position[2]]);
        if (stacked) {
          L.segment = walkSegment(p, pts, edgeOf, L.segment);
          setSegment(L.segment);
        }
        setCamMap(p);
        setCamAr(c);
        setFloor(ground);
        if (!stacked && polylineProgress(p, pts).distance > OFF_ROUTE_M) {
          const n = nearestNode(station.nodes, p);
          if (n && n.id !== fromId && findRoute(station, n.id, toId, { avoidStairs })) return setFromId(n.id);
        }
        arrived = nodes.find((n) => n.relocalize && n.pos && n.id !== L.lastRelocNode && dist(n.pos, p) < ARRIVE_M) ?? null;
      }
      if (L.inFlight || Date.now() < L.nextAttemptAt || !shouldRelocalize(L.vps, c.position, arrived)) return;
      if (arrived) L.lastRelocNode = arrived.id;
      void localize(c.position);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [permitted, station, route, nodes, pts, fromId, toId, avoidStairs, arFromMap, localizer, stacked, edgeOf]);

  const content = useMemo(
    () => station && route && arFromMap
      ? sceneContent(station, route, fromId, arFromMap, camMap, lang, camAr?.position, floor?.y, segment)
      : EMPTY_SCENE,
    [station, route, fromId, arFromMap, camMap, lang, camAr, floor, segment],
  );
  const sceneProps: ArSceneProps = useMemo(
    () => ({ ...content, onPlane, onRemoved, onCamera }),
    [content, onPlane, onRemoved, onCamera],
  );

  // Manual restart only. Keep the sheet open until the user selects a start or closes it.
  const relocNodes = useMemo(() => station?.nodes.filter((n) => (n.relocalize || n.type === "platform" || n.id === "b_brick") && n.pos && n.id !== toId && findRoute(station, n.id, toId, { avoidStairs })) ?? [], [station, toId, avoidStairs]);
  const [relocNode, setRelocNode] = useState<string | null>(() => relocNodes[0]?.id ?? null);
  const restartHere = (start: string) => {
    const L = loop.current;
    L.generation++;
    L.pending = suggestion?.id === start && recentCandidate(L.alternate, Date.now()) ? L.alternate : null;
    L.alternate = null;
    setSuggestion(null);
    L.segment = null;
    setSegment(null);
    setLast(null);
    L.vps = initialVpsState();
    L.lastRelocNode = "";
    L.nextAttemptAt = 0;
    alignRef.current = null;
    shown.current = { pose: null, anim: shown.current.anim + 1 };
    setArFromMap(null);
    setCamMap(null);
    setCamAr(null);
    setFloor(null);
    setTilt(null);
    setFailures(0);
    setStatus("idle");
    setForceReloc(false);
    // The chosen spot becomes the route start, so the server's prior searches around it.
    if (station && start !== fromId && findRoute(station, start, toId, { avoidStairs })) setFromId(start);
  };

  // Figma 18:341 sheet, only when AR cannot run here at all. Stays until the user picks.
  const sheet = fallback && (
    <>
      <View style={s.dim} />
      <View style={[s.sheet, s.fallbackSheet, { paddingBottom: insets.bottom + 34 }]}>
        <View style={s.handle} />
        <Image source={require("../../assets/images/buddy_map.png")} style={s.mascot} contentFit="contain" />
        <Text style={s.fallbackTitle}>{lt(lang, "ar.fallback.title")}</Text>
        <Text style={s.fallbackBody}>{lt(lang, `ar.fallback.${fallback}`)}</Text>
        <View style={[s.stretch, s.buttons]}>
          <Button title={lt(lang, "ar.fallback.continue")} onPress={() => goGuide(lastNode())} />
          {fallback === "noCamera" ? (
            <Button title={lt(lang, "permission.allow")} variant="secondary" onPress={() => void askCamera()} />
          ) : null}
          <Button title={lt(lang, "ar.fallback.back")} variant="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace("/journey")} />
        </View>
      </View>
    </>
  );

  const prog = camMap ? polylineProgress(camMap, pts, segment) : polylineProgress(pts[0] ?? [0, 0, 0], pts);
  const seg = Math.min(edgeOf[prog.segment] ?? 0, Math.max((route?.length ?? 0) - 1, 0));
  const photoStep = resume ? resumeStep(resume, nodes[seg]?.id ?? fromId) : seg;
  useGuideProgress(station && route ? {
    ...(resume ?? { station: station.id, from: fromId, to: toId, noStairs: params.noStairs }),
    step: photoStep,
  } : null);

  if (!station || !route)
    return (
      <View style={s.root}>
        {sheet}
      </View>
    );

  // HUD (FR-AR-04/05/08), Figma BeGo_Screens 07_LIVE_AR_VIEW / 08_RELOCATE.
  const edge = route[seg];
  const next = nodes[seg + 1];
  const remaining = distanceToArrival(camMap, pts.at(-1), prog.remaining);
  const arrived = !!arFromMap && (route.length === 0 || seg === route.length - 1) && remaining < ARRIVE_M;
  const dest = nodes[nodes.length - 1];
  const risky = !!edge && (edge.stairs || edge.action.endsWith("_escalator"));
  // Minimal HUD (owner: keep the camera view open): one instruction card, status only when not tracking,
  // safety strip on stairs/escalators, mini-map. Tapping the card opens the photo guide; long-press = debug.
  const etaMin = Math.max(1, Math.round(route.slice(seg).reduce((sum, e) => sum + e.seconds, 0) / 60));
  const destName = dest ? tx(dest.name, lang) : "";
  const compassBottom = insets.bottom + sz.s(6);
  const statusColor = status === "ready" ? colors.success : status === "failed" ? colors.warn : colors.sky;
  // Where the next route node is relative to the camera heading, once aligned (mini-map marker).
  const target = arrived ? dest : next;
  const bearing = arFromMap && camAr && target?.pos ? bearingTo(camAr, arFromMap, target.pos) : null;
  const relocating = forceReloc;
  const reason = last?.reason ?? "";
  const statusText = relocating ? lt(lang, "ar.reloc.scanning")
    : !tracking ? lt(lang, "ar.fix.tracking")
    : reason === "confirming" ? lt(lang, "ar.fix.confirm")
    : reason === "timeout" || /^(network_error|http_)/.test(reason) ? lt(lang, "ar.fix.network")
    : reason === "wrong_level" || reason === "outside_start" ? lt(lang, "ar.fix.area")
    : failures >= 2 ? lt(lang, "ar.fix.view")
    : t(lang, `ar.status.${status}`);

  return (
    <View style={s.root}>
      {permitted && (
        <ViroARSceneNavigator
          ref={navRef}
          style={s.root}
          autofocus
          provider="none"
          initialScene={{ scene: ArScene }}
          viroAppProps={sceneProps}
          onTrackingUpdated={onTracking}
        />
      )}

      {sheet || (
        <>
          <View style={[s.actions, { top: insets.top + 4 }]}>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => router.canGoBack() ? router.back() : router.replace("/journey")}>
              <Text style={s.actionLabel}>{lt(lang, "ar.fallback.back")}</Text>
            </Pressable>
            {stacked && (
              <Pressable accessibilityRole="button" style={s.action} onPress={() => {
                if (!relocating) {
                  const here = suggestion?.id ?? lastNode();
                  setRelocNode(relocNodes.find(n => n.id === here)?.id ?? relocNodes[0]?.id ?? null);
                }
                setForceReloc(!relocating);
              }}>
                <Text style={s.actionLabel}>{lt(lang, relocating ? "ar.reloc.close" : "ar.reloc.choose")}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" style={s.action} onPress={() => goGuide(lastNode())}>
              <Text style={s.actionLabel}>{t(lang, "guide.photoMode")}</Text>
            </Pressable>
          </View>
          {arFromMap && !relocating && (arrived || (edge && next)) ? (
            <Pressable
              style={[s.instruction, { top: insets.top + 52 }]}
              onPress={() => goGuide(lastNode())}
              onLongPress={() => setDebug((d) => !d)}
              accessibilityRole="button"
              accessibilityHint={t(lang, "guide.photoMode")}
            >
              <Image
                source={require("../../assets/figma/07-live-ar/hud_tile.svg")} contentFit="fill"
                style={[s.hudTile, { transform: [{ rotate: arrived ? "0deg" : (ARROW_ROTATION[edge.action] ?? "0deg") }] }]}
              />
              <View style={s.instructionText}>
                <Text style={s.instructionTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {arrived ? t(lang, "guide.arrived", { exit: destName }) : stepSentence(lang, edge, next)}
                </Text>
                {!arrived && (
                  <Text style={s.instructionSub} numberOfLines={1}>{`${Math.round(camMap ? remaining : prog.remaining)} m · ${lt(lang, "ar.eta").replace("{min}", String(etaMin))}`}</Text>
                )}
              </View>
            </Pressable>
          ) : (
            <Pressable
              style={[s.statusPill, { top: insets.top + 52 }]}
              onPress={() => goGuide(lastNode())}
              onLongPress={() => setDebug((d) => !d)}
              accessibilityRole="button"
              accessibilityHint={t(lang, "guide.photoMode")}
            >
              <View style={[s.statusDot, { backgroundColor: statusColor }]} />
              <Text style={s.pillText} numberOfLines={1} adjustsFontSizeToFit>
                {statusText}
              </Text>
            </Pressable>
          )}

          {relocating && (
            <>
              <Image source={require("../../assets/figma/08-relocate/scan_tl.svg")} contentFit="fill" style={[s.corner, { left: sz.s(62.5), top: sz.v(185.27) }]} />
              <Image source={require("../../assets/figma/08-relocate/scan_tr.svg")} contentFit="fill" style={[s.corner, { left: sz.s(287.5), top: sz.v(185.27) }]} />
              <Image source={require("../../assets/figma/08-relocate/scan_bl.svg")} contentFit="fill" style={[s.corner, { left: sz.s(62.5), top: sz.v(416.32) }]} />
              <Image source={require("../../assets/figma/08-relocate/scan_br.svg")} contentFit="fill" style={[s.corner, { left: sz.s(287.5), top: sz.v(416.32) }]} />
            </>
          )}

          {suggestion && !relocating && !arFromMap && (
            <View style={[s.suggestion, { top: insets.top + 98 }]}>
              <Button compact variant="accent" title={`${lt(lang, "ar.fix.start")} · B${-suggestion.floor} ${shortName(suggestion.name, lang)}`}
                onPress={() => restartHere(suggestion.id)} />
            </View>
          )}
          {debug && (
            <View style={[s.debug, { top: insets.top + 160 }]}>
              <Text style={s.debugText}>
                {`v17 ${tracking ? "tracking" : "paused"} ${nodes[seg]?.id ?? fromId}\nyaw/pitch/roll Δ: ${tilt ? [tilt.yawDeg, tilt.pitchDeg, tilt.rollDeg].map(v => v.toFixed(1) + "°").join(" / ") : "-"}\nfloor Y: ${floor ? floor.y.toFixed(2) + "m " + (floor.detected ? "plane" : "estimate") : "-"}  pull: ${content.pull.toFixed(2)}m\nVPS xyz: ${last?.pose?.position.map(v => v.toFixed(1)).join(", ") ?? "-"}\nserver: ${VPS_URL || "mock"}\nlast: ${last ? (last.success ? "ok" : last.reason) : "-"}\nconfidence: ${last?.confidence ?? "-"}  inliers: ${last?.inliers ?? "-"}\nelapsedMs: ${last?.elapsedMs ?? "-"}  roundTripMs: ${last?.roundTripMs ?? "-"}\nfailures: ${failures}  attempts: ${localizeLog.length}\nT.pos: ${arFromMap ? arFromMap.position.map((x) => x.toFixed(2)).join(", ") : "-"}\nT.rot: ${arFromMap ? arFromMap.rotation.map((x) => x.toFixed(3)).join(", ") : "-"}`}
              </Text>
              <Pressable style={s.smallBtn} onPress={() => Share.share({ message: toCsv(localizeLog) })}>
                <Text style={s.smallBtnText}>CSV</Text>
              </Pressable>
            </View>
          )}

          {relocating ? (
            <View style={[s.sheet, s.relocSheet, { paddingBottom: insets.bottom + sz.v(10) }]}>
              <Text style={s.relocTitle}>{lt(lang, "ar.reloc.title")}</Text>
              <Text style={s.relocBody}>{lt(lang, "ar.reloc.body")}</Text>
              {relocNodes.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chipScroll} contentContainerStyle={s.chips}>
                  {relocNodes.map((n) => {
                    const on = n.id === relocNode;
                    return (
                      <Pressable
                        key={n.id}
                        onPress={() => setRelocNode(n.id)}
                        style={[s.chip, on ? s.chipOn : s.chipOff]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Text style={[s.chipText, on && s.chipTextOn]} numberOfLines={1}>
                          {stacked ? `B${-n.floor} · ${shortName(n.name, lang)}` : shortName(n.name, lang)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              <View style={s.relocBtn}>
                <Button compact title={lt(lang, "ar.reloc.restart")} variant="accent" onPress={() => restartHere(relocNode ?? lastNode())} />
              </View>
            </View>
          ) : arrived ? (
            <View style={[s.bottom, { paddingBottom: insets.bottom + 16 }]}>
              <Button
                title={lt(lang, "ar.finish")}
                onPress={() =>
                  router.replace({
                    pathname: "/arrived",
                    params: resume ? { station: resume.station, from: resume.from, to: resume.to } : { station: params.station ?? "", from: params.from ?? fromId, to: toId },
                  })
                }
              />
            </View>
          ) : (
            <>
              {risky && (
                <View style={[s.safety, { bottom: compassBottom + sz.s(DISC_R * 2 * COMPASS_ASPECT + 8) }]} accessibilityRole="alert">
                  <View style={s.safetyDot}>
                    <Image source={require("../../assets/icons/esc-navy.svg")} contentFit="fill" style={s.icon16} />
                  </View>
                  <Text style={s.safetyText}>{t(lang, "safety.noScreen")}</Text>
                </View>
              )}
              {/* Mini-map (Figma 252:10332…): you in the middle, the next route node on the ring at its real bearing. */}
              <View
                style={[s.radar, { bottom: compassBottom - sz.s(DISC_R * (1 - COMPASS_ASPECT)) }]}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <View style={[s.disc, ring(DISC_R)]} />
                {RING_R.map((r) => (
                  <View key={r} style={[s.ring, ring(r)]} />
                ))}
                {/* Compass rose: turns against the heading so N points north; "you" and the view cone stay up. */}
                <Animated.View style={[s.rose, headingSrc === "compass" && s.roseDim, { transform: [{ rotate: roseTurn }] }]}>
                  <View style={s.roseH} />
                  <View style={s.roseV} />
                  {[-45, 45].map((deg) => (
                    <View key={deg} style={[s.tick, { transform: [{ rotate: `${deg}deg` }, { translateY: -TICK_R }] }]} />
                  ))}
                  {(["N", "E", "S", "W"] as const).map((l, i) => (
                    <Animated.Text
                      key={l}
                      style={[l === "N" ? s.compassN : s.compassWE, s.letter, { transform: [{ rotate: `${i * 90}deg` }, { translateY: -LETTER_R }, { rotate: `${-i * 90}deg` }, { rotate: uprightTurn }, { scaleY: 1 / COMPASS_ASPECT }] }]}
                    >
                      {l}
                    </Animated.Text>
                  ))}
                </Animated.View>
                {bearing !== null && (
                  <Image
                    source={require("../../assets/figma/07-live-ar/radar_target.svg")} contentFit="fill"
                    style={[s.target, { transform: [{ translateX: Math.sin(bearing) * MARKER_R }, { translateY: -Math.cos(bearing) * MARKER_R }, { scaleY: 1 / COMPASS_ASPECT }] }]}
                  />
                )}
                <Image source={require("../../assets/figma/07-live-ar/nav_me.svg")} contentFit="fill" style={s.me} />
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

// arrow-up icon rotated per action; actions without an entry point ahead.
const ARROW_ROTATION: Partial<Record<EdgeAction, string>> = {
  turn_left: "-90deg",
  turn_right: "90deg",
  down_escalator: "180deg",
  down_stairs: "180deg",
};
// Mini-map geometry from the frame (radar_bg.svg is 362.5 × 180): "you" centre and the marker ring radius.
// Project the rotating compass onto an ellipse. Counter-scale its icons and upright labels.
const COMPASS_ASPECT = 0.44;
const DISC_R = 362.5 / 2;
const ME_C = { x: DISC_R, y: DISC_R };
const MARKER_R = sz.s(93);
// Compass rose (Figma cross lines 252:10336/10337, ticks 252:10338/10339, letters N/W/E): radius, tick and letter rings.
const ROSE_R = 108.5;
const TICK_R = sz.s(89);
const LETTER_R = sz.s(92);
const HEADING_MS = 50;
// Range rings centred on the user.
const RING_R = [94, 64, 34];
const ring = (r: number) => ({ left: sz.s(ME_C.x - r), top: sz.s(ME_C.y - r), width: sz.s(2 * r), height: sz.s(2 * r), borderRadius: sz.s(r) });

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  actions: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
  action: { minHeight: 44, paddingHorizontal: 10, borderRadius: 22, backgroundColor: colors.surface, justifyContent: "center" },
  actionLabel: { ...sz.f(13, "bold"), color: colors.text },
  instruction: {
    position: "absolute",
    left: sz.s(16),
    right: sz.s(16),
    height: sz.v(63.5),
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: sz.s(14),
    paddingRight: sz.s(16),
    gap: sz.s(10),
    borderRadius: sz.s(24),
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.85)",
    backgroundImage: "linear-gradient(to bottom, rgba(255,255,255,0.93), rgba(248,250,252,0.85))",
  },
  hudTile: { width: sz.s(36), height: sz.s(36) },
  instructionText: { flex: 1 },
  instructionTitle: { ...sz.f(16, "bold"), color: colors.text },
  instructionSub: { ...sz.f(11), color: colors.sub, marginTop: sz.v(4.8) },
  statusPill: {
    position: "absolute",
    alignSelf: "center",
    width: sz.s(233),
    height: sz.v(34.7),
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: sz.s(17.5),
    paddingRight: sz.s(16),
    borderRadius: radius.pill,
    borderWidth: 0.8,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundImage: "linear-gradient(to bottom, rgba(30,41,59,0.94), rgba(9,13,22,0.88))",
  },
  statusDot: { width: sz.s(9), height: sz.s(9), borderRadius: sz.s(4.5) },
  pillText: { ...sz.f(12, "bold"), flex: 1, textAlign: "center", color: colors.surface, marginRight: sz.s(9) },
  corner: { position: "absolute", width: sz.s(43), height: sz.s(43.1) },
  suggestion: { position: "absolute", left: 16, right: 16 },
  debug: { position: "absolute", left: 16, right: 16, padding: 10, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.8)" },
  debugText: { color: "#7CFC00", fontFamily: "monospace", fontSize: 12 },
  smallBtn: { minHeight: 44, minWidth: 88, alignSelf: "flex-end", borderRadius: 8, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginTop: 6 },
  smallBtnText: { color: "#000", fontSize: 17, fontWeight: "700" },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 14,
    paddingTop: 18,
    paddingHorizontal: 20,
    borderTopLeftRadius: sz.s(38),
    borderTopRightRadius: sz.s(38),
    backgroundColor: colors.surface,
  },
  relocSheet: { gap: 0, paddingTop: sz.v(27.9), paddingHorizontal: sz.s(28) },
  relocTitle: { ...sz.f(21, "bold"), color: colors.text },
  relocBody: { ...sz.f(12), color: colors.sub, marginTop: sz.v(5.8) },
  chipScroll: { marginHorizontal: -sz.s(28), marginTop: sz.v(16.4), flexGrow: 0 },
  chips: { gap: sz.s(8), paddingHorizontal: sz.s(28) },
  chip: { height: sz.v(30.8), maxWidth: sz.s(220), paddingHorizontal: sz.s(21), borderRadius: radius.pill, justifyContent: "center" },
  chipOn: { backgroundColor: colors.primarySoft },
  chipOff: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  chipText: { ...sz.f(11.5, "bold"), color: colors.body },
  chipTextOn: { color: colors.primary },
  relocBtn: { marginTop: sz.v(17.3) },
  // Floating over the camera instead of a white panel.
  bottom: { position: "absolute", left: 16, right: 16, bottom: 0 },
  radar: { position: "absolute", left: sz.s(15.25), width: sz.s(2 * DISC_R), height: sz.s(2 * DISC_R), transform: [{ scaleY: COMPASS_ASPECT }] },
  compassN: { ...sz.f(10, "bold"), color: colors.sub, position: "absolute" },
  compassWE: { ...sz.f(9, "bold"), color: colors.muted, position: "absolute" },
  rose: { position: "absolute", left: sz.s(ME_C.x - ROSE_R), top: sz.s(ME_C.y - ROSE_R), width: sz.s(2 * ROSE_R), height: sz.s(2 * ROSE_R) },
  roseDim: { opacity: 0.6 },
  roseH: { position: "absolute", left: 0, right: 0, top: sz.s(ROSE_R) - 0.6, height: 1.2, backgroundColor: colors.border },
  roseV: { position: "absolute", top: 0, bottom: 0, left: sz.s(ROSE_R) - 0.6, width: 1.2, backgroundColor: colors.border },
  tick: { position: "absolute", left: sz.s(ROSE_R) - 0.75, top: sz.s(ROSE_R - 4.2), width: 1.5, height: sz.s(8.4), borderRadius: 1, backgroundColor: colors.borderStrong },
  letter: { left: sz.s(ROSE_R - 8), top: sz.s(ROSE_R - 7), width: sz.s(16), textAlign: "center" },
  disc: {
    position: "absolute",
    opacity: 0.8,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    backgroundImage: "radial-gradient(circle, #EFF6FF 0%, #F8FAFC 58%, #FFFFFF 100%)",
  },
  ring: { position: "absolute", borderWidth: 1.2, borderColor: colors.border },
  target: { position: "absolute", left: sz.s(ME_C.x - 11.75), top: sz.s(ME_C.y - 11.8), width: sz.s(23.5), height: sz.s(23.6) },
  me: { position: "absolute", transform: [{ scaleY: 1 / COMPASS_ASPECT }], left: sz.s(ME_C.x - 22.75), top: sz.s(ME_C.y - 22.8), width: sz.s(45.5), height: sz.s(45.6) },
  safety: {
    position: "absolute",
    left: sz.s(24),
    right: sz.s(24),
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.amberSoft,
    borderRadius: sz.s(14),
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  safetyDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.yellow, alignItems: "center", justifyContent: "center" },
  safetyText: { ...sz.f(12, "medium"), flex: 1, color: colors.text },
  stretch: { alignSelf: "stretch" },
  dim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.text, opacity: 0.5 },
  fallbackSheet: { paddingTop: 24, alignItems: "center" },
  buttons: { gap: 10 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  mascot: { width: 130, height: 150 },
  fallbackTitle: { ...sz.f(21, "bold"), color: colors.text, textAlign: "center" },
  fallbackBody: { ...sz.f(14), color: colors.sub, textAlign: "center" },
  icon16: { width: 16, height: 16 },
});
