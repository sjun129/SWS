import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { tx } from "../core/i18n/index.ts";
import type { Destination } from "../core/types.ts";
import { stations } from "../data/index.ts";
import { destKey, exitFor } from "../features/places/match.ts";
import { photoFor } from "../features/places/photos.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt, ltf, type LocalKey } from "../ui/strings.ts";
import { colors, f, radius, s, space, v } from "../ui/theme.ts";

// Figma BeGo_Screens "02_DESTINATION" (252:10156). The user picks a place; the app guides to the exit nearest it
// (features/places/match.ts exitFor). Tapping one opens its route (FR-TRIP-01).

const destPhoto = (d: Destination) => photoFor([...Object.values(d.name), ...d.aliases]);

// Category chips from the design, matched on names and aliases; a chip with no matching destination is hidden.
const CATEGORIES: { key: LocalKey; match: RegExp }[] = [
  { key: "dest.cat.hotel", match: /hotel|호텔|숙소|飯店/i },
  { key: "dest.cat.cafe", match: /cafe|café|카페|咖啡/i },
];
const inCategory = (d: Destination, re: RegExp) => [...Object.values(d.name), ...d.aliases].some((n) => n && re.test(n));
const exitNumber = (id: string) => Number(id.match(/\d+/)?.[0] ?? 0);

export default function DestinationsScreen() {
  const { lang } = useLang();
  const { trip, chooseDestination } = useTrip();
  const station = stations[trip.destinationStationId];
  const [category, setCategory] = useState<LocalKey | null>(null);

  const items = station.destinations
    .map((d) => ({ d, exit: exitFor(station, d) }))
    .sort((a, b) => exitNumber(a.exit.exitNodeId) - exitNumber(b.exit.exitNodeId));
  const chips = CATEGORIES.filter((c) => items.some(({ d }) => inCategory(d, c.match)));
  const shown = items.filter(({ d }) => !category || inCategory(d, CATEGORIES.find((c) => c.key === category)!.match));
  const exitName = (id: string) => {
    const n = station.nodes.find((x) => x.id === id);
    return n ? tx(n.name, lang) : id;
  };

  const header = (
    <NavHeader
      title={ltf(lang, "dest.title", { station: tx(station.name, lang) })}
      right={
        <Pressable
          onPress={() => router.push({ pathname: "/search", params: { mode: "dest" } })}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={lt(lang, "search.destTitle")}
        >
          <Image source={require("../../assets/figma/common/search.svg")} contentFit="fill" style={styles.searchIcon} />
        </Pressable>
      }
    />
  );

  return (
    <Screen header={header}>
      {chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
          <Chip label={lt(lang, "dest.all")} on={!category} onPress={() => setCategory(null)} />
          {chips.map((c) => (
            <Chip key={c.key} label={lt(lang, c.key)} on={category === c.key} onPress={() => setCategory(c.key)} />
          ))}
        </ScrollView>
      )}

      {shown.map(({ d, exit }, i) => {
        const photo = destPhoto(d);
        const no = String(exitNumber(exit.exitNodeId));
        return (
          <Pressable
            key={`${d.exitNodeId}${i}`}
            style={({ pressed }) => [styles.card, i === 0 && styles.first, pressed && styles.pressed]}
            onPress={() => {
              chooseDestination({ kind: "destination", key: destKey(station.id, d), name: tx(d.name, lang), stationId: station.id, exitNodeId: exit.exitNodeId, walkM: exit.distanceM });
              router.push("/trip");
            }}
            accessibilityRole="button"
          >
            <View style={styles.cardText}>
              <Text style={styles.name} numberOfLines={1}>
                {tx(d.name, lang)}
              </Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {exit.distanceM != null ? `${exitName(exit.exitNodeId)} · ${ltf(lang, "search.aboutM", { m: Math.round(exit.distanceM / 10) * 10 })}` : exitName(exit.exitNodeId)}
              </Text>
            </View>
            {photo ? (
              <Image source={photo} style={styles.thumb} contentFit="cover" />
            ) : (
              <View style={styles.tile} accessibilityElementsHidden>
                <Text style={styles.tileNo}>{no}</Text>
                <Text style={styles.tileLabel}>EXIT</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </Screen>
  );
}

function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.88 },
  searchIcon: { width: s(15.5), height: s(15.6), marginTop: v(-1) },

  chipScroll: { marginHorizontal: -space.page, marginTop: v(14.4), flexGrow: 0 },
  chips: { gap: s(8), paddingHorizontal: space.page },
  chip: {
    height: v(28.9),
    justifyContent: "center",
    paddingHorizontal: s(17.5),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...f(11), color: colors.body },
  chipTextOn: { ...f(11, "bold"), color: colors.surface },

  card: {
    flexDirection: "row",
    alignItems: "center",
    height: v(107.8),
    marginTop: v(13.5),
    paddingLeft: s(20),
    paddingRight: s(18),
    borderRadius: s(24),
    backgroundColor: colors.surface,
  },
  first: { marginTop: v(17.3) },
  cardText: { flex: 1, alignSelf: "flex-start", marginTop: v(27) },
  name: { ...f(16, "bold"), color: colors.text },
  cardSub: { ...f(12), color: colors.sub, marginTop: v(8.7) },
  thumb: { width: s(96), height: v(82.8), borderRadius: s(14) },
  tile: { width: s(96), height: v(82.8), borderRadius: s(14), backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  tileNo: { fontFamily: f(30, "bold").fontFamily, fontSize: s(30), lineHeight: s(34), includeFontPadding: false, color: colors.primary },
  tileLabel: { ...f(9, "bold"), color: colors.primary, marginTop: v(2), letterSpacing: 1 },
});
