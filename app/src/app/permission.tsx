import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLang } from "../state/lang.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { lt, type LocalKey } from "../ui/strings.ts";

const REASONS: { icon: number; title: LocalKey; body: LocalKey }[] = [
  { icon: require("../../assets/icons/map-primary.svg"), title: "permission.spot.title", body: "permission.spot.body" },
  { icon: require("../../assets/icons/shield-primary.svg"), title: "permission.private.title", body: "permission.private.body" },
  { icon: require("../../assets/icons/user-primary.svg"), title: "permission.anon.title", body: "permission.anon.body" },
];

// Figma 17:226. Explains camera use before the AR screen requests permissions itself (FR-LANG-04).
export default function PermissionScreen() {
  const { lang } = useLang();
  const params = useLocalSearchParams<{ station: string; from: string; to: string; noStairs?: string }>();
  // Only explain before the first camera permission: if it's already granted, go straight to AR
  // (the user already chose AR). Render nothing while checking so this screen doesn't flash.
  const [checking, setChecking] = useState(Platform.OS === "android");
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA).then((granted) => {
      if (granted) router.replace({ pathname: "/ar", params });
      else setChecking(false);
    });
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (checking) return <View style={styles.safe} />;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.body} overScrollMode="never" bounces={false}>
        <View style={styles.illustration}>
          <View style={styles.circle} />
          <Image source={require("../../assets/images/buddy_hold_camera.png")} style={styles.mascot} contentFit="contain" />
          <View style={styles.cameraDot}>
            <Image source={require("../../assets/icons/camera-white.svg")} style={styles.cameraIcon} />
          </View>
        </View>
        <Text style={styles.title}>{lt(lang, "permission.heroTitle")}</Text>
        <Text style={styles.lead}>{lt(lang, "permission.heroBody")}</Text>
        <View style={styles.card}>
          {REASONS.map((r) => (
            <View key={r.title} style={styles.row}>
              <View style={styles.rowDot}>
                <Image source={r.icon} style={styles.rowIcon} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{lt(lang, r.title)}</Text>
                <Text style={styles.rowBody}>{lt(lang, r.body)}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button title={lt(lang, "permission.allow")} onPress={() => router.replace({ pathname: "/ar", params })} />
        <Button
          title={lt(lang, "permission.usePhotoGuide")}
          variant="secondary"
          onPress={() => router.replace({ pathname: "/guide", params })}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  body: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 18, paddingHorizontal: 20, paddingVertical: 8 },
  illustration: { width: 240, height: 210 },
  circle: { position: "absolute", left: 20, top: 4, width: 200, height: 200, borderRadius: 100, backgroundColor: colors.primarySoft },
  mascot: { position: "absolute", left: 48, top: 14, width: 150, height: 180 },
  cameraDot: {
    position: "absolute",
    left: 168,
    top: 146,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 6px 20px rgba(43,64,140,0.25)",
  },
  cameraIcon: { width: 29.12, height: 29.12 },
  title: { fontSize: 26, fontWeight: "900", color: colors.navy, textAlign: "center" },
  lead: { fontSize: 15, lineHeight: 22, color: colors.sub, textAlign: "center" },
  card: { alignSelf: "stretch", backgroundColor: colors.bg, borderRadius: 18, padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowDot: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  rowIcon: { width: 19.76, height: 19.76 },
  rowText: { flex: 1, gap: 1 },
  rowTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  rowBody: { fontSize: 13, color: colors.sub },
  footer: { paddingHorizontal: 20, paddingVertical: 12, gap: 10 },
});
