import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "./colors.ts";

/**
 * Scrollable body between an optional fixed header (e.g. <NavHeader>) and a fixed footer
 * for thumb-reachable actions (NFR-UX-01). Pass <TabBar> as `tabBar` on tab screens.
 */
export function Screen({
  children,
  header,
  footer,
  tabBar,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  tabBar?: ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe} edges={tabBar ? ["top"] : ["top", "bottom"]}>
      {header}
      <ScrollView contentContainerStyle={styles.body} overScrollMode="never" bounces={false}>
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
      {tabBar}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 16, gap: 16 },
  // Figma "Footer" (16:254): white, 20/12 padding, no divider.
  footer: { paddingHorizontal: 20, paddingVertical: 12, gap: 10, backgroundColor: colors.surface },
});
