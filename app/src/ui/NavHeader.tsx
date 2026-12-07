import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "./colors.ts";

// Figma component "NavHeader" (7:62): back chevron, centered title, optional home button.
export function NavHeader({ title, showHome = true }: { title: string; showHome?: boolean }) {
  return (
    <View style={styles.row}>
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Image source={require("../../assets/icons/chevron-left.svg")} style={styles.icon} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      {showHome ? (
        <Pressable onPress={() => router.dismissTo("/")} hitSlop={12} accessibilityRole="button" accessibilityLabel="Home">
          <Image source={require("../../assets/icons/home-nav.svg")} style={styles.icon} />
        </Pressable>
      ) : (
        <View style={styles.icon} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: 52, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  icon: { width: 24, height: 24 },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "700", color: colors.text },
});
