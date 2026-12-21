import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, tx, type UiLang } from "../core/i18n/index.ts";
import type { Station, Trip, TripLeg } from "../core/types.ts";
import { stations } from "../data/index.ts";
import { arTarget } from "../features/ar/handoff.ts";
import { nextTrain } from "../features/timetable/next.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt, ltf, shortName } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "03_MY_ROUTE" (252:10203).

type GuideTarget = [Station, string, string];
type Card = { kind: "board" | "transfer" | "exit"; leg: TripLeg; title: string; sub: string; badge: string; tone: Tone; step: number };
type Tone = { soft: string; ink: string };

const MARKER = {
  board: require("../../assets/figma/03-route/marker_board.svg"),
  transfer: require("../../assets/figma/03-route/marker_transfer.svg"),
  exit: require("../../assets/figma/03-route/marker_exit.svg"),
};

export default function TripScreen() {
  const { lang } = useLang();
  const [noStairs, setNoStairs] = useState(false);
  const { trip, destination: chosen, setActiveGuide } = useTrip();

  const destStation = stations[trip.destinationStationId];
  // The picked destination (search or list), else the trip's own exit (e.g. from the "My journey" tab).
  const exitLeg = trip.legs.find((l) => l.kind === "exit");
  const destination =
    chosen?.stationId === destStation.id
      ? chosen
      : { name: "", stationId: destStation.id, exitNodeId: exitLeg?.kind === "exit" ? exitLeg.exitNodeId : destStation.destinations[0].exitNodeId };
  const exitNode = destStation.nodes.find((n) => n.id === destination.exitNodeId);
  const exitName = exitNode ? tx(exitNode.name, lang) : destination.exitNodeId;
  const total = trip.legs.reduce((sum, l) => sum + l.minutes, 0);
  const transfers = trip.legs.filter((l) => l.kind === "transfer").length;
  const rides = trip.legs.filter((l) => l.kind === "ride");

  // Indoor guidance exists for transfer and exit legs; the exit leg routes to the chosen destination's exit.
  function guideTarget(leg: TripLeg): GuideTarget | null {
    if (leg.kind === "transfer") return [stations[leg.stationId], leg.fromNodeId, leg.toNodeId];
    if (leg.kind === "exit") return [stations[leg.stationId], leg.fromNodeId, destination.exitNodeId];
    return null;
  }

  function onGuideMe([station, from, to]: GuideTarget) {
    const params: Record<string, string> = { station: station.id, from, to };
    if (noStairs) params.noStairs = "1";
    setActiveGuide({ station: station.id, from, to, step: 0, noStairs: params.noStairs });
    // Guide-mode choice whenever live AR covers some of the way (whole route, or after a handoff).
    router.push({ pathname: arTarget(station, from, to, noStairs) ? "/permission" : "/guide", params });
  }

  const firstTarget = trip.legs.map(guideTarget).find((g) => g !== null);
  const store = destination.exitNodeId === "lotte_entrance";
  const cards = timeline(trip, lang, exitName, store);

  return (
    <Screen
      header={
        <NavHeader
          small
          title={
            destination.name
              ? ltf(lang, "journey.titlePlace", { from: shortName(trip.origin, lang), place: destination.name })
              : ltf(lang, "journey.titleFull", { from: shortName(trip.origin, lang), to: tx(destStation.name, lang) })
          }
          subtitle={store ? lt(lang, "route.storePassage") : destination.name ? ltf(lang, "journey.nearestExit", { place: destination.name, exit: exitName }) : undefined}
        />
      }
      footer={firstTarget ? <Button title={lt(lang, "journey.startGuidance")} onPress={() => onGuideMe(firstTarget)} /> : null}
    >
      <View style={styles.tiles}>
        <Tile icon={require("../../assets/figma/03-route/clock.svg")} label={t(lang, "trip.total", { minutes: total })} />
        <Tile icon={require("../../assets/figma/03-route/swap.svg")} label={ltf(lang, "route.transfers", { n: transfers })} iconSize={[13.5, 14.6]} />
        <Tile icon={require("../../assets/figma/03-route/exit.svg")} label={exitName} accent />
      </View>

      <View style={styles.pills}>
        {rides.map((leg, i) => (
          <View key={i} style={[styles.pill, { flex: leg.minutes, backgroundColor: lineColor(leg.line) }]}>
            <Text style={styles.pillText} numberOfLines={1}>
              {`${lineName(lang, leg.line)} · ${ltf(lang, "unit.min", { minutes: leg.minutes })}`}
            </Text>
          </View>
        ))}
        {/* Accessibility toggle: route without stairs (FR-ROUTE-04). */}
        <Pressable
          onPress={() => setNoStairs((x) => !x)}
          style={[styles.a11y, noStairs && styles.a11yOn]}
          hitSlop={8}
          accessibilityRole="switch"
          accessibilityLabel={lt(lang, "journey.avoidStairs")}
          accessibilityState={{ checked: noStairs }}
        >
          <Image source={require("../../assets/figma/03-route/a11y.svg")} contentFit="fill" style={styles.a11yIcon} />
        </Pressable>
      </View>

      {cards.map((card) => {
        const target = guideTarget(card.leg);
        return (
          <Pressable
            key={card.step}
            disabled={!target}
            onPress={() => target && onGuideMe(target)}
            accessibilityRole={target ? "button" : undefined}
            accessibilityHint={target ? lt(lang, "trip.guideMe") : undefined}
            style={({ pressed }) => [styles.card, card.step === 1 && { marginTop: v(19.3) }, pressed && styles.pressed]}
          >
            <View style={styles.marker}>
              <Image source={MARKER[card.kind]} contentFit="fill" style={StyleSheet.absoluteFill} />
              {card.kind === "transfer" && <Text style={styles.markerText}>{card.step}</Text>}
            </View>
            <View style={styles.cardText}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {card.title}
              </Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {card.sub}
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: card.tone.soft }]}>
              <Text style={[styles.badgeText, { color: card.tone.ink }]}>{card.badge}</Text>
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

/** Board → transfer (with the line ridden after it) → get off, as in the design's three cards. */
function timeline(trip: Trip, lang: UiLang, exitName: string, store: boolean): Card[] {
  const cards: Card[] = [];
  trip.legs.forEach((leg, i) => {
    const prev = trip.legs[i - 1];
    if (leg.kind === "ride") {
      if (prev?.kind === "transfer") return; // folded into the transfer card
      const train = leg.fromScode && leg.toScode ? nextTrain(leg.fromScode, leg.toScode, new Date(), 0) : null;
      cards.push({
        kind: "board",
        leg,
        title: ltf(lang, "route.board", { station: i === 0 ? shortName(trip.origin, lang) : tx(leg.from, lang) }),
        sub: train
          ? lt(lang, "journey.nextTrain").replace("{dep}", train.departs).replace("{wait}", String(train.waitMin)).replace("{arr}", train.arrives)
          : `${lineName(lang, leg.line)} · ${ltf(lang, "route.toward", { to: tx(leg.to, lang) })}`,
        badge: ltf(lang, "route.takes", { minutes: leg.minutes }),
        tone: tone(lineColor(leg.line)),
        step: cards.length + 1,
      });
    } else if (leg.kind === "transfer") {
      const next = trip.legs[i + 1];
      const ride = next?.kind === "ride" ? next : null;
      cards.push({
        kind: "transfer",
        leg,
        title: ltf(lang, "route.transferAt", { station: tx(stations[leg.stationId].name, lang) }),
        sub: ride
          ? `${lineName(lang, ride.line)} ${ltf(lang, "route.toward", { to: tx(ride.to, lang) })}`
          : ltf(lang, "route.walkTransfer", { minutes: leg.minutes }),
        badge: ltf(lang, "route.takes", { minutes: ride ? ride.minutes : leg.minutes }),
        tone: tone(colors.success),
        step: cards.length + 1,
      });
    } else {
      cards.push({
        kind: "exit",
        leg,
        title: store ? exitName : ltf(lang, "route.exitAt", { station: tx(stations[leg.stationId].name, lang), exit: exitName }),
        sub: lt(lang, store ? "route.storePassage" : "route.exitSub"),
        badge: ltf(lang, "route.walk", { minutes: leg.minutes }),
        tone: tone(colors.primary),
        step: cards.length + 1,
      });
    }
  });
  return cards;
}

function tone(color: string): Tone {
  if (color === colors.lrt) return { soft: colors.lrtSoft, ink: colors.lrtText };
  if (color === colors.success || color === colors.line2) return { soft: colors.successSoft, ink: colors.successText };
  if (color === colors.line1) return { soft: colors.warnSoft, ink: colors.warn };
  return { soft: colors.primarySoft, ink: colors.primary };
}

function Tile({ icon, label, accent, iconSize = [21.5, 21.6] }: { icon: number; label: string; accent?: boolean; iconSize?: [number, number] }) {
  return (
    <View style={styles.tile}>
      <View style={styles.tileIcon}>
        <Image source={icon} style={{ width: s(iconSize[0]), height: s(iconSize[1]) }} />
      </View>
      <Text style={[styles.tileText, accent && { color: colors.primary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function lineColor(line: string): string {
  return line === "BGL" ? colors.lrt : line === "1" ? colors.line1 : line === "2" ? colors.line2 : colors.primary;
}

function lineName(lang: UiLang, line: string): string {
  return line === "BGL" ? lt(lang, "journey.lightRail") : lt(lang, "journey.line").replace("{line}", line);
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },

  tiles: { flexDirection: "row", gap: s(10), marginTop: v(16.4) },
  tile: { flex: 1, height: v(80.9), borderRadius: s(20), backgroundColor: colors.surface, alignItems: "center", paddingTop: v(17.8) },
  tileIcon: { height: s(21.6), justifyContent: "center" },
  tileText: { ...f(13, "bold"), color: colors.text, marginTop: v(9) },

  pills: { flexDirection: "row", alignItems: "center", gap: s(6), marginTop: v(17.3) },
  pill: {
    height: v(28.9),
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: s(8),
    boxShadow: "0px 2px 2px rgba(0,0,0,0.25)",
  },
  pillText: { ...f(12, "bold"), color: colors.surface },
  a11y: { width: s(28), height: s(28), borderRadius: s(14) },
  a11yOn: { backgroundColor: colors.primary, opacity: 0.85 },
  a11yIcon: { width: s(28), height: s(28) },

  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    height: v(92.4),
    marginTop: v(15.4),
    paddingTop: v(26),
    paddingLeft: s(17),
    paddingRight: s(18),
    borderRadius: s(22),
    backgroundColor: colors.surface,
  },
  marker: { width: s(22), height: s(22), alignItems: "center", justifyContent: "center" },
  markerText: { ...f(10, "bold"), color: colors.surface },
  cardText: { flex: 1, marginLeft: s(11) },
  cardTitle: { ...f(15, "bold"), color: colors.text },
  cardSub: { ...f(12), color: colors.sub, marginTop: v(6) },
  badge: { height: v(21.2), paddingHorizontal: s(9.5), borderRadius: radius.pill, alignItems: "center", justifyContent: "center", marginTop: v(-1) },
  badgeText: { ...f(10, "bold") },
});
