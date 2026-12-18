import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { tx } from "../core/i18n/index.ts";
import { findRoute } from "../core/route/astar.ts";
import { stations } from "../data/index.ts";
import { arParams, arTarget } from "../features/ar/handoff.ts";
import { useLang } from "../state/lang.tsx";
import { Button } from "../ui/Button.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt, ltf } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "05_GUIDE_MODE" (254:10417): live AR vs photo steps, before the AR screen asks for the camera
// itself (FR-LANG-04). Route params pass through to /ar or /guide. `preview=1` shows it even with the camera granted.
export default function PermissionScreen() {
  const { lang } = useLang();
  const { preview, ...params } = useLocalSearchParams<{ station: string; from: string; to: string; noStairs?: string; preview?: string }>();
  // Where "live AR" goes: the AR route for this trip (may be a map-aligned route, features/ar/handoff.ts), else photos.
  const arRoute = () => {
    const st = stations[params.station];
    const ar = st ? arTarget(st, params.from, params.to, params.noStairs === "1") : null;
    return ar ? { pathname: "/ar" as const, params: arParams(ar, params) } : { pathname: "/guide" as const, params };
  };
  const [mode, setMode] = useState<"ar" | "photo">("ar");
  // Only ask before the first camera permission: if it's already granted, go straight to AR
  // (the user already chose AR). Render nothing while checking so this screen doesn't flash.
  const [checking, setChecking] = useState(Platform.OS === "android" && preview !== "1");
  useEffect(() => {
    if (Platform.OS !== "android" || preview === "1") return;
    void PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA).then((granted) => {
      if (granted) router.replace(arRoute());
      else setChecking(false);
    });
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (checking) return <View style={styles.blank} />;

  const station = stations[params.station];
  const exit = station?.nodes.find((n) => n.id === params.to);
  const place = station ? ltf(lang, "place.stationExit", { station: tx(station.name, lang), exit: exit ? tx(exit.name, lang) : "" }).trim() : "";
  const photoCount = station ? (findRoute(station, params.from, params.to, { avoidStairs: params.noStairs === "1" })?.length ?? 0) : 0;

  return (
    <Screen
      header={<NavHeader title={lt(lang, "mode.title")} subtitle={ltf(lang, "mode.sub", { place })} />}
      footer={
        <Button
          title={lt(lang, mode === "ar" ? "mode.ar.start" : "mode.photo.start")}
          onPress={() => router.replace(mode === "ar" ? arRoute() : { pathname: "/guide", params })}
        />
      }
    >
      <Option on={mode === "ar"} onPress={() => setMode("ar")} badge={lt(lang, "ticket.bestTag")} first>
        <View style={styles.banner}>
          <Image source={require("../../assets/figma/05-guide-mode/ar_banner.svg")} contentFit="fill" style={StyleSheet.absoluteFill} />
          <Text style={styles.bannerTag}>LIVE AR VIEW</Text>
        </View>
        <Text style={[styles.title, { marginTop: v(12.5) }]}>{lt(lang, "mode.ar.title")}</Text>
        <Text style={styles.body}>{lt(lang, "mode.ar.body")}</Text>
      </Option>

      <Option on={mode === "photo"} onPress={() => setMode("photo")} badge={lt(lang, "mode.photo.badge")} note={lt(lang, "mode.photo.note")}>
        <View style={styles.photoRow}>
          <Image source={require("../../assets/figma/05-guide-mode/photo_tile.svg")} contentFit="fill" style={styles.photoTile} />
          <View style={styles.flex}>
            <Text style={styles.title2}>{lt(lang, "mode.photo.title")}</Text>
            <Text style={styles.body}>{ltf(lang, "mode.photo.body", { n: photoCount })}</Text>
          </View>
        </View>
      </Option>
    </Screen>
  );
}

function Option({
  on,
  onPress,
  badge,
  note,
  first,
  children,
}: {
  on: boolean;
  onPress: () => void;
  badge: string;
  note?: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.card, first ? styles.cardFirst : styles.cardNext, on ? styles.cardOn : styles.cardOff]}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
    >
      <View style={styles.cardTop}>
        <View style={[styles.badge, first ? styles.badgeOn : styles.badgeOff]}>
          <Text style={first ? styles.badgeTextOn : styles.badgeTextOff}>{badge}</Text>
        </View>
        <Image
          source={on ? require("../../assets/figma/05-guide-mode/check_on.svg") : require("../../assets/figma/05-guide-mode/radio_off.svg")} contentFit="fill"
          style={on ? styles.check : styles.radio}
        />
      </View>
      {children}
      {note ? <Text style={styles.note}>{`✓ ${note}`}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  blank: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },

  card: { borderRadius: s(28), backgroundColor: colors.surface, paddingHorizontal: s(22), paddingTop: v(19.25), paddingBottom: v(20) },
  cardFirst: { marginTop: v(23.1) },
  cardNext: { marginTop: v(17.3) },
  cardOn: { borderWidth: 2, borderColor: colors.primary, boxShadow: "0px 4px 4px rgba(0,0,0,0.25)" },
  cardOff: { borderWidth: 1, borderColor: colors.border },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", height: v(23.1) },
  badge: { height: v(23.1), borderRadius: radius.pill, paddingHorizontal: s(12.5), justifyContent: "center" },
  badgeOn: { backgroundColor: colors.primary },
  badgeOff: { backgroundColor: "#f1f5f9" },
  badgeTextOn: { ...f(10.5, "bold"), color: colors.surface },
  badgeTextOff: { ...f(10.5, "bold"), color: colors.body },
  check: { width: s(22), height: s(22), marginRight: s(-1) },
  radio: { width: s(23.5), height: s(23.6), marginRight: s(-1.7) },

  banner: { width: s(301), height: s(82), marginTop: v(13.5) },
  bannerTag: { ...f(10, "bold"), color: colors.surface, position: "absolute", left: s(29), top: v(18.3) },
  title: { ...f(17, "bold"), color: colors.text },
  title2: { ...f(16, "bold"), color: colors.text },
  body: { ...f(12), color: colors.sub, marginTop: v(5.5) },

  photoRow: { flexDirection: "row", alignItems: "center", gap: s(12), marginTop: v(13.5) },
  photoTile: { width: s(44), height: s(44) },
  note: { ...f(11.5, "bold"), color: colors.primary, marginTop: v(29) },
});
