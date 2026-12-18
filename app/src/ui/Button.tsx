import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, f, radius, v } from "./theme.ts";

// BeGo_Screens bottom CTA: 52pt pill (Figma 252:10255). primary = ink ("실내 출구 안내 시작"), accent = blue
// ("이 위치로 AR 경로 재시작", 48pt), secondary = white with a hairline ("이전").
export function Button({
  title,
  onPress,
  variant = "primary",
  disabled,
  compact,
}: {
  title: ReactNode;
  onPress: () => void;
  variant?: "primary" | "accent" | "secondary";
  disabled?: boolean;
  /** 46pt tall, as on the AR sheets (08/09). */
  compact?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        styles[variant],
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.text, variant === "secondary" && { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: v(52), borderRadius: radius.pill, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  compact: { height: v(46.2) },
  primary: { backgroundColor: colors.text },
  accent: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 1.2, borderColor: colors.border },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.85 },
  text: { ...f(14, "bold"), color: colors.surface, textAlign: "center" },
});
