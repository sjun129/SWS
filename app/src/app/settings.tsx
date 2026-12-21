import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, tx, UI_LANGS, type UiLang } from "../core/i18n/index.ts";
import { stations, trips } from "../data/index.ts";
import { arTarget } from "../features/ar/handoff.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { BrandBar } from "../ui/BrandBar.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TabBar } from "../ui/TabBar.tsx";
import { LANG_CODE, LANG_LABEL, lt, type LocalKey } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "10_SETTINGS" (254:10676).
// zh-Hans and ja have no strings yet (see detectLang), so the UI falls back to English.
const NO_STRINGS_YET: readonly UiLang[] = ["zh-Hans", "ja"];

// Stations with indoor data bundled in the app (every transfer and exit station of a trip).
const packStations = [...new Set(trips.flatMap((tr) => tr.legs.flatMap((l) => (l.kind === "ride" ? [] : [l.stationId]))))];

export default function SettingsScreen() {
  const { lang, setLang } = useLang();
  const { trip } = useTrip();
  const [langOpen, setLangOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // ponytail: local state only, nothing reads these yet. Lift into a settings context when guide/AR screens consume them.
  const [photoFirst, setPhotoFirst] = useState(false);
  const [lift, setLift] = useState(true);
  const [vibrate, setVibrate] = useState(true);

  // Preview targets for screens that normally need a camera state: the trip's exit leg.
  const exitLeg = trip.legs.find((l) => l.kind === "exit");
  const exitParams = exitLeg?.kind === "exit" ? { station: exitLeg.stationId, from: exitLeg.fromNodeId, to: exitLeg.exitNodeId } : null;
  const ar = exitParams ? arTarget(stations[exitParams.station], exitParams.from, exitParams.to) : null;
  const more: { label: string; onPress: () => void }[] = [
    { label: lt(lang, "ticket.navTitle"), onPress: () => router.push("/ticket") },
    { label: t(lang, "video.v1"), onPress: () => router.push("/video/v1") },
    { label: t(lang, "video.v2"), onPress: () => router.push("/video/v2") },
    ...(exitParams
      ? [
          { label: lt(lang, "settings.previewMode"), onPress: () => router.push({ pathname: "/permission", params: { ...exitParams, preview: "1" } }) },
        ]
      : []),
    // Live AR before any VPS fix: the mini-map turns with the compass here (no map needed).
    ...(ar ? [{ label: lt(lang, "settings.previewAr"), onPress: () => router.push({ pathname: "/ar", params: { station: ar.station, from: ar.from, to: ar.to } }) }] : []),
    ...(ar ? [{ label: lt(lang, "settings.previewReloc"), onPress: () => router.push({ pathname: "/ar", params: { station: ar.station, from: ar.from, to: ar.to, reloc: "1" } }) }] : []),
    // Team demo entry: real VPS + AR on the S06 6F campus corridor.
    { label: lt(lang, "settings.campusDemo"), onPress: () => router.push({ pathname: "/permission", params: { station: "s06", from: "s06_start", to: "s06_end" } }) },
    // Seomyeon demo route A on map seomyeon3-b1 (data/seomyeon3-demo-a.json, B1 only).
    { label: lt(lang, "settings.seomyeonDemoA"), onPress: () => router.push({ pathname: "/permission", params: { station: "seomyeon3a", from: "a_l1_concourse", to: "a_lotte" } }) },
    // Seomyeon route B on map seomyeon3-full-all (data/seomyeon3-demo-b.json): the main flow's AR, from the Line 2 platform.
    { label: lt(lang, "settings.seomyeonDemoB"), onPress: () => router.push({ pathname: "/permission", params: { station: "seomyeon3b", from: "b_l2_platform", to: "b_lotte" } }) },
  ];

  return (
    <Screen header={<><BrandBar padded /><NavHeader back={false} title={lt(lang, "settings.title")} /></>} tabBar={<TabBar active="settings" />}>
      <View style={[styles.card, styles.langCard]}>
        <Pressable style={styles.langRow} onPress={() => setLangOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: langOpen }}>
          <Image source={require("../../assets/figma/10-settings/globe_tile.svg")} contentFit="fill" style={styles.tile} />
          <View style={styles.rowText}>
            <Text style={styles.langTitle}>{lt(lang, "settings.lang")}</Text>
            <Text style={styles.langSub} numberOfLines={1}>
              {lt(lang, "settings.langSub").replace("{lang}", LANG_LABEL[lang])}
            </Text>
          </View>
          <Text style={styles.link}>{`${LANG_CODE[lang]} ›`}</Text>
        </Pressable>
        {langOpen &&
          UI_LANGS.map((l) => {
            const on = l === lang;
            return (
              <Pressable key={l} style={[styles.langItem, styles.divider]} onPress={() => setLang(l)} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                <View style={styles.rowText}>
                  <Text style={on ? styles.langNameOn : styles.langName}>{LANG_LABEL[l]}</Text>
                  {NO_STRINGS_YET.includes(l) ? <Text style={styles.rowSub}>{lt(lang, "settings.comingSoon")}</Text> : null}
                </View>
                <View style={[styles.radio, on && styles.radioOn]} />
              </Pressable>
            );
          })}
      </View>

      <Text style={[styles.section, { marginTop: v(17.8) }]}>{lt(lang, "settings.indoor")}</Text>
      <View style={[styles.card, styles.group]}>
        <Pressable style={[styles.row, { height: v(69.3), paddingTop: v(3.5) }]} onPress={() => setPhotoFirst((x) => !x)} accessibilityRole="button">
          <RowText title="settings.defaultMode" sub="settings.defaultModeSub" />
          <View style={styles.pill}>
            <Text style={styles.pillText}>{lt(lang, photoFirst ? "settings.modePhoto" : "settings.modeAr")}</Text>
          </View>
        </Pressable>
        <ToggleRow title="settings.lift" sub="settings.liftSub" value={lift} onChange={setLift} />
        <ToggleRow title="settings.vibrate" sub="settings.vibrateSub" value={vibrate} onChange={setVibrate} />
      </View>

      <Text style={[styles.section, { marginTop: v(19.7) }]}>{lt(lang, "settings.offline")}</Text>
      <View style={[styles.card, styles.packCard]}>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle}>{lt(lang, "settings.pack")}</Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {packStations.map((id) => tx(stations[id].name, lang)).join(" · ")}
          </Text>
        </View>
        {/* Station data ships inside the app, so it is always available offline. */}
        <View style={styles.saved}>
          <Text style={styles.savedText}>{lt(lang, "settings.saved")}</Text>
        </View>
      </View>

      {/* Not in the design: entries moved off the main screens, kept collapsed here. */}
      <View style={[styles.card, styles.moreCard]}>
        <Pressable style={styles.moreRow} onPress={() => setMoreOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: moreOpen }}>
          <Text style={styles.moreTitle}>{lt(lang, "settings.more")}</Text>
          <Text style={styles.moreChevron}>{moreOpen ? "˄" : "˅"}</Text>
        </Pressable>
        {moreOpen &&
          more.map((m) => (
            <Pressable key={m.label} style={[styles.moreRow, styles.divider]} onPress={m.onPress} accessibilityRole="button">
              <Text style={styles.moreItem}>{m.label}</Text>
              <Text style={styles.moreChevron}>›</Text>
            </Pressable>
          ))}
      </View>
    </Screen>
  );
}

function RowText({ title, sub }: { title: LocalKey; sub: LocalKey }) {
  const { lang } = useLang();
  return (
    <View style={styles.rowText}>
      <Text style={styles.rowTitle}>{lt(lang, title)}</Text>
      <Text style={styles.rowSub}>{lt(lang, sub)}</Text>
    </View>
  );
}

function ToggleRow({ title, sub, value, onChange }: { title: LocalKey; sub: LocalKey; value: boolean; onChange: (x: boolean) => void }) {
  const { lang } = useLang();
  return (
    <Pressable
      style={[styles.row, styles.divider, { height: v(65.5) }]}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={lt(lang, title)}
      accessibilityState={{ checked: value }}
    >
      <RowText title={title} sub={sub} />
      {/* Figma toggle (254:10553/10554): 46×25 track, 20pt knob 3pt from the edge. */}
      <View style={[styles.track, !value && styles.trackOff]}>
        <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: s(24), backgroundColor: colors.surface },
  langCard: { marginTop: v(18.3) },
  langRow: { flexDirection: "row", alignItems: "center", height: v(84.7), paddingLeft: s(20), paddingRight: s(20), gap: s(14) },
  tile: { width: s(44), height: s(44) },
  langTitle: { ...f(15, "bold"), color: colors.text },
  langSub: { ...f(12), color: colors.sub, marginTop: v(5.8) },
  link: { ...f(12, "bold"), color: colors.primary },
  langItem: { flexDirection: "row", alignItems: "center", minHeight: v(52), marginHorizontal: s(22) },
  langName: { ...f(15), color: colors.text },
  langNameOn: { ...f(15, "bold"), color: colors.text },
  radio: { width: s(20), height: s(20), borderRadius: s(10), borderWidth: 1.5, borderColor: colors.borderStrong },
  radioOn: { borderWidth: s(6), borderColor: colors.primary },

  section: { ...f(11.5, "bold"), color: colors.sub, marginLeft: s(8) },
  group: { marginTop: v(9.2), paddingHorizontal: s(22) },
  row: { flexDirection: "row", alignItems: "center" },
  divider: { borderTopWidth: 1, borderTopColor: "#f1f5f9" },
  rowText: { flex: 1 },
  rowTitle: { ...f(14.5, "bold"), color: colors.text },
  rowSub: { ...f(11.5), color: colors.sub, marginTop: v(3.9) },
  pill: { width: s(72), height: v(25), borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  pillText: { ...f(11, "bold"), color: colors.primary },
  track: { width: s(46), height: v(25), borderRadius: radius.pill, backgroundColor: colors.primary, justifyContent: "center" },
  trackOff: { backgroundColor: colors.borderStrong },
  knob: { position: "absolute", width: s(20), height: s(20), borderRadius: s(10), backgroundColor: colors.surface },
  knobOn: { right: s(3) },
  knobOff: { left: s(3) },

  packCard: { flexDirection: "row", alignItems: "center", height: v(88.6), marginTop: v(9.2), paddingLeft: s(22), paddingRight: s(21) },
  saved: { width: s(64), height: v(27), borderRadius: radius.pill, backgroundColor: colors.successSoft, alignItems: "center", justifyContent: "center" },
  savedText: { ...f(11, "bold"), color: colors.successText },

  moreCard: { marginTop: v(24), paddingHorizontal: s(22) },
  moreRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: v(48) },
  moreTitle: { ...f(12, "bold"), color: colors.sub },
  moreItem: { ...f(13.5, "medium"), color: colors.text },
  moreChevron: { ...f(14, "bold"), color: colors.muted },
});
