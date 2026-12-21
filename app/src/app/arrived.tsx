import { useEffect } from "react";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { findRoute } from "../core/route/astar.ts";
import { tx } from "../core/i18n/index.ts";
import { stations } from "../data/index.ts";
import { exitFor } from "../features/places/match.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { lt, ltf } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "09_ARRIVED" (254:10677). Params match /guide: { station, from, to }; `to` is normally an exit node.
// The photo is the design's exit photo (stations carry no exit photos yet); its pin and label are drawn over it.
export default function ArrivedScreen() {
  const { lang } = useLang();
  const insets = useSafeAreaInsets();
  const { station: stationId, from, to } = useLocalSearchParams<{ station: string; from: string; to: string }>();
  const station = stations[stationId];
  const node = station?.nodes.find((n) => n.id === to);
  const { destination: chosen } = useTrip();
  // The picked destination if this is its exit, else a data destination guided to this exit.
  const fromData = to === "exit7" && stationId === "seomyeon" ? undefined : station?.destinations.find((d) => exitFor(station, d).exitNodeId === to);
  const destName = chosen?.stationId === stationId && chosen.exitNodeId === to ? chosen.name : fromData ? tx(fromData.name, lang) : null;
  const { trip, setActiveGuide } = useTrip();
  useEffect(() => setActiveGuide(null), [setActiveGuide]);
  const route = station ? findRoute(station, from, to) : null;

  // Whole-trip time when this station ends a known trip, otherwise the in-station walk.
  const minutes = trip ? trip.legs.reduce((sum, leg) => sum + leg.minutes, 0) : Math.ceil((route ?? []).reduce((sum, e) => sum + e.seconds, 0) / 60);
  const transfers = trip?.legs.filter((l) => l.kind === "transfer").length ?? 0;
  const nodeName = node ? tx(node.name, lang) : to;
  const store = to === "lotte_entrance" || to === "a_lotte" || to === "b_lotte";
  const place = store ? nodeName : station ? ltf(lang, "place.stationExit", { station: tx(station.name, lang), exit: nodeName }) : nodeName;
  const exitNo = to?.match(/^exit(\d+)/)?.[1];
  const summary = [ltf(lang, "unit.min", { minutes }), ltf(lang, "route.transfers", { n: transfers }), ltf(lang, "arrived.steps", { n: route?.length ?? 0 })].join(" · ");
  const newDestination = () => {
    router.dismissAll();
    router.push("/destinations");
  };

  return (
    <View style={styles.root}>
      {/* Light status-bar icons over the photo. */}
      <StatusBar style="light" />
      <Image source={store ? require("../../assets/figma/02-destination/lotte_dept.jpg") : require("../../assets/figma/09-arrived/exit_stairs.jpg")} style={styles.photo} contentFit={store ? "cover" : "fill"} />

      {exitNo ? (
        <>
          <View style={styles.herePill}>
            <Text style={styles.hereText}>{`EXIT ${exitNo} · HERE`}</Text>
          </View>
          <View style={styles.pin}>
            <Image source={require("../../assets/figma/09-arrived/exit_pin.svg")} contentFit="fill" style={StyleSheet.absoluteFill} />
            <Text style={styles.pinText}>{exitNo}</Text>
          </View>
        </>
      ) : null}

      <View style={[styles.topBar, { top: insets.top + v(13.5) }]}>
        <Pressable onPress={() => router.dismissTo("/")} hitSlop={12} accessibilityRole="button" accessibilityLabel="Home">
          <Image source={require("../../assets/figma/09-arrived/back_white.svg")} contentFit="fill" style={styles.arrowIcon} />
        </Pressable>
        <View style={styles.exitBadge}>
          <Text style={styles.exitBadgeText}>{store ? "B1" : exitNo ?? "·"}</Text>
        </View>
        <Text style={styles.topTitle} numberOfLines={1}>
          {place}
        </Text>
        <Pressable onPress={newDestination} hitSlop={12} accessibilityRole="button" accessibilityLabel={lt(lang, "arrived.newDest")}>
          <Image source={require("../../assets/figma/09-arrived/arrow_right_white.svg")} contentFit="fill" style={styles.arrowIcon} />
        </Pressable>
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + v(10) }]}>
        <View style={styles.titleRow}>
          <Image source={require("../../assets/figma/09-arrived/check_done.svg")} contentFit="fill" style={styles.check} />
          <View style={styles.flex}>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {ltf(lang, "arrived.title", { place })}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {summary}
            </Text>
          </View>
        </View>

        <View style={styles.chips}>
          {!store && destName && (
            <View style={styles.chip}>
              <Text style={styles.chipText} numberOfLines={1}>
                {destName}
              </Text>
            </View>
          )}
          <View style={[styles.chip, styles.chipBlue]}>
            <Text style={[styles.chipText, { color: colors.primary }]}>{lt(lang, store ? "arrived.store" : "arrived.done")}</Text>
          </View>
        </View>

        <View style={styles.button}>
          <Button compact title={lt(lang, "arrived.newDest")} onPress={newDestination} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text },
  flex: { flex: 1 },
  photo: { position: "absolute", left: 0, top: 0, width: s(393), height: v(820.23) },

  herePill: {
    position: "absolute",
    left: s(117),
    top: v(339.84),
    width: s(159),
    height: v(34.66),
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  hereText: { ...f(12, "bold"), color: colors.text },
  pin: { position: "absolute", left: s(179), top: v(393.03), width: s(35), height: s(55.2), alignItems: "center" },
  pinText: { ...f(13, "bold"), color: colors.surface, marginTop: v(8.2) },

  topBar: {
    position: "absolute",
    left: s(36),
    right: s(36),
    height: v(44.3),
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: s(16),
    borderRadius: s(14),
    borderWidth: 0.8,
    borderColor: "rgba(255,255,255,0.22)",
    backgroundImage: "linear-gradient(to bottom, rgba(30,41,59,0.94), rgba(9,13,22,0.88))",
  },
  arrowIcon: { width: s(11.6), height: s(9.7) },
  exitBadge: { width: s(24), height: s(24), borderRadius: s(12), backgroundColor: colors.yellow, alignItems: "center", justifyContent: "center", marginLeft: s(7) },
  exitBadgeText: { ...f(11, "bold"), color: colors.text },
  topTitle: { ...f(14, "bold"), flex: 1, color: colors.surface, textAlign: "center", marginRight: s(31) },

  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: v(24),
    paddingHorizontal: s(28),
    borderTopLeftRadius: s(38),
    borderTopRightRadius: s(38),
    backgroundColor: colors.surface,
  },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: s(10) },
  check: { width: s(32), height: s(32), marginTop: v(6.8) },
  title: { ...f(21, "bold"), color: colors.text },
  sub: { ...f(12), color: colors.sub, marginTop: v(3.9) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: s(8), marginTop: v(14.4) },
  chip: {
    height: v(25),
    paddingHorizontal: s(10),
    borderRadius: radius.pill,
    borderWidth: 0.8,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    justifyContent: "center",
  },
  chipBlue: { borderColor: colors.primarySoft, backgroundColor: colors.primarySoft, paddingHorizontal: s(20) },
  chipText: { ...f(11, "bold"), color: colors.body },
  button: { marginTop: v(15.4) },
});
