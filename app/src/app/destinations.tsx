import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { stations, trips } from "../data/index.ts";
import { t, tx } from "../core/i18n/index.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt } from "../ui/strings.ts";

// Figma "02 Choose destination" (16:140).
// Only Seomyeon has a curated destination list today (FR-TRIP-01).
const station = stations.seomyeon;
const destinations = station.destinations;
// Only one trip (origin) exists in the sample data; the design's other origin chips have no data yet.

/** Exit node name in the user language (e.g. "Exit 7"), used when no walk time is known yet. */
function exitName(exitNodeId: string, lang: Parameters<typeof tx>[1]): string {
  const node = station.nodes.find((n) => n.id === exitNodeId);
  return node ? tx(node.name, lang) : exitNodeId;
}

export default function DestinationsScreen() {
  const { lang } = useLang();
  const { trip } = useTrip();
  const [selected, setSelected] = useState(0);

  return (
    <Screen
      header={<NavHeader title={lt(lang, "dest.title")} showHome={false} />}
      footer={
        <Button
          title={lt(lang, "dest.showRoute")}
          chevron
          onPress={() => router.push({ pathname: "/trip", params: { dest: String(selected) } })}
        />
      }
    >
      <View style={styles.body}>
        <Text style={styles.section}>{lt(lang, "dest.startingFrom")}</Text>
        <View style={styles.chips}>
          <View style={styles.chip} accessibilityState={{ selected: true }}>
            <Image source={require("../../assets/icons/plane-white.svg")} style={{ width: 15, height: 15 }} />
            <Text style={styles.chipText}>{lt(lang, "origin.gimhae_airport")}</Text>
            {lang !== "ko" && <Text style={styles.chipKo}>{tx(trip.origin, "ko").replace(/\s*\(.*\)$/, "")}</Text>}
          </View>
        </View>

        <Text style={styles.title}>{t(lang, "destinations.title")}</Text>
        <Text style={styles.subtitle}>{lt(lang, "dest.popular")}</Text>

        <View style={styles.list}>
          {destinations.map((dest, i) => {
            const on = i === selected;
            return (
              <Pressable
                key={i}
                style={({ pressed }) => [styles.card, on && styles.cardOn, pressed && styles.pressed]}
                onPress={() => setSelected(i)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View style={[styles.dot40, { backgroundColor: on ? colors.primary : colors.primarySoft }]}>
                  <Image
                    source={on ? require("../../assets/icons/pin-white.svg") : require("../../assets/icons/pin-primary.svg")}
                    style={{ width: 20.8, height: 20.8 }}
                  />
                </View>
                <View style={styles.cardText}>
                  <Text style={styles.name}>{tx(dest.name, lang)}</Text>
                  {/* Korean original alongside the user language (FR-LANG-03); a duplicate when the UI is Korean. */}
                  {lang !== "ko" && <Text style={styles.nameKo}>{tx(dest.name, "ko")}</Text>}
                  <View style={styles.walkRow}>
                    <Image source={require("../../assets/icons/walk-teal.svg")} style={{ width: 14, height: 14 }} />
                    <Text style={styles.walk}>
                      {tx(station.name, lang)} ·{" "}
                      {dest.walkMinutes == null
                        ? exitName(dest.exitNodeId, lang)
                        : t(lang, "destinations.walk", { exit: dest.exitNodeId.replace(/^exit/, ""), minutes: dest.walkMinutes })}
                    </Text>
                  </View>
                </View>
                {on ? (
                  <View style={styles.check}>
                    <Image source={require("../../assets/icons/check-white.svg")} style={{ width: 12.48, height: 12.48 }} />
                  </View>
                ) : (
                  <Image source={require("../../assets/icons/chevron-right-muted.svg")} style={{ width: 20, height: 20 }} />
                )}
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.note}>{lt(lang, "dest.sampleNote")}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Screen pads 16 / gaps 16; the design uses 20 / 12.
  body: { marginHorizontal: 4, marginTop: -8, gap: 12 },
  section: { fontSize: 14, fontWeight: "700", color: colors.sub },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  chipText: { fontSize: 14, fontWeight: "700", color: colors.surface },
  chipKo: { fontSize: 13, color: colors.primarySoft },
  title: { fontSize: 22, fontWeight: "700", color: colors.navy },
  subtitle: { fontSize: 14, color: colors.sub },
  list: { gap: 8 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.surface,
    boxShadow: "0px 6px 20px 0px rgba(43,64,140,0.08)",
  },
  cardOn: { borderColor: colors.primary },
  pressed: { opacity: 0.8 },
  dot40: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  cardText: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: "700", color: colors.text },
  nameKo: { fontSize: 13, color: colors.sub },
  walkRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  walk: { flexShrink: 1, fontSize: 12, fontWeight: "500", color: colors.teal },
  check: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  note: { fontSize: 11, color: colors.muted },
});
