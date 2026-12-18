// Shown where ViroReact's native AR is not available (browser preview, Expo Go):
// offers the photo guide with the same route params. Development builds load ArNavScreen.tsx.
// Styled after Figma 18:341 "AR fallback to photo" (mascot + message + continue with photos).
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { t } from "../core/i18n/index.ts";
import { resumeStep } from "../features/ar/handoff.ts";
import { useLang } from "../state/lang.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/theme.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt } from "../ui/strings.ts";

export default function ArUnavailable() {
  const { lang } = useLang();
  const params = useLocalSearchParams<{ station: string; from: string; to: string; noStairs?: string; resume?: string }>();
  const photo = params.resume ? JSON.parse(params.resume) as { station: string; from: string; to: string; noStairs?: string } : null;
  const photoParams = photo ? { ...photo, step: String(resumeStep(photo, params.from)) } : params;
  return (
    <Screen
      header={<NavHeader title="AR" />}
      footer={<Button title={t(lang, "guide.photoMode")} onPress={() => router.replace({ pathname: "/guide", params: photoParams })} />}
    >
      <View style={styles.card}>
        <Image source={require("../../assets/images/buddy_map.png")} style={styles.mascot} contentFit="contain" />
        <Text style={styles.title}>{lt(lang, "ar.fallback.title")}</Text>
        <Text style={styles.body}>{lt(lang, "ar.unavailable.body")}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 28, paddingTop: 24, paddingBottom: 24, paddingHorizontal: 20, gap: 14, alignItems: "center", marginTop: 24 },
  mascot: { width: 130, height: 150 },
  title: { fontSize: 21, lineHeight: 28, fontWeight: "700", color: colors.text, textAlign: "center" },
  body: { fontSize: 14, lineHeight: 21, color: colors.sub, textAlign: "center" },
});
