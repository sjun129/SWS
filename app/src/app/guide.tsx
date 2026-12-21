import { Image as SvgImage } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { findRoute } from "../core/route/astar.ts";
import { stepSentence, t, tx } from "../core/i18n/index.ts";
import type { Edge, EdgeAction } from "../core/types.ts";
import { stations } from "../data/index.ts";
import { arParams, arStartAt, arTarget } from "../features/ar/handoff.ts";
import { useGuideProgress } from "../state/trip.tsx";
import { useLang } from "../state/lang.tsx";
import { Button } from "../ui/Button.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt, ltf } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// The arrow points up; turns and descents rotate it. Other actions keep "ahead".
const ARROW_ROTATION: Partial<Record<EdgeAction, string>> = {
  turn_left: "-90deg",
  turn_right: "90deg",
  down_escalator: "180deg",
  down_stairs: "180deg",
};
// Shown until the station's step photos are bundled (data paths like "photos/seomyeon/e01.jpg" aren't loadable).
const DESIGN_PHOTO = require("../../assets/figma/06-photo-guide/step_corridor.jpg");

// Figma BeGo_Screens "06_PHOTO_GUIDE" (254:10680).
export default function GuideScreen() {
  const { lang } = useLang();
  const params = useLocalSearchParams<{ station: string; from: string; to: string; noStairs?: string; step?: string }>();
  const station = stations[params.station];
  const avoidStairs = params.noStairs === "1";

  const route = station && findRoute(station, params.from, params.to, { avoidStairs });
  const normalRoute = station && avoidStairs && !route ? findRoute(station, params.from, params.to) : route;
  const usedRoute = route ?? normalRoute;
  const total = usedRoute?.length ?? 0;
  const step = Math.min(Math.max(parseInt(params.step ?? "0", 10) || 0, 0), total);
  useGuideProgress(usedRoute ? { ...params, step } : null);

  if (!station) return <ErrorScreen header={<NavHeader center title={t(lang, "guide.photoMode")} />} message="Unknown station" />;

  if (!usedRoute) return <ErrorScreen header={<NavHeader center title={t(lang, "guide.photoMode")} />} message="No route found" />;
  const fellBackFromNoStairs = !route && !!normalRoute;
  const nodes = new Map(station.nodes.map((n) => [n.id, n]));

  function setStep(next: number) {
    router.setParams({ step: String(next) });
  }

  // Live AR for this route (its own VPS map, or a map-aligned route for it: see features/ar/handoff.ts).
  const ar = arTarget(station, params.from, params.to, avoidStairs);
  const toAr = (from: string) => {
    const start = ar?.station === station.id ? from : arStartAt(station.id, from);
    if (!ar || !start || start === ar.to) return undefined;
    return (
      <Pressable
        style={styles.arPill}
        hitSlop={8}
        accessibilityRole="button"
        onPress={() => router.push({ pathname: "/ar", params: arParams({ ...ar, from: start }, params) })}
      >
        <Text style={styles.arPillText}>{lt(lang, "guide.switchAr")}</Text>
      </Pressable>
    );
  };

  const banner = fellBackFromNoStairs ? <Text style={styles.banner}>{lt(lang, "guide.noStairsUnavailable")}</Text> : null;

  if (step >= total) {
    const exitNode = nodes.get(params.to);
    return (
      <Screen header={<NavHeader center title={t(lang, "guide.photoMode")} right={toAr(params.to)} />}>
        {banner}
        <Text style={styles.arrivedTitle}>{t(lang, "guide.arrived", { exit: exitNode ? tx(exitNode.name, lang) : params.to })}</Text>
      </Screen>
    );
  }

  const edge = usedRoute[step];
  const toNode = nodes.get(edge.to);
  const risky = edge.stairs || edge.action === "up_escalator" || edge.action === "down_escalator";
  const isLast = step === total - 1;
  const fromNode = nodes.get(edge.from);
  const sub = fromNode && toNode ? `${tx(fromNode.name, lang)} → ${tx(toNode.name, lang)}` : "";
  const eta = lt(lang, "ar.eta").replace("{min}", String(Math.max(1, Math.round(edge.seconds / 60))));

  function next() {
    if (isLast) router.replace({ pathname: "/arrived", params: { station: params.station, from: params.from, to: params.to } });
    else setStep(step + 1);
  }

  return (
    <Screen
      header={
        <>
          <NavHeader center title={ltf(lang, "guide.headerStep", { step: step + 1, total })} right={toAr(edge.from)} />
          <View style={styles.progress}>
            {usedRoute.map((_, i) => (
              <View key={i} style={[styles.bar, i <= step && styles.barDone]} />
            ))}
          </View>
        </>
      }
      footer={
        <View style={styles.footerRow}>
          <View style={styles.prev}>
            <Button title={t(lang, "common.previous")} variant="secondary" disabled={step === 0} onPress={() => setStep(step - 1)} />
          </View>
          <View style={styles.flex}>
            <Button title={isLast ? lt(lang, "ar.finish") : lt(lang, "guide.nextPoint")} onPress={next} />
          </View>
        </View>
      }
    >
      {banner}
      <View style={styles.photoBox}>
        <StepPhoto key={edge.photo} photo={edge.photo} />
        {toNode && (
          <View style={styles.checkpoint}>
            <View style={styles.yellowDot} />
            <Text style={styles.checkpointText} numberOfLines={1}>
              {`${lt(lang, "guide.checkpoint")} · ${tx(toNode.name, lang)}`}
            </Text>
          </View>
        )}
        <SvgImage
          source={require("../../assets/figma/06-photo-guide/arrow_btn.svg")} contentFit="fill"
          style={[styles.arrow, { transform: [{ rotate: ARROW_ROTATION[edge.action] ?? "0deg" }] }]}
        />
      </View>

      <View style={styles.card}>
        <View style={styles.stepTag}>
          <Text style={styles.stepTagText}>{`STEP ${String(step + 1).padStart(2, "0")}`}</Text>
        </View>
        <Text style={styles.sentence} numberOfLines={2}>
          {toNode ? stepSentence(lang, edge, toNode) : ""}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
        <Text style={risky ? styles.safety : styles.hint} numberOfLines={1} accessibilityRole={risky ? "alert" : undefined}>
          {`● ${risky ? t(lang, "safety.noScreen") : eta}`}
        </Text>
      </View>
    </Screen>
  );
}

function StepPhoto({ photo }: { photo: Edge["photo"] }) {
  const [failed, setFailed] = useState(false);
  const loadable = !failed && /^(https?|file|data):/.test(photo ?? "");
  return (
    <SvgImage source={loadable ? { uri: photo } : DESIGN_PHOTO} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailed(true)} />
  );
}

function ErrorScreen({ header, message }: { header: ReactNode; message: string }) {
  return (
    <Screen header={header}>
      <Text style={styles.arrivedTitle}>{message}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  arPill: { width: s(63), height: v(25), borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  arPillText: { ...f(11, "bold"), color: colors.primary },
  progress: { flexDirection: "row", gap: s(7), paddingHorizontal: s(24), marginTop: v(14.8) },
  bar: { flex: 1, height: v(3.85), borderRadius: s(2), backgroundColor: colors.borderStrong },
  barDone: { backgroundColor: colors.primary },

  photoBox: {
    height: v(439),
    marginTop: v(17.3),
    borderRadius: s(24),
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.text,
    backgroundColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkpoint: {
    position: "absolute",
    top: v(19.25),
    left: s(20),
    maxWidth: "88%",
    height: v(28.9),
    flexDirection: "row",
    alignItems: "center",
    gap: s(7),
    paddingLeft: s(13),
    paddingRight: s(16),
    borderRadius: radius.pill,
    borderWidth: 0.8,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundImage: "linear-gradient(to bottom, rgba(30,41,59,0.94), rgba(9,13,22,0.88))",
  },
  yellowDot: { width: s(8), height: s(8), borderRadius: s(4), backgroundColor: colors.yellow },
  checkpointText: { ...f(11, "bold"), flexShrink: 1, color: colors.surface },
  arrow: { width: s(54.5), height: s(54.6), marginTop: v(28) },

  card: { minHeight: v(130.9), marginTop: v(15.4), borderRadius: s(24), backgroundColor: colors.surface, paddingHorizontal: s(20), paddingTop: v(17.3), paddingBottom: v(14) },
  stepTag: { alignSelf: "flex-start", height: v(21.2), paddingHorizontal: s(9), borderRadius: radius.pill, backgroundColor: colors.primarySoft, justifyContent: "center" },
  stepTagText: { ...f(10.5, "bold"), color: colors.primary },
  sentence: { ...f(17, "bold"), color: colors.text, marginTop: v(8.7) },
  sub: { ...f(12), color: colors.sub, marginTop: v(5.8) },
  hint: { ...f(11, "bold"), color: colors.successText, marginTop: v(13.5) },
  safety: { ...f(11, "bold"), color: colors.warn, marginTop: v(13.5) },

  banner: { ...f(13), color: colors.warn, textAlign: "center", backgroundColor: colors.warnSoft, padding: s(10), borderRadius: s(8), marginTop: v(10) },
  arrivedTitle: { ...f(24, "bold"), color: colors.successText, textAlign: "center", marginTop: v(40) },
  footerRow: { flexDirection: "row", gap: s(12) },
  prev: { width: s(104) },
});
