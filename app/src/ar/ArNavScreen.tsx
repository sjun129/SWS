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
  type ViroTrackingState,
} from "@reactvision/react-viro";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image } from "expo-image";
import { Linking, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArScene, type ArSceneProps } from "./ArScene.tsx";
import { captureFrame } from "./capture.ts";
import { VPS_URL, makeLocalizer } from "./config.ts";
import { mockStartPose, sceneContent } from "./content.ts";
import { localizeLog, logEntry, toCsv } from "./log.ts";
import { dist, nearestNode, polylineProgress, routeNodes, routePoints } from "./route.ts";
import { arToMap, computeArFromMap, poseLerp } from "../core/geo/align.ts";
import { stepSentence, t, tx } from "../core/i18n/index.ts";
import { findRoute } from "../core/route/astar.ts";
import type { EdgeAction, Node, Pose, Vec3 } from "../core/types.ts";
import type { LocalizeResult } from "../core/vps/localizer.ts";
import { initialVpsState, nextVpsState, shouldRelocalize } from "../core/vps/policy.ts";
import { stations } from "../data/index.ts";
import { useLang } from "../state/lang.tsx";
import { setStatusBarStyle } from "expo-status-bar";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { lt } from "../ui/strings.ts";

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
const PRIOR_START_RADIUS_M = 25;
const PRIOR_TRACKING_RADIUS_M = 15;
const EMPTY_SCENE = { path: [], arrows: [], labels: [] };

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
  const params = useLocalSearchParams<{ station?: string; from?: string; to?: string; noStairs?: string }>();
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
  const [camMap, setCamMap] = useState<Vec3 | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [fallback, setFallback] = useState<Fallback | null>(null);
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
  const cam = useRef<Pose | null>(null);
  const loop = useRef({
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
    return nearestNode(nodes, arToMap(arFromMap, cam.current.position))?.id ?? fromId;
  }, [arFromMap, fromId, nodes]);

  /** User chose the photo guide (button or fallback sheet). */
  const goGuide = useCallback(
    (from: string) => {
      loop.current.done = true;
      router.replace({
        pathname: "/guide",
        params: { station: params.station ?? "", from, to: toId, ...(avoidStairs ? { noStairs: "1" } : {}) },
      });
    },
    [params.station, toId, avoidStairs],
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
    if (!station?.vpsMapId || !route) return setFallback("noVps");
    (async () => {
      const ok = (await checkPermissions(["camera"])).camera || (await requestRequiredPermissions(["camera"])).camera;
      if (ok) setPermitted(true);
      else setFallback("noCamera");
    })();
    // Runs once on mount: later reroutes must not re-ask for permission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onCamera = useCallback((p: Pose) => {
    cam.current = p;
  }, []);

  const onTracking = useCallback((s: ViroTrackingState) => {
    const L = loop.current;
    L.tracking = s;
  }, []);

  // Localization loop + off-route check, one tick every 500 ms.
  useEffect(() => {
    if (!permitted || !station?.vpsMapId || !route) return;
    const mapId = station.vpsMapId;

    const localize = async (camPos: Vec3) => {
      const L = loop.current;
      const nav = navRef.current?.arSceneNavigator;
      if (!nav) return;
      L.inFlight = true;
      if (!L.vps.lastFixArPos) setStatus("localizing");
      try {
        const frame = await captureFrame(nav);
        const arPos = "error" in frame ? camPos : frame.arPose.position;
        // Where the current alignment says the camera is (null before the first fix).
        const predicted = alignRef.current ? arToMap(alignRef.current, arPos) : null;
        const startPos = station.nodes.find((n) => n.id === fromId)?.pos;
        const prior = predicted
          ? { position: predicted, radiusM: PRIOR_TRACKING_RADIUS_M }
          : startPos
            ? { position: startPos, radiusM: PRIOR_START_RADIUS_M }
            : undefined;
        const result: LocalizeResult =
          "error" in frame ? { success: false, reason: `capture: ${frame.error}` } : await localizer.localize({ ...frame, mapId, prior });
        if (L.done) return;
        // The server has no map for this station (e.g. seomyeon-v1 not deployed yet): retrying can never
        // succeed, so stop and offer the photo guide instead of "still looking" forever.
        if (result.reason === "unknown_map") {
          localizeLog.push(logEntry(result, false));
          setLast(result);
          L.done = true;
          setFallback("noVps");
          return;
        }
        const { state, accepted } = nextVpsState(L.vps, result, arPos, undefined, predicted);
        L.vps = state;
        localizeLog.push(logEntry(result, accepted));
        setLast(result);
        setFailures(state.consecutiveFailures);
        if (accepted && !("error" in frame)) {
          alignRef.current = computeArFromMap(result.pose!, frame.arPose);
          showAlignment(alignRef.current); // old alignment stays until here (FR-VPS-08)
          setStatus("ready");
        } else if (state.mode === "photo") {
          // FR-AR-06 (owner decision): no popup, no switch. Say so in the pill and keep trying;
          // the policy stops relocalizing in "photo" mode, so put it back in "ar" (failures stay counted).
          L.vps = { ...state, mode: "ar" };
          setStatus("failed");
        } else if (!L.vps.lastFixArPos) setStatus("idle");
      } finally {
        L.inFlight = false;
        L.nextAttemptAt = Date.now() + RETRY_GAP_MS;
      }
    };

    const id = setInterval(() => {
      const L = loop.current;
      if (L.done) return;
      const c = cam.current;
      if (!c || L.tracking !== ViroTrackingStateConstants.TRACKING_NORMAL) return;

      let arrived: Node | null = null;
      if (arFromMap) {
        const p = arToMap(arFromMap, c.position);
        setCamMap(p);
        if (polylineProgress(p, pts).distance > OFF_ROUTE_M) {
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
  }, [permitted, station, route, nodes, pts, fromId, toId, avoidStairs, arFromMap, localizer]);

  const sceneProps: ArSceneProps = useMemo(
    () => ({
      ...(station && route && arFromMap ? sceneContent(station, route, fromId, arFromMap, camMap, lang) : EMPTY_SCENE),
      onCamera,
    }),
    [station, route, fromId, arFromMap, camMap, lang, onCamera],
  );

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
          <Button title={lt(lang, "ar.fallback.continue")} chevron onPress={() => goGuide(lastNode())} />
          {fallback === "noCamera" ? (
            <Button title={lt(lang, "permission.allow")} variant="secondary" onPress={() => void askCamera()} />
          ) : (
            <Button title={lt(lang, "ar.fallback.back")} variant="secondary" onPress={() => router.back()} />
          )}
        </View>
      </View>
    </>
  );

  if (!station || !route)
    return (
      <View style={s.root}>
        {sheet}
      </View>
    );

  // HUD (FR-AR-04/05/08)
  const prog = camMap ? polylineProgress(camMap, pts) : polylineProgress(pts[0] ?? [0, 0, 0], pts);
  const seg = Math.min(edgeOf[prog.segment] ?? 0, Math.max(route.length - 1, 0));
  const edge = route[seg];
  const next = nodes[seg + 1];
  const arrived = !!arFromMap && (route.length === 0 || (seg === route.length - 1 && prog.remaining < ARRIVE_M));
  const dest = nodes[nodes.length - 1];
  const risky = !!edge && (edge.stairs || edge.action.endsWith("_escalator"));
  // Minimal HUD (owner: keep the camera view open): one instruction card, status only when not tracking,
  // safety strip on stairs/escalators, one floating button. ETA from the edges' walk times.
  const etaMin = Math.max(1, Math.round(route.slice(seg).reduce((sum, e) => sum + e.seconds, 0) / 60));
  const destName = dest ? tx(dest.name, lang) : "";
  const statusColor = status === "ready" ? colors.teal : status === "failed" ? colors.warn : YELLOW;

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
          <View style={[s.topBar, { top: insets.top + 5 }]}>
            {/* Long-press toggles the developer debug panel. */}
            <Pressable
              style={s.circleBtn}
              onPress={() => router.back()}
              onLongPress={() => setDebug((d) => !d)}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Image source={require("../../assets/icons/chevron-left-white.svg")} style={s.icon21} />
            </Pressable>
            {status !== "ready" && (
              <View style={s.statusPill} accessibilityRole="text">
                <View style={[s.statusDot, { backgroundColor: statusColor }]} />
                <Text style={s.pillText} numberOfLines={1}>
                  {t(lang, `ar.status.${status}`)}
                </Text>
              </View>
            )}
          </View>

          <View style={[s.instruction, { top: insets.top + 60 }]}>
            {arrived && dest ? (
              <Text style={s.instructionTitle}>{t(lang, "guide.arrived", { exit: destName })}</Text>
            ) : (
              edge &&
              next && (
                <>
                  <Image
                    source={require("../../assets/icons/arrow-up-white.svg")}
                    style={[s.icon28, { transform: [{ rotate: ARROW_ROTATION[edge.action] ?? "0deg" }] }]}
                  />
                  <View style={s.instructionText}>
                    <Text style={s.instructionTitle}>{stepSentence(lang, edge, next)}</Text>
                    <Text style={s.instructionSub}>
                      {`${Math.round(prog.remaining)} m · ${lt(lang, "ar.eta").replace("{min}", String(etaMin))}`}
                    </Text>
                  </View>
                </>
              )
            )}
          </View>

          {debug && (
            <View style={[s.debug, { top: insets.top + 160 }]}>
              <Text style={s.debugText}>
                {`server: ${VPS_URL || "mock"}\nlast: ${last ? (last.success ? "ok" : last.reason) : "-"}\nconfidence: ${last?.confidence ?? "-"}  inliers: ${last?.inliers ?? "-"}\nelapsedMs: ${last?.elapsedMs ?? "-"}  roundTripMs: ${last?.roundTripMs ?? "-"}\nfailures: ${failures}  attempts: ${localizeLog.length}\nT.pos: ${arFromMap ? arFromMap.position.map((v) => v.toFixed(2)).join(", ") : "-"}\nT.rot: ${arFromMap ? arFromMap.rotation.map((v) => v.toFixed(3)).join(", ") : "-"}`}
              </Text>
              <Pressable style={s.smallBtn} onPress={() => Share.share({ message: toCsv(localizeLog) })}>
                <Text style={s.smallBtnText}>CSV</Text>
              </Pressable>
            </View>
          )}

          <View style={[s.bottom, { paddingBottom: insets.bottom + 16 }]}>
            {risky && (
              <View style={s.safety} accessibilityRole="alert">
                <View style={s.safetyDot}>
                  <Image source={require("../../assets/icons/esc-navy.svg")} style={s.icon16} />
                </View>
                <Text style={s.safetyText}>{t(lang, "safety.noScreen")}</Text>
              </View>
            )}
            {arrived ? (
              <Button
                title={lt(lang, "ar.finish")}
                onPress={() =>
                  router.replace({ pathname: "/arrived", params: { station: params.station ?? "", from: params.from ?? fromId, to: toId } })
                }
              />
            ) : (
              <Pressable style={s.photoBtn} onPress={() => goGuide(lastNode())} accessibilityRole="button">
                <Text style={s.photoBtnText}>{t(lang, "guide.photoMode")}</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

const YELLOW = "#ffc531";
// arrow-up icon rotated per action; actions without an entry point ahead.
const ARROW_ROTATION: Partial<Record<EdgeAction, string>> = {
  turn_left: "-90deg",
  turn_right: "90deg",
  down_escalator: "180deg",
  down_stairs: "180deg",
};
const GLASS = "rgba(19,35,91,0.55)";
const SHADOW = "0px 6px 20px rgba(43,64,140,0.25)";

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  topBar: { position: "absolute", left: 16, right: 16, height: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  circleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: GLASS, alignItems: "center", justifyContent: "center" },
  statusPill: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(19,35,91,0.65)",
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { flexShrink: 1, color: colors.surface, fontSize: 13, fontWeight: "700" },
  instruction: {
    position: "absolute",
    alignSelf: "center",
    maxWidth: "92%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: "rgba(44,80,224,0.92)",
    boxShadow: "0px 6px 20px rgba(43,64,140,0.3)",
  },
  instructionText: { flexShrink: 1, gap: 2 },
  instructionTitle: { flexShrink: 1, color: colors.surface, fontSize: 18, lineHeight: 24, fontWeight: "700" },
  instructionSub: { color: colors.primarySoft, fontSize: 13 },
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
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.surface,
  },
  // Floating over the camera instead of a white panel.
  bottom: { position: "absolute", left: 16, right: 16, bottom: 0, gap: 10, alignItems: "center" },
  photoBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: SHADOW,
  },
  photoBtnText: { color: colors.primary, fontSize: 15, fontWeight: "700" },
  safety: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff6d9", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  safetyDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: YELLOW, alignItems: "center", justifyContent: "center" },
  safetyText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "500" },
  stretch: { alignSelf: "stretch" },
  dim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.navy, opacity: 0.5 },
  fallbackSheet: { paddingTop: 24, alignItems: "center" },
  buttons: { gap: 10 },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border },
  mascot: { width: 130, height: 150 },
  fallbackTitle: { color: colors.navy, fontSize: 21, lineHeight: 28, fontWeight: "700", textAlign: "center" },
  fallbackBody: { color: colors.sub, fontSize: 14, lineHeight: 21, textAlign: "center" },
  icon16: { width: 16, height: 16 },
  icon21: { width: 20.8, height: 20.8 },
  icon28: { width: 28, height: 28 },
});
