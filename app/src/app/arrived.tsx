import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { findRoute } from "../core/route/astar.ts";
import { tx } from "../core/i18n/index.ts";
import { stations, trips } from "../data/index.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { lt } from "../ui/strings.ts";

/** Params match /guide: { station, from, to }. `to` is normally an exit node. */
export default function ArrivedScreen() {
  const { lang } = useLang();
  const { station: stationId, from, to } = useLocalSearchParams<{ station: string; from: string; to: string }>();
  const station = stations[stationId];
  const node = station?.nodes.find((n) => n.id === to);
  const destination = station?.destinations.find((d) => d.exitNodeId === to);
  const { trip } = useTrip();
  const route = station ? findRoute(station, from, to) : null;

  // Whole-trip time when this station ends a known trip, otherwise the in-station walk.
  const minutes = trip
    ? trip.legs.reduce((sum, leg) => sum + leg.minutes, 0)
    : Math.ceil((route ?? []).reduce((sum, e) => sum + e.seconds, 0) / 60);
  const stats = [
    { value: lt(lang, "arrived.minutes").replace("{minutes}", String(minutes)), label: lt(lang, "arrived.totalTime") },
    {
      value: String(trip?.legs.filter((l) => l.kind === "transfer").length ?? 0),
      label: lt(lang, "arrived.transfers"),
    },
    { value: String(route?.length ?? 0), label: lt(lang, "arrived.photoSteps") },
  ];

  const nodeName = node ? tx(node.name, lang) : to;
  const koLine = lang !== "ko" && station?.name.ko && node?.name.ko ? `${station.name.ko}역 ${node.name.ko}` : null;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} overScrollMode="never" bounces={false}>
        <View style={styles.illustration}>
          <Image source={require("../../assets/images/busan.jpg")} style={styles.skyline} contentFit="cover" />
          <Image source={require("../../assets/images/buddy_celebrate.png")} style={styles.mascot} contentFit="contain" />
          <View style={styles.checkDot}>
            <Image source={require("../../assets/icons/check-white.svg")} style={styles.icon33} />
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.title}>{lt(lang, "arrived.title")}</Text>
          <Text style={styles.subtitle}>{lt(lang, "arrived.enjoy")}</Text>

          {station && (
            <View style={styles.infoCard}>
              <View style={[styles.dot44, { backgroundColor: colors.line2 }]}>
                <Image source={require("../../assets/icons/exit-white.svg")} style={styles.icon23} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.infoTitle}>
                  {lt(lang, "arrived.stationExit")
                    .replace("{station}", tx(station.name, lang))
                    .replace("{exit}", nodeName)}
                </Text>
                {koLine && <Text style={styles.infoSub}>{koLine}</Text>}
              </View>
            </View>
          )}

          {destination && (
            <View style={styles.infoCard}>
              <View style={[styles.dot44, { backgroundColor: colors.teal }]}>
                <Image source={require("../../assets/icons/walk-white.svg")} style={styles.icon23} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.infoTitle}>{tx(destination.name, lang)}</Text>
                {destination.walkMinutes !== undefined && (
                  <Text style={styles.infoSub}>
                    {lt(lang, "arrived.walkFromExit").replace("{minutes}", String(destination.walkMinutes))}
                  </Text>
                )}
              </View>
            </View>
          )}

          <View style={styles.stats}>
            {stats.map((s) => (
              <View key={s.label} style={styles.stat}>
                <Text style={styles.statValue}>{s.value}</Text>
                <Text style={styles.statLabel}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={lt(lang, "arrived.backHome")} onPress={() => router.dismissTo("/")} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { flexGrow: 1 },
  flex: { flex: 1, gap: 2 },
  icon23: { width: 23, height: 23 },
  icon33: { width: 33, height: 33 },

  // Figma frame is 290 tall on an 844pt screen; scaled to ~0.8 so the whole screen fits a 360x800dp phone without scrolling.
  illustration: { height: 230, alignItems: "center" },
  skyline: { position: "absolute", left: -15, right: -15, top: 76, height: 160, opacity: 0.7 },
  mascot: { position: "absolute", top: 28, width: 160, height: 168 },
  checkDot: {
    position: "absolute",
    top: 198,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 4,
    borderColor: colors.surface,
    backgroundColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
  },

  body: { paddingTop: 40, paddingHorizontal: 20, paddingBottom: 8, gap: 10 },
  title: { fontSize: 30, fontWeight: "900", color: colors.navy, textAlign: "center" },
  subtitle: { fontSize: 16, color: colors.sub, textAlign: "center" },
  infoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.bg,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dot44: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  infoTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  infoSub: { fontSize: 13, color: colors.sub },

  stats: { flexDirection: "row" },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
  },
  statValue: { fontSize: 20, fontWeight: "900", color: colors.navy },
  statLabel: { fontSize: 12, color: colors.muted },

  footer: { paddingHorizontal: 20, paddingVertical: 12 },
});
