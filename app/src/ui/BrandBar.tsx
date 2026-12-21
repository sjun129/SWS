import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t } from "../core/i18n/index.ts";
import { useLang } from "../state/lang.tsx";
import { LANG_CODE, LANG_LABEL } from "./strings.ts";
import { colors, f, radius, s, space, v } from "./theme.ts";

/** Home's top row (Figma 01_HOME): "BeGo." wordmark + language chip. `padded` when used in a Screen header slot. */
export function BrandBar({ padded = false }: { padded?: boolean }) {
  const { lang } = useLang();
  return (
    <View style={[styles.row, padded && styles.padded]}>
      <Text style={styles.brand} accessibilityRole="header" accessibilityLabel={t(lang, "app.title")}>
        BeGo<Text style={{ color: colors.primary }}>.</Text>
      </Text>
      <Pressable style={styles.langChip} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(lang, "lang.select")} onPress={() => router.navigate("/settings")}>
        <Image source={require("../../assets/figma/01-home/globe.svg")} contentFit="fill" style={styles.globe} />
        <Text style={styles.langChipText}>{`${LANG_CODE[lang]} · ${LANG_LABEL[lang]}`}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: v(13) },
  padded: { paddingHorizontal: space.page },
  brand: { ...f(22, "bold"), color: colors.text },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    width: s(88),
    height: v(28.9),
    paddingLeft: s(8.9),
    gap: s(5),
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  globe: { width: s(12.2), height: s(12.2) },
  langChipText: { ...f(11, "bold"), color: colors.text },
});
