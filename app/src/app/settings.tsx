import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { UI_LANGS, type UiLang } from "../core/i18n/index.ts";
import { useLang } from "../state/lang.tsx";
import { colors } from "../ui/colors.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TabBar } from "../ui/TabBar.tsx";
import { lt, type LocalKey } from "../ui/strings.ts";

// Figma "09 Settings" (18:228).
// Each language shown in its own script (FR-LANG-02).
const LANG_LABEL: Record<UiLang, string> = {
  en: "English",
  ko: "한국어",
  "zh-Hant": "繁體中文",
  "zh-Hans": "简体中文",
  ja: "日本語",
};
// zh-Hans and ja have no strings yet (see detectLang), so the UI falls back to English.
const NO_STRINGS_YET: readonly UiLang[] = ["zh-Hans", "ja"];

export default function SettingsScreen() {
  const { lang, setLang } = useLang();
  // ponytail: local state only, nothing reads these yet. Lift into a settings context when guide/AR screens consume them.
  const [photoFirst, setPhotoFirst] = useState(false);
  const [voice, setVoice] = useState(false);
  const [debug, setDebug] = useState(false);

  return (
    <Screen header={<NavHeader title={lt(lang, "settings.title")} showHome={false} />} tabBar={<TabBar active="settings" />}>
      <View style={styles.body}>
        <View style={styles.sectionRow}>
          <Image source={require("../../assets/icons/globe-primary.svg")} style={styles.icon22} />
          <Text style={styles.sectionTitle}>{lt(lang, "settings.language")}</Text>
        </View>
        <View style={styles.group}>
          {UI_LANGS.map((l, i) => {
            const on = l === lang;
            return (
              <Pressable
                key={l}
                style={[styles.row, styles.langRow, i > 0 && styles.rowDivider]}
                onPress={() => setLang(l)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.langName, on && styles.langNameOn]}>{LANG_LABEL[l]}</Text>
                  {NO_STRINGS_YET.includes(l) ? <Text style={styles.rowSub}>{lt(lang, "settings.comingSoon")}</Text> : null}
                </View>
                {on ? (
                  <Image source={require("../../assets/icons/radio-on.svg")} style={styles.icon22} />
                ) : (
                  <View style={styles.radioOff} />
                )}
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.section}>{lt(lang, "settings.guidance")}</Text>
        <View style={styles.group}>
          <ToggleRow
            icon={require("../../assets/icons/image-primary.svg")}
            title="settings.photoFirst"
            sub="settings.photoFirstSub"
            value={photoFirst}
            onChange={setPhotoFirst}
          />
          <ToggleRow
            icon={require("../../assets/icons/volume-primary.svg")}
            title="settings.voice"
            sub="settings.voiceSub"
            value={voice}
            onChange={setVoice}
            divider
          />
          <ToggleRow
            icon={require("../../assets/icons/bug-primary.svg")}
            title="settings.debug"
            sub="settings.debugSub"
            value={debug}
            onChange={setDebug}
            divider
          />
        </View>

        {/* No about/help screens exist yet; shown as in the design but not pressable. */}
        <View style={styles.linkCard}>
          <Image source={require("../../assets/images/app_icon.png")} style={{ width: 24, height: 24 }} />
          <Text style={styles.linkText}>{lt(lang, "settings.about")}</Text>
          <Image source={require("../../assets/icons/chevron-right-muted.svg")} style={styles.icon18} />
        </View>
        <View style={styles.linkCard}>
          <Image source={require("../../assets/icons/help-primary.svg")} style={styles.icon22} />
          <Text style={styles.linkText}>{lt(lang, "settings.help")}</Text>
          <Image source={require("../../assets/icons/chevron-right-muted.svg")} style={styles.icon18} />
        </View>
      </View>
    </Screen>
  );
}

function ToggleRow({
  icon,
  title,
  sub,
  value,
  onChange,
  divider,
}: {
  icon: number;
  title: LocalKey;
  sub: LocalKey;
  value: boolean;
  onChange: (v: boolean) => void;
  divider?: boolean;
}) {
  const { lang } = useLang();
  return (
    <Pressable
      style={[styles.row, styles.toggleRow, divider && styles.rowDivider]}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <View style={styles.dot34}>
        <Image source={icon} style={{ width: 17.68, height: 17.68 }} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.toggleTitle}>{lt(lang, title)}</Text>
        <Text style={styles.rowSub}>{lt(lang, sub)}</Text>
      </View>
      <Image
        source={value ? require("../../assets/icons/toggle-on.svg") : require("../../assets/icons/toggle-off.svg")}
        style={{ width: 48, height: 28 }}
      />
    </Pressable>
  );
}

const shadow = "0px 6px 20px 0px rgba(43,64,140,0.08)";

const styles = StyleSheet.create({
  // Screen pads 16 / gaps 16; the design uses 20 / 12.
  body: { marginHorizontal: 4, marginTop: -8, gap: 12 },
  icon18: { width: 18, height: 18 },
  icon22: { width: 22, height: 22 },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: colors.navy },
  section: { fontSize: 14, fontWeight: "700", color: colors.sub },
  group: { backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 4, boxShadow: shadow },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  langRow: { paddingVertical: 13 },
  toggleRow: { paddingVertical: 12 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowText: { flex: 1, gap: 1 },
  langName: { fontSize: 16, fontWeight: "500", color: colors.text },
  langNameOn: { fontWeight: "700" },
  rowSub: { fontSize: 12, color: colors.muted },
  radioOff: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border },
  dot34: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  toggleTitle: { fontSize: 15, fontWeight: "500", color: colors.text },
  linkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: colors.surface,
    boxShadow: shadow,
  },
  linkText: { flex: 1, fontSize: 15, fontWeight: "500", color: colors.text },
});
