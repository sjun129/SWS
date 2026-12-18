import { Image } from "expo-image";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, f, s, space, v } from "./theme.ts";

/**
 * BeGo_Screens header: back arrow (+ optional `right` slot), then a large left-aligned title under it (02–05, 10),
 * or with `center` a 15pt title between back and `right` (06 photo guide). Offsets are measured from the status bar.
 */
export function NavHeader({
  title,
  subtitle,
  right,
  center = false,
  back = true,
  small = false,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  center?: boolean;
  back?: boolean;
  /** 22pt title (03, 04) instead of 25pt. */
  small?: boolean;
}) {
  const backBtn = (
    <Pressable onPress={() => router.back()} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
      <Image source={require("../../assets/figma/common/back.svg")} contentFit="fill" style={styles.back} />
    </Pressable>
  );

  if (center)
    return (
      <View style={styles.centerRow}>
        <View style={styles.side}>{backBtn}</View>
        <Text style={styles.centerTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.side, styles.sideRight]}>{right}</View>
      </View>
    );

  return (
    <View style={[styles.wrap, !back && styles.noBack]}>
      {back && (
        <View style={styles.row}>
          {backBtn}
          {right}
        </View>
      )}
      <Text style={[small ? f(22, "bold") : f(25, "bold"), styles.title, { marginTop: back ? v(small ? 15.5 : 12.5) : 0 }]} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.page, paddingTop: v(24) },
  noBack: { paddingTop: v(16.4) },
  row: { height: v(12), flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: s(13.6), height: s(11.66) },
  title: { color: colors.text },
  subtitle: { ...f(12), color: colors.sub, marginTop: v(4) },
  centerRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.page, paddingTop: v(15), height: v(15) + v(26) },
  side: { width: s(63), justifyContent: "center" },
  sideRight: { alignItems: "flex-end" },
  centerTitle: { ...f(15, "bold"), flex: 1, textAlign: "center", color: colors.text },
});
