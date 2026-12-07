import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { t, tx } from "../core/i18n/index.ts";
import type { Station, Text as LText, TripLeg } from "../core/types.ts";
import { stations, trips } from "../data/index.ts";
import { recommendFares } from "../features/ticket/recommend.ts";
import { nextTrain } from "../features/timetable/next.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { colors } from "../ui/colors.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt } from "../ui/strings.ts";

const ICON = {
  plane: require("../../assets/icons/plane-white.svg"),
  train: require("../../assets/icons/train-white.svg"),
  pin: require("../../assets/icons/pin-white.svg"),
  exit: require("../../assets/icons/exit-white.svg"),
};

type UiLang = ReturnType<typeof useLang>["lang"];
type GuideTarget = [Station, string, string];

export default function TripScreen() {
  const { lang } = useLang();
  // No `dest` param when opened from the "My journey" tab: falls back to the first destination.
  const { dest } = useLocalSearchParams<{ dest?: string }>();
  const [noStairs, setNoStairs] = useState(false);

  const destStation = stations.seomyeon;
  const destination = destStation.destinations[Number(dest ?? 0)] ?? destStation.destinations[0];
  // Only one trip exists in the sample data; all of it leads here (FR-TRIP-03/06).
  const { trip } = useTrip();
  const fromAirport = trip.originId === "gimhae_airport";
  const ticket = recommendFares(trip)[0];

  // Indoor guidance exists for transfer and exit legs; the exit leg routes to the chosen destination's exit.
  function guideTarget(leg: TripLeg): GuideTarget | null {
    if (leg.kind === "transfer") return [stations[leg.stationId], leg.fromNodeId, leg.toNodeId];
    if (leg.kind === "exit") return [stations[leg.stationId], leg.fromNodeId, destination.exitNodeId];
    return null;
  }

  function onGuideMe([station, from, to]: GuideTarget) {
    const params: Record<string, string> = { station: station.id, from, to };
    if (noStairs) params.noStairs = "1";
    if (station.vpsMapId) router.push({ pathname: "/permission", params });
    else router.push({ pathname: "/guide", params });
  }

  const firstTarget = trip.legs.map(guideTarget).find((g) => g !== null);

  // Top stepper: origin, each transfer station, each later line, destination.
  const stops: { icon: number; color: string; label: string; sub?: string }[] = [
    {
      icon: fromAirport ? ICON.plane : ICON.train,
      color: colors.primary,
      label: fromAirport ? lt(lang, "journey.airport") : tx(trip.origin, lang),
    },
  ];
  trip.legs.forEach((leg, i) => {
    if (leg.kind === "transfer") {
      stops.push({
        icon: ICON.train,
        color: colors.teal,
        label: tx(stations[leg.stationId].name, lang),
        sub: lt(lang, "journey.transferTag"),
      });
    } else if (leg.kind === "ride" && i > 0) {
      stops.push({ icon: ICON.train, color: lineColor(leg.line), label: lineName(lang, leg.line) });
    } else if (leg.kind === "exit") {
      const exitNode = stations[leg.stationId].nodes.find((n) => n.id === destination.exitNodeId);
      stops.push({
        icon: ICON.pin,
        color: colors.primary,
        label: tx(stations[leg.stationId].name, lang),
        sub: exitNode ? tx(exitNode.name, lang) : destination.exitNodeId,
      });
    }
  });

  return (
    <Screen
      header={<NavHeader title={lt(lang, "journey.title")} />}
      footer={
        firstTarget ? (
          <Button title={lt(lang, "journey.startGuidance")} chevron onPress={() => onGuideMe(firstTarget)} />
        ) : null
      }
    >
      <View style={styles.body}>
        <View style={[styles.card, styles.stepperCard]}>
          {stops.map((stop, i) => (
            <View key={i} style={i > 0 ? styles.stepperItem : null}>
              {i > 0 && (
                <View style={styles.stepperLine}>
                  <View style={styles.stepperBar} />
                </View>
              )}
              <View style={styles.stop}>
                <View style={[styles.dot36, { backgroundColor: stop.color }]}>
                  <Image source={stop.icon} style={styles.icon19} />
                </View>
                <Text style={styles.stopLabel} numberOfLines={1}>
                  {stop.label}
                </Text>
                {stop.sub ? (
                  <Text style={styles.stopSub} numberOfLines={1}>
                    {stop.sub}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>

        <View style={[styles.card, styles.routeCard]}>
          <View style={styles.routeHeader}>
            <Text style={styles.routeTitle}>{lt(lang, "journey.yourRoute")}</Text>
            <View style={styles.row4}>
              <Image source={require("../../assets/icons/clock-sub.svg")} style={styles.icon16} />
              <Text style={styles.routeTime}>{t(lang, "trip.total", { minutes: totalMinutes(trip.legs) })}</Text>
            </View>
          </View>

          {trip.legs.map((leg, i) => {
            const next = trip.legs[i + 1];
            const target = guideTarget(leg);
            let icon = ICON.train;
            let color = colors.primary;
            let title: string;
            let sub: string;
            if (leg.kind === "ride") {
              // Next catchable train from the timetable (leg.fromScode/toScode), given the earlier legs' minutes.
              const train = leg.fromScode && leg.toScode ? nextTrain(leg.fromScode, leg.toScode, new Date(), totalMinutes(trip.legs.slice(0, i))) : null;
              const trainText = train
                ? lt(lang, "journey.nextTrain").replace("{dep}", train.departs).replace("{wait}", String(train.waitMin)).replace("{arr}", train.arrives)
                : null;
              if (i === 0) {
                icon = fromAirport ? ICON.plane : ICON.train;
                title = withKo(leg.from, lang);
                sub = trainText ?? `${lineName(lang, leg.line)} → ${tx(leg.to, lang)}`;
              } else {
                color = lineColor(leg.line);
                title = `${lineName(lang, leg.line)} → ${withKo(leg.to, lang)}`;
                sub = trainText ?? t(lang, "trip.total", { minutes: leg.minutes });
              }
            } else if (leg.kind === "transfer") {
              color = colors.teal;
              title = withKo(stations[leg.stationId].name, lang);
              sub = t(lang, "trip.total", { minutes: leg.minutes });
            } else {
              icon = ICON.exit;
              const station = stations[leg.stationId];
              const exitNode = station.nodes.find((n) => n.id === destination.exitNodeId);
              title = `${tx(station.name, lang)} ${exitNode ? withKo(exitNode.name, lang) : destination.exitNodeId}`;
              sub = tx(destination.name, lang);
            }
            // Connector shows the line being ridden, or the color of whatever comes next.
            const connector = leg.kind === "ride" ? lineColor(leg.line) : next ? legColor(next) : null;

            return (
              <Pressable
                key={i}
                disabled={!target}
                onPress={() => target && onGuideMe(target)}
                accessibilityRole={target ? "button" : undefined}
                accessibilityHint={target ? lt(lang, "trip.guideMe") : undefined}
                style={({ pressed }) => [styles.step, pressed && styles.pressed]}
              >
                <View style={styles.stepRail}>
                  <View style={[styles.dot30, { backgroundColor: color }]}>
                    <Image source={icon} style={styles.icon16} />
                  </View>
                  {connector && <View style={[styles.connector, { backgroundColor: connector }]} />}
                </View>
                <View style={styles.stepText}>
                  <Text style={styles.stepTitle}>{title}</Text>
                  <Text style={styles.stepSub}>{sub}</Text>
                </View>
                {leg.kind === "transfer" && (
                  <View style={styles.transferPill}>
                    <Text style={styles.transferPillText}>{lt(lang, "journey.transfer")}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {trip.legs.map((leg, i) =>
          leg.kind === "transfer" && leg.warnings.length > 0 ? (
            <View key={i} style={styles.warnCard}>
              <View style={styles.row8}>
                <Image source={require("../../assets/icons/alert-warn.svg")} style={styles.icon20} />
                <Text style={styles.warnTitle}>
                  {lt(lang, "journey.headsUp").replace("{station}", tx(stations[leg.stationId].name, lang))}
                </Text>
              </View>
              {leg.warnings.map((w) => (
                <Text key={w} style={styles.warnText}>
                  • {t(lang, `trip.warning.${w}`)}
                </Text>
              ))}
            </View>
          ) : null,
        )}

        <View style={[styles.card, styles.optionRow]}>
          <Text style={styles.optionText}>{lt(lang, "journey.avoidStairs")}</Text>
          <Switch value={noStairs} onValueChange={setNoStairs} trackColor={{ true: colors.primary }} />
        </View>

        {ticket && (
          <Pressable
            onPress={() => router.push("/ticket")}
            accessibilityRole="button"
            style={({ pressed }) => [styles.card, styles.ticketTip, pressed && styles.pressed]}
          >
            <View style={styles.dot40}>
              <Image source={require("../../assets/icons/ticket-primary.svg")} style={styles.icon21} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.tipLabel}>{t(lang, "ticket.recommended")}</Text>
              <Text style={styles.tipName}>{tx(ticket.name, lang)}</Text>
            </View>
            <Image source={require("../../assets/icons/chevron-right-sub.svg")} style={styles.icon20} />
          </Pressable>
        )}
      </View>
    </Screen>
  );
}

function totalMinutes(legs: TripLeg[]): number {
  return legs.reduce((sum, leg) => sum + leg.minutes, 0);
}

function lineColor(line: string): string {
  return line === "BGL" ? colors.lrt : line === "1" ? colors.line1 : line === "2" ? colors.line2 : colors.primary;
}

function legColor(leg: TripLeg): string {
  return leg.kind === "ride" ? lineColor(leg.line) : leg.kind === "transfer" ? colors.teal : colors.primary;
}

function lineName(lang: UiLang, line: string): string {
  return line === "BGL" ? lt(lang, "journey.lightRail") : lt(lang, "journey.line").replace("{line}", line);
}

/** Localized name plus the Korean original next to it (FR-LANG-03), unless the UI is already Korean. */
function withKo(text: LText, lang: UiLang): string {
  return text.ko && lang !== "ko" ? `${tx(text, lang)} (${text.ko})` : tx(text, lang);
}

const shadow = {
  shadowColor: "#2b408c",
  shadowOpacity: 0.08,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

const styles = StyleSheet.create({
  // Screen pads 16 / gaps 16; the design uses 20 / 12.
  body: { marginHorizontal: 4, gap: 12 },
  card: { backgroundColor: colors.surface, borderRadius: 20, ...shadow },
  pressed: { opacity: 0.7 },
  flex: { flex: 1, gap: 2 },
  row4: { flexDirection: "row", alignItems: "center", gap: 4 },
  row8: { flexDirection: "row", alignItems: "center", gap: 8 },
  icon16: { width: 16, height: 16 },
  icon19: { width: 19, height: 19 },
  icon20: { width: 20, height: 20 },
  icon21: { width: 21, height: 21 },

  stepperCard: { padding: 14, flexDirection: "row" },
  stepperItem: { flex: 1, flexDirection: "row" },
  stepperLine: { flex: 1, minWidth: 12, paddingTop: 17 },
  stepperBar: { height: 3, borderRadius: 2, backgroundColor: colors.border },
  stop: { alignItems: "center", gap: 6 },
  dot36: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  stopLabel: { fontSize: 13, fontWeight: "700", color: colors.text, textAlign: "center" },
  stopSub: { fontSize: 11, color: colors.sub, textAlign: "center" },

  routeCard: { padding: 18, gap: 4 },
  routeHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  routeTitle: { fontSize: 19, fontWeight: "700", color: colors.navy },
  routeTime: { fontSize: 14, fontWeight: "700", color: colors.sub },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 44 },
  stepRail: { alignItems: "center", gap: 2 },
  dot30: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  connector: { width: 3, height: 26, borderRadius: 2 },
  stepText: { flex: 1, gap: 2, paddingTop: 4 },
  stepTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  stepSub: { fontSize: 13, color: colors.sub },
  transferPill: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  transferPillText: { fontSize: 12, fontWeight: "700", color: colors.surface },

  warnCard: { backgroundColor: colors.warnSoft, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  warnTitle: { fontSize: 15, fontWeight: "700", color: colors.warn },
  warnText: { fontSize: 13, color: colors.text },

  optionRow: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionText: { fontSize: 15, fontWeight: "700", color: colors.text },

  ticketTip: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dot40: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  tipLabel: { fontSize: 12, color: colors.muted },
  tipName: { fontSize: 15, fontWeight: "700", color: colors.text },
});
