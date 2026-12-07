import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "../state/lang.tsx";
import { colors } from "./colors.ts";
import { lt } from "./strings.ts";

// Figma component "TabBar" (7:122). Rendered by the screens that show it (Home, Settings),
// not a Tabs navigator: the design's "My journey" screen has no tab bar.
const TABS = [
  { key: "home", label: "tab.home", href: "/", icon: require("../../assets/icons/tab-home.svg"), iconActive: require("../../assets/icons/tab-home-active.svg") },
  { key: "journey", label: "tab.journey", href: "/trip", icon: require("../../assets/icons/tab-journey.svg"), iconActive: require("../../assets/icons/tab-journey-active.svg") },
  { key: "settings", label: "tab.settings", href: "/settings", icon: require("../../assets/icons/tab-settings.svg"), iconActive: require("../../assets/icons/tab-settings-active.svg") },
] as const;

export type TabKey = (typeof TABS)[number]["key"];

export function TabBar({ active }: { active: TabKey }) {
  const insets = useSafeAreaInsets();
  const { lang } = useLang();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 18) }]}>
      {TABS.map((tab) => {
        const on = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => !on && router.navigate(tab.href)}
          >
            <Image source={on ? tab.iconActive : tab.icon} style={styles.icon} />
            <Text style={[styles.label, on && styles.labelOn]}>{lt(lang, tab.label)}</Text>
            <View style={[styles.underline, on && styles.underlineOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 10,
    paddingHorizontal: 28,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tab: { width: 96, alignItems: "center", gap: 4 },
  icon: { width: 26, height: 26 },
  label: { fontSize: 12, fontWeight: "500", color: colors.muted },
  labelOn: { fontWeight: "700", color: colors.primary },
  underline: { width: 40, height: 3, borderRadius: 2 },
  underlineOn: { backgroundColor: colors.primary },
});
