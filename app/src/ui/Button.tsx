import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors } from "./colors.ts";

// Figma component "Button" (7:61): 52px tall, radius 14, optional chevron.
export function Button({
  title,
  onPress,
  variant = "primary",
  chevron = false,
  disabled,
}: {
  title: ReactNode;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft";
  chevron?: boolean;
  disabled?: boolean;
}) {
  const primary = variant === "primary";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.text, !primary && styles.textAlt]}>{title}</Text>
      {chevron ? (
        <Image
          source={primary ? require("../../assets/icons/chevron-right-white.svg") : require("../../assets/icons/chevron-right-primary.svg")}
          style={styles.chevron}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 20,
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  soft: { backgroundColor: colors.primarySoft },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  text: { color: colors.surface, fontSize: 17, fontWeight: "700" },
  textAlt: { color: colors.primary },
  chevron: { width: 18, height: 18 },
});
