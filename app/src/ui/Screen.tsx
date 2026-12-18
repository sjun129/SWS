import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, s, space } from "./theme.ts";

/**
 * Scrollable body between an optional fixed header (e.g. <NavHeader>) and a fixed footer
 * for thumb-reachable actions (NFR-UX-01). Pass <TabBar> as `tabBar` on tab screens.
 */
export function Screen({
  children,
  header,
  footer,
  tabBar,
  background = colors.bg,
  bodyStyle,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  tabBar?: ReactNode;
  background?: string;
  bodyStyle?: ViewStyle;
}) {
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: background }]} edges={tabBar ? ["top"] : ["top", "bottom"]}>
      {header}
      <ScrollView
        contentContainerStyle={[styles.body, bodyStyle]}
        overScrollMode="never"
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
      {tabBar}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { paddingHorizontal: space.page, paddingBottom: s(24) },
  // BeGo_Screens: the CTA floats on the page background, 24pt from the sides.
  footer: { paddingHorizontal: space.page, paddingTop: s(8), paddingBottom: s(12) },
});
