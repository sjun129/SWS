import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors, f, radius, s, v } from "./theme.ts";

/** Figma 01_HOME search field (252:10131): search icon, text input, and an optional chip on the right (the origin). */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  chip,
  onChipPress,
  chipLabel,
  autoFocus,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  chip?: string;
  onChipPress?: () => void;
  chipLabel?: string;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Image source={require("../../assets/figma/01-home/search.svg")} contentFit="fill" style={styles.icon} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.sub}
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityRole="search"
      />
      {chip ? (
        <Pressable style={styles.chip} onPress={onChipPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={chipLabel ?? chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            {chip}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    height: v(42.4),
    paddingLeft: s(17.75),
    paddingRight: s(10),
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: { width: s(14.5), height: s(14.6) },
  // No vertical padding: Android TextInput pads by default, which would push the text off the design's baseline.
  input: { ...f(12), flex: 1, color: colors.text, marginLeft: s(9.75), paddingVertical: 0, height: "100%" },
  chip: { minWidth: s(50), height: v(23.1), paddingHorizontal: s(6.5), borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  chipText: { ...f(10, "bold"), color: colors.primary },
});
