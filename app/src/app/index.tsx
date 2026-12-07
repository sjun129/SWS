import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, tx, type UiLang } from "../core/i18n/index.ts";
import type { Station, Trip } from "../core/types.ts";
import { stations } from "../data/index.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { Screen } from "../ui/Screen.tsx";
import { TabBar } from "../ui/TabBar.tsx";
import { lt } from "../ui/strings.ts";

// Figma "01 Home" (16:2).
const LANG_CHIP: Record<UiLang, string> = { en: "EN", ko: "한국어", "zh-Hant": "繁中", "zh-Hans": "简中", ja: "日本語" };

const seomyeon = stations.seomyeon;
const exitLegOf = (trip: Trip) => trip.legs.find((l) => l.kind === "exit");

/** Same entry as trip.tsx "Guide me" on the exit leg: AR (via permission) when the station has a VPS map. */
function guideToExit(trip: Trip, ar: boolean) {
  const exitLeg = exitLegOf(trip);
  if (exitLeg?.kind !== "exit") return;
  const params = { station: exitLeg.stationId, from: exitLeg.fromNodeId, to: exitLeg.exitNodeId };
  router.push({ pathname: ar && stations[exitLeg.stationId].vpsMapId ? "/permission" : "/guide", params });
}

const LINE_COLOR: Record<string, string> = { BGL: colors.lrt, "1": colors.line1, "2": colors.line2 };
const lineLabel = (lang: UiLang, line: string) => (line === "BGL" ? lt(lang, "home.lightRail") : lt(lang, "journey.line").replace("{line}", line));

/**
 * Props for a label whose line breaks are authored with "\n" in the string: each line stays on one line and
 * shrinks slightly instead of wrapping, because Android has no word-based break for Hangul (iOS: hangul-word).
 */
const authoredLines = (label: string) =>
  ({ numberOfLines: label.split("\n").length, adjustsFontSizeToFit: true, minimumFontScale: 0.75, lineBreakStrategyIOS: "hangul-word" }) as const;

/** Korean original shown under a name (FR-LANG-03); omitted when the UI itself is Korean. */
const koOriginal = (text: Station["name"], lang: UiLang) => (lang === "ko" ? undefined : tx(text, "ko"));

const exitName = (trip: Trip, lang: UiLang) => {
  const exitLeg = exitLegOf(trip);
  const node = exitLeg?.kind === "exit" ? stations[exitLeg.stationId].nodes.find((n) => n.id === exitLeg.exitNodeId) : undefined;
  return node ? tx(node.name, lang) : "";
};

export default function IndexScreen() {
  const { lang } = useLang();
  const { trip, trips, setOriginId } = useTrip();
  const [picking, setPicking] = useState(false);
  const transferWarning = trip.legs.some((l) => l.kind === "transfer" && l.warnings.includes("transfer_outside_gates"));

  const header = (
    <View style={styles.header}>
      <View style={styles.brand}>
        <Image source={require("../../assets/images/app_icon.png")} style={styles.logo} />
        <Image
          source={require("../../assets/images/wordmark.png")}
          style={styles.wordmark}
          contentFit="contain"
          accessibilityRole="header"
          accessibilityLabel={t(lang, "app.title")}
        />
      </View>
      <Pressable
        style={styles.langChip}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t(lang, "lang.select")}
        onPress={() => router.push("/settings")}
      >
        <Text style={styles.langChipText}>{LANG_CHIP[lang]}</Text>
        <Image source={require("../../assets/icons/chevron-down-navy.svg")} style={styles.icon16} />
      </Pressable>
    </View>
  );

  return (
    <Screen header={header} tabBar={<TabBar active="home" />}>
      <View style={styles.body}>
        <View style={styles.hero}>
          <Image source={require("../../assets/images/busan.jpg")} style={styles.heroBg} contentFit="cover" />
          <View style={styles.heroFade} />
          <Image source={require("../../assets/images/buddy_wave.png")} style={styles.mascot} contentFit="contain" />
          <Text style={styles.headline} {...authoredLines(lt(lang, "home.headline"))}>
            {lt(lang, "home.headline")}
          </Text>
          <Text style={styles.heroSub}>{lt(lang, "home.sub")}</Text>
        </View>

        <View style={[styles.card, styles.fromTo]}>
          <View style={styles.row12}>
            <View style={styles.places}>
              <Pressable onPress={() => setPicking((p) => !p)} accessibilityRole="button" accessibilityState={{ expanded: picking }}>
                <Place dot={colors.primary} label={lt(lang, "home.from")} value={tx(trip.origin, lang)} />
              </Pressable>
              {picking &&
                trips.map((o) => (
                  <Pressable
                    key={o.id}
                    style={({ pressed }) => [styles.originRow, o.id === trip.id && styles.originRowOn, pressed && styles.pressed]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: o.id === trip.id }}
                    onPress={() => {
                      setOriginId(o.originId);
                      setPicking(false);
                    }}
                  >
                    <Text style={[styles.originText, o.id === trip.id && styles.originTextOn]}>{tx(o.origin, lang)}</Text>
                  </Pressable>
                ))}
              <View style={styles.divider} />
              <Place
                dot={colors.teal}
                label={lt(lang, "home.to")}
                value={lang === "ko" ? tx(seomyeon.name, lang) : `${tx(seomyeon.name, lang)} (${tx(seomyeon.name, "ko")})`}
              />
            </View>
          </View>
          <Button title={lt(lang, "home.planJourney")} chevron onPress={() => router.push("/destinations")} />
        </View>

        <Pressable style={({ pressed }) => [styles.card, styles.route, pressed && styles.pressed]} onPress={() => router.push("/trip")}>
          <View style={styles.stepper}>
            {trip.legs.flatMap((leg, i) => {
              if (leg.kind === "ride") return [<Stop key={i} color={LINE_COLOR[leg.line] ?? colors.primary} label={lineLabel(lang, leg.line)} />, <View key={`t${i}`} style={styles.track} />];
              if (leg.kind === "transfer") {
                const st = stations[leg.stationId];
                return [<Stop key={i} color={colors.teal} label={tx(st.name, lang)} ko={koOriginal(st.name, lang)} />, <View key={`t${i}`} style={styles.track} />];
              }
              return [<Stop key={i} color={colors.primary} label={tx(stations[leg.stationId].name, lang)} ko={koOriginal(stations[leg.stationId].name, lang)} pin />];
            })}
          </View>
          {transferWarning && (
            <View style={styles.warning}>
              <Image source={require("../../assets/icons/alert-warn.svg")} style={styles.icon18} />
              <Text style={styles.warningText}>{lt(lang, "home.transferOutside")}</Text>
            </View>
          )}
        </Pressable>

        <View style={styles.row12}>
          <QuickLink
            icon={require("../../assets/images/icon3d_ticket.png")}
            label={lt(lang, "home.ticketGuide")}
            onPress={() => router.push("/ticket")}
          />
          <QuickLink
            icon={require("../../assets/images/icon3d_navigation.png")}
            label={lt(lang, "home.stationGuide")}
            onPress={() => guideToExit(trip, false)}
          />
        </View>

        <Pressable style={({ pressed }) => [styles.card, styles.navCard, pressed && styles.pressed]} onPress={() => guideToExit(trip, true)}>
          <Image source={require("../../assets/images/photo_ar_gates.jpg")} style={styles.navPhoto} contentFit="cover" />
          <View style={styles.navFade} />
          <View style={styles.navBadge}>
            <Text style={styles.navBadgeText}>↑ {exitName(trip, lang)}</Text>
          </View>
          <Text style={styles.navTitle} {...authoredLines(lt(lang, "home.navigateInside"))}>
            {lt(lang, "home.navigateInside")}
          </Text>
          <Text style={styles.navSub}>{lt(lang, "home.navigateSub")}</Text>
        </Pressable>

        {/* Not in the Figma screen; kept so the videos and the team demo stay reachable. */}
        <View style={styles.extras}>
          <Button title={t(lang, "video.v1")} variant="soft" onPress={() => router.push("/video/v1")} />
          <Button title={t(lang, "video.v2")} variant="soft" onPress={() => router.push("/video/v2")} />
          {/* Team demo entry (not localized on purpose): real VPS + AR on the S06 6F campus corridor. */}
          <Button
            title="Campus AR demo (S06 6F corridor)"
            variant="secondary"
            onPress={() => router.push({ pathname: "/permission", params: { station: "s06", from: "s06_start", to: "s06_end" } })}
          />
        </View>
      </View>
    </Screen>
  );
}

function Place({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <View style={styles.place}>
      <View style={[styles.dot32, { backgroundColor: dot }]}>
        <Image source={require("../../assets/icons/pin-white.svg")} style={{ width: 16.64, height: 16.64 }} />
      </View>
      <View style={styles.placeText}>
        <Text style={styles.placeLabel}>{label}</Text>
        <Text style={styles.placeValue} numberOfLines={2}>{value}</Text>
      </View>
    </View>
  );
}

function Stop({ color, label, ko, pin }: { color: string; label: string; ko?: string; pin?: boolean }) {
  return (
    <View style={styles.stop}>
      <View style={[styles.dot36, { backgroundColor: color }]}>
        <Image
          source={pin ? require("../../assets/icons/pin-white.svg") : require("../../assets/icons/train-white.svg")}
          style={{ width: 18.72, height: 18.72 }}
        />
      </View>
      <Text style={styles.stopLabel}>{label}</Text>
      {ko ? <Text style={styles.stopKo}>({ko})</Text> : null}
    </View>
  );
}

function QuickLink({ icon, label, onPress }: { icon: number; label: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.card, styles.quick, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button">
      {/* Figma v2: 3D icon (40px) instead of a line icon in a coloured dot. */}
      <Image source={icon} style={styles.icon3d} />
      <Text style={styles.quickText} numberOfLines={2}>
        {label}
      </Text>
      <Image source={require("../../assets/icons/chevron-right-sub.svg")} style={styles.icon20} />
    </Pressable>
  );
}

const shadow = "0px 6px 20px 0px rgba(43,64,140,0.08)";

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 8 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  // Figma v2: app icon 38px + wordmark 26px tall (source 499x160).
  logo: { width: 38, height: 38 },
  wordmark: { width: 81, height: 26 },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 38,
    borderRadius: 20,
    backgroundColor: colors.surface,
    boxShadow: shadow,
  },
  langChipText: { fontSize: 15, fontWeight: "700", color: colors.navy },
  icon16: { width: 16, height: 16 },
  icon18: { width: 18, height: 18 },
  icon20: { width: 20, height: 20 },

  // Screen pads 16 / gaps 16; the design uses 20 / 14.
  body: { marginHorizontal: 4, marginTop: -8, gap: 14 },

  hero: { height: 170, marginHorizontal: -20, paddingHorizontal: 20 },
  heroBg: { position: "absolute", top: 0, left: 0, right: 0, height: 184 },
  heroFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 184,
    backgroundImage:
      "linear-gradient(to right, rgba(243,246,253,0.92) 0%, rgba(243,246,253,0.55) 45%, rgba(243,246,253,0) 70%)",
  },
  mascot: { position: "absolute", right: 26, top: 38, width: 128, height: 128 },
  // marginRight keeps the headline clear of the mascot (right 26 + width 128 - hero padding 20).
  headline: { marginTop: 22, marginRight: 134, fontSize: 32, lineHeight: 38, fontWeight: "900", color: colors.navy },
  // Follows the headline (any line count) instead of a fixed top, so the two stay together.
  heroSub: { marginTop: 8, marginRight: 134, fontSize: 15, lineHeight: 21, color: colors.sub },

  card: { backgroundColor: colors.surface, borderRadius: 20, boxShadow: shadow },
  pressed: { opacity: 0.8 },
  fromTo: { padding: 18, gap: 16 },
  row12: { flexDirection: "row", alignItems: "center", gap: 12 },
  places: { flex: 1, gap: 12 },
  place: { flexDirection: "row", alignItems: "center", gap: 14 },
  placeText: { flexShrink: 1, gap: 2 },
  placeLabel: { fontSize: 13, color: colors.muted },
  placeValue: { fontSize: 17, fontWeight: "500", color: colors.text },
  divider: { height: 1, backgroundColor: colors.border },
  dot32: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  dot36: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  originRow: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, marginLeft: 44, borderRadius: 12 },
  originRowOn: { backgroundColor: colors.primarySoft },
  originText: { fontSize: 15, color: colors.text },
  originTextOn: { fontWeight: "700", color: colors.primary },

  route: { padding: 18, gap: 14 },
  stepper: { flexDirection: "row", alignItems: "flex-start" },
  stop: { alignItems: "center", gap: 6 },
  stopLabel: { fontSize: 13, fontWeight: "700", color: colors.text, textAlign: "center" },
  stopKo: { fontSize: 11, color: colors.sub, textAlign: "center", marginTop: -4 },
  track: { flex: 1, height: 3, borderRadius: 2, marginTop: 17, backgroundColor: colors.border },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.warnSoft,
  },
  warningText: { fontSize: 15, fontWeight: "700", color: colors.warn },

  // Tighter than Figma's 390pt frame so "Station guide" doesn't break mid-word on 360dp phones.
  quick: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 16 },
  icon3d: { width: 40, height: 40 },
  quickText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: "700", color: colors.text },

  navCard: { height: 120, overflow: "hidden", padding: 18, justifyContent: "space-between" },
  navPhoto: { position: "absolute", top: 0, right: 0, bottom: 0, width: 190 },
  navFade: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 70,
    width: 120,
    backgroundImage: "linear-gradient(to right, #ffffff, rgba(255,255,255,0))",
  },
  navBadge: { position: "absolute", top: 12, right: 12, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.primary },
  navBadgeText: { fontSize: 13, fontWeight: "700", color: colors.surface },
  navTitle: { fontSize: 19, lineHeight: 24, fontWeight: "700", color: colors.navy },
  navSub: { fontSize: 12, color: colors.sub },

  extras: { gap: 10, marginTop: 6 },
});
