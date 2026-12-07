import { Image as SvgImage } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { findRoute } from "../core/route/astar.ts";
import { stepSentence, t, tx } from "../core/i18n/index.ts";
import type { Edge, EdgeAction } from "../core/types.ts";
import { stations } from "../data/index.ts";
import { useLang } from "../state/lang.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt } from "../ui/strings.ts";

// The composited arrow points up; turns and descents rotate it. Other actions keep "ahead".
const ARROW_ROTATION: Partial<Record<EdgeAction, string>> = {
  turn_left: "-90deg",
  turn_right: "90deg",
  down_escalator: "180deg",
  down_stairs: "180deg",
};

// Figma 18:125 "07 Photo guide".
export default function GuideScreen() {
  const { lang } = useLang();
  const params = useLocalSearchParams<{ station: string; from: string; to: string; noStairs?: string; step?: string }>();
  const station = stations[params.station];
  const avoidStairs = params.noStairs === "1";
  const header = <NavHeader title={t(lang, "guide.photoMode")} />;

  if (!station) return <ErrorScreen header={header} message="Unknown station" />;

  const route = findRoute(station, params.from, params.to, { avoidStairs });
  const normalRoute = avoidStairs ? findRoute(station, params.from, params.to) : route;

  if (!route && !normalRoute) return <ErrorScreen header={header} message="No route found" />;

  const usedRoute = route ?? normalRoute!;
  const fellBackFromNoStairs = !route && !!normalRoute;

  const total = usedRoute.length;
  const step = Math.min(Math.max(Number(params.step ?? 0), 0), total);
  const nodes = new Map(station.nodes.map((n) => [n.id, n]));

  function setStep(next: number) {
    router.setParams({ step: String(next) });
  }

  const banner = fellBackFromNoStairs ? (
    <Text style={styles.banner}>{lt(lang, "guide.noStairsUnavailable")}</Text>
  ) : null;

  if (step >= total) {
    const exitNode = nodes.get(params.to);
    const currentNodeId = params.to;
    return (
      <Screen header={header}>
        {banner}
        <Text style={styles.arrivedTitle}>
          {t(lang, "guide.arrived", { exit: exitNode ? tx(exitNode.name, lang) : params.to })}
        </Text>
        {station.vpsMapId && (
          <Button
            title={t(lang, "guide.backToAr")}
            variant="secondary"
            onPress={() => router.push({ pathname: "/ar", params: { ...params, from: currentNodeId } })}
          />
        )}
      </Screen>
    );
  }

  const edge = usedRoute[step];
  const toNode = nodes.get(edge.to);
  const fromNode = nodes.get(params.from);
  const destNode = nodes.get(params.to);
  const showSafety = edge.stairs || edge.action === "up_escalator" || edge.action === "down_escalator";
  const currentNodeId = edge.from;
  const isLast = step === total - 1;
  const koName = toNode?.name.ko;

  function next() {
    if (isLast) {
      router.replace({ pathname: "/arrived", params: { station: params.station, from: params.from, to: params.to } });
    } else setStep(step + 1);
  }

  return (
    <Screen
      header={header}
      footer={
        <View style={styles.footerRow}>
          <View style={styles.footerButton}>
            <Button title={t(lang, "common.previous")} variant="secondary" disabled={step === 0} onPress={() => setStep(step - 1)} />
          </View>
          <View style={styles.footerButton}>
            <Button title={t(lang, "common.next")} chevron onPress={next} />
          </View>
        </View>
      }
    >
      {banner}
      <View style={styles.topRow}>
        <View style={styles.topText}>
          <Text style={styles.station}>
            {tx(station.name, lang)}
            {station.name.ko && lang !== "ko" ? ` (${station.name.ko})` : ""}
          </Text>
          {fromNode && destNode && (
            <Text style={styles.routeTitle} numberOfLines={1}>
              {`${tx(fromNode.name, lang)} → ${tx(destNode.name, lang)}`}
            </Text>
          )}
        </View>
        <Text style={styles.stepLabel}>{t(lang, "guide.step", { step: step + 1, total })}</Text>
      </View>

      <View style={styles.progress}>
        {usedRoute.map((_, i) => (
          <View key={i} style={[styles.bar, i <= step && styles.barDone]} />
        ))}
      </View>

      <View style={styles.photoBox}>
        <StepPhoto key={edge.photo} photo={edge.photo} lang={lang} />
        <SvgImage
          source={require("../../assets/icons/composited-arrow.svg")}
          style={[styles.arrow, { transform: [{ rotate: ARROW_ROTATION[edge.action] ?? "0deg" }] }]}
        />
        <View style={styles.counter}>
          <Text style={styles.counterText}>{`${step + 1} / ${total}`}</Text>
        </View>
      </View>

      <View style={styles.sentenceBox}>
        <Text style={styles.sentence}>{toNode ? stepSentence(lang, edge, toNode) : ""}</Text>
        {toNode && koName && koName !== tx(toNode.name, lang) && <Text style={styles.sentenceKo}>{koName}</Text>}
      </View>

      {showSafety && (
        <View style={styles.safety} accessibilityRole="alert">
          <View style={styles.safetyDot}>
            <SvgImage source={require("../../assets/icons/esc-navy.svg")} style={styles.safetyIcon} />
          </View>
          <Text style={styles.safetyText}>{t(lang, "safety.noScreen")}</Text>
        </View>
      )}

      {station.vpsMapId && (
        <Button
          title={t(lang, "guide.backToAr")}
          variant="soft"
          onPress={() => router.push({ pathname: "/ar", params: { ...params, from: currentNodeId } })}
        />
      )}
    </Screen>
  );
}

function StepPhoto({ photo, lang }: { photo: Edge["photo"]; lang: ReturnType<typeof useLang>["lang"] }) {
  const [failed, setFailed] = useState(false);

  // Data paths like "photos/seomyeon/e01.jpg" aren't loadable URIs; Android shows a blank image without firing onError.
  if (failed || !/^(https?|file|data):/.test(photo ?? "")) {
    return (
      <View style={styles.photoPlaceholder}>
        <Text style={styles.placeholderText}>{lt(lang, "guide.placeholderPhoto")}</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: photo }}
      style={StyleSheet.absoluteFill}
      resizeMode="cover"
      onError={() => setFailed(true)}
      accessibilityIgnoresInvertColors
    />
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
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  topText: { flexShrink: 1 },
  station: { fontSize: 13, fontWeight: "700", color: colors.teal },
  routeTitle: { fontSize: 17, fontWeight: "700", color: colors.navy },
  stepLabel: { fontSize: 13, fontWeight: "700", color: colors.sub },
  progress: { flexDirection: "row", gap: 6 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border },
  barDone: { backgroundColor: colors.primary },
  photoBox: { height: 300, borderRadius: 22, overflow: "hidden", backgroundColor: colors.surface, alignItems: "center", justifyContent: "flex-end" },
  photoPlaceholder: {
    position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    // Top-aligned so the direction arrow (bottom of the photo box) doesn't cover the text.
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 20,
    paddingHorizontal: 12,
  },
  placeholderText: { color: colors.muted, fontSize: 13, textAlign: "center" },
  arrow: { width: 120, height: 140, marginBottom: 30 },
  counter: { position: "absolute", top: 14, right: 14, backgroundColor: colors.navy, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  counterText: { fontSize: 13, fontWeight: "700", color: colors.surface },
  sentenceBox: { gap: 6, alignItems: "center" },
  sentence: { fontSize: 21, lineHeight: 28, fontWeight: "700", color: colors.navy, textAlign: "center" },
  sentenceKo: { fontSize: 14, color: colors.sub, textAlign: "center" },
  safety: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff6d9", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  safetyDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#ffc531", alignItems: "center", justifyContent: "center" },
  safetyIcon: { width: 15.6, height: 15.6 },
  safetyText: { flex: 1, fontSize: 13, fontWeight: "500", color: colors.text },
  banner: { fontSize: 14, color: colors.warn, textAlign: "center", backgroundColor: colors.warnSoft, padding: 10, borderRadius: 8 },
  arrivedTitle: { fontSize: 24, fontWeight: "800", color: colors.teal, textAlign: "center", marginTop: 40 },
  footerRow: { flexDirection: "row", gap: 10 },
  footerButton: { flex: 1 },
});
