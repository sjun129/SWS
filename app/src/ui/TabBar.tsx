import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "../state/lang.tsx";
import { lt } from "./strings.ts";
import { colors, s, v } from "./theme.ts";

// BeGo_Screens tab bar (01/10, Figma 252:10149): icon only, active = ink icon + blue dot. Rendered by the screens that
// show it (Home, current journey, Settings).
const TABS = [
  {
    key: "home",
    label: "tab.home",
    href: "/",
    icon: require("../../assets/figma/common/tab_home_outline.svg"),
    iconOn: require("../../assets/figma/common/tab_home_filled.svg"),
    size: [15.6, 16.9],
    sizeOn: [14, 15],
  },
  {
    key: "journey",
    label: "tab.journey",
    href: "/journey",
    icon: require("../../assets/figma/common/tab_square.svg"),
    iconOn: require("../../assets/figma/common/tab_square.svg"),
    size: [14.6, 13.7],
    sizeOn: [14.6, 13.7],
  },
  {
    key: "settings",
    label: "tab.settings",
    href: "/settings",
    icon: require("../../assets/figma/common/tab_circle.svg"),
    iconOn: require("../../assets/figma/common/tab_circle_filled.svg"),
    size: [13.6, 13.7],
    sizeOn: [12, 12],
  },
] as const;

export type TabKey = (typeof TABS)[number]["key"];

export function TabBar({ active }: { active: TabKey }) {
  const insets = useSafeAreaInsets();
  const { lang } = useLang();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {TABS.map((tab) => {
        const on = tab.key === active;
        const [w, h] = on ? tab.sizeOn : tab.size;
        return (
          <Pressable
            key={tab.key}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={lt(lang, tab.label)}
            accessibilityState={{ selected: on }}
            onPress={() => !on && router.navigate(tab.href)}
          >
            <View style={styles.iconBox}>
              <Image source={on ? tab.iconOn : tab.icon} contentFit="fill" style={{ width: s(w), height: s(h) }} />
            </View>
            <View style={[styles.dot, on && styles.dotOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: s(40),
    paddingTop: v(13.5),
    backgroundColor: colors.surface,
    borderTopLeftRadius: s(43),
    borderTopRightRadius: s(43),
  },
  tab: { width: s(64), height: v(52) - v(13.5), alignItems: "center" },
  iconBox: { height: v(15), justifyContent: "center" },
  dot: { marginTop: v(5), width: s(5), height: s(5), borderRadius: s(2.5) },
  dotOn: { backgroundColor: colors.primary },
});
