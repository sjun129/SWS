import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { t, tx } from "../core/i18n/index.ts";
import { stations } from "../data/index.ts";
import { exitFor } from "../features/places/match.ts";
import { photoFor } from "../features/places/photos.ts";
import type { RecentPlace } from "../features/places/recent.ts";
import { PlaceResults } from "../features/places/PlaceResults.tsx";
import { usePlaceSearch } from "../features/places/usePlaceSearch.tsx";
import { recommendFares } from "../features/ticket/recommend.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip, type ChosenDestination } from "../state/trip.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/SearchField.tsx";
import { TabBar } from "../ui/TabBar.tsx";
import { LANG_CODE, LANG_LABEL, lt, ltf, shortName } from "../ui/strings.ts";
import { colors, f, radius, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "01_HOME" (252:10100). Offsets below are the frame's, measured from the status bar.

const krw = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const SEOMYEON_PHOTO = require("../../assets/figma/01-home/story_seomyeon.jpg");

export default function IndexScreen() {
  const { lang } = useLang();
  const { trip, destination, setDestination, chooseDestination, recent } = useTrip();
  const [query, setQuery] = useState("");
  const search = usePlaceSearch(query);

  const station = stations[trip.destinationStationId];
  const exitLeg = trip.legs.find((l) => l.kind === "exit");
  // Hero = the destination the user picked, else the one behind the trip's exit; guided to its nearest exit.
  const fallback = station.destinations.find((d) => exitLeg?.kind === "exit" && d.exitNodeId === exitLeg.exitNodeId) ?? station.destinations[0];
  const fallbackExit = fallback && exitFor(station, fallback);
  const dest: ChosenDestination | null =
    destination?.stationId === station.id
      ? destination
      : fallback && { name: tx(fallback.name, lang), stationId: station.id, exitNodeId: fallbackExit.exitNodeId, walkM: fallbackExit.distanceM };
  const exitNo = dest?.exitNodeId.match(/\d+/)?.[0];
  const openOriginSearch = () => router.push({ pathname: "/search", params: { mode: "origin" } });
  // A recent place becomes the destination again (its exit was the nearest one when it was picked); a station opens
  // its destinations to pick a place.
  function pickRecent(r: RecentPlace) {
    if (r.kind === "station" || !r.exitNodeId) {
      setDestination(null);
      return router.push("/destinations");
    }
    chooseDestination({ kind: r.kind, key: r.key, name: r.name, stationId: r.stationId, exitNodeId: r.exitNodeId, walkM: r.walkM });
    router.push("/trip");
  }
  const minutes = trip.legs.reduce((sum, l) => sum + l.minutes, 0);
  const transfers = trip.legs.filter((l) => l.kind === "transfer").length;
  const price = recommendFares(trip)[0]?.priceKrw;
  const origin = shortName(trip.origin, lang);
  const meta = [ltf(lang, "home.fromOrigin", { origin }), ltf(lang, "route.transfers", { n: transfers }), price != null ? ltf(lang, "fare.krw", { price: krw(price) }) : null]
    .filter(Boolean)
    .join(" · ");
  const stationName = ltf(lang, "station.name", { name: tx(station.name, lang) });

  return (
    <Screen background={colors.surface} tabBar={<TabBar active="home" />}>
      <View style={styles.topRow}>
        <Text style={styles.brand} accessibilityRole="header" accessibilityLabel={t(lang, "app.title")}>
          BeGo<Text style={{ color: colors.primary }}>.</Text>
        </Text>
        <Pressable style={styles.langChip} hitSlop={8} accessibilityRole="button" accessibilityLabel={t(lang, "lang.select")} onPress={() => router.push("/settings")}>
          <Image source={require("../../assets/figma/01-home/globe.svg")} contentFit="fill" style={styles.globe} />
          <Text style={styles.langChipText}>{`${LANG_CODE[lang]} · ${LANG_LABEL[lang]}`}</Text>
        </Pressable>
      </View>

      <Text style={styles.headline}>{lt(lang, "home.headline")}</Text>
      <Text style={styles.sub} numberOfLines={1}>
        {ltf(lang, "home.sub", { origin })}
      </Text>

      {/* Change start · recent picks (newest first; Seomyeon on first run) · type a place. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.stories}>
        <Story label={lt(lang, "home.changeOrigin")} onPress={openOriginSearch}>
          <View style={styles.ring0}>
            <Image source={require("../../assets/figma/01-home/swap.svg")} contentFit="fill" style={styles.swap} />
          </View>
        </Story>
        {recent.length ? (
          recent.map((r) => {
            const on = r.kind === "station" ? !destination : destination?.key === r.key;
            const photo = r.kind === "station" ? (r.stationId === "seomyeon" ? SEOMYEON_PHOTO : undefined) : photoFor([r.name]);
            return (
              <Story key={r.key} label={r.name} on={on} onPress={() => pickRecent(r)}>
                <View style={on ? styles.ringSel : styles.ring}>
                  {photo ? (
                    <Image source={photo} style={styles.storyPhoto} contentFit="cover" />
                  ) : (
                    <View style={[styles.storyPhoto, styles.storyTile]}>
                      <Text style={styles.storyTileText}>{Array.from(r.name.replace(/\s/g, ""))[0] ?? "·"}</Text>
                    </View>
                  )}
                </View>
              </Story>
            );
          })
        ) : (
          <Story label={stationName} on={!destination} onPress={() => router.push("/destinations")}>
            <View style={!destination ? styles.ringSel : styles.ring}>
              <Image source={SEOMYEON_PHOTO} style={styles.storyPhoto} contentFit="cover" />
            </View>
          </Story>
        )}
        <Story label={lt(lang, "home.typePlace")} onPress={() => router.push({ pathname: "/search", params: { mode: "dest" } })}>
          <View style={styles.ring0}>
            <Image source={require("../../assets/figma/01-home/search.svg")} contentFit="fill" style={styles.storySearch} />
          </View>
        </Story>
      </ScrollView>

      {search.view}
      <View style={styles.search}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={lt(lang, "home.search")}
          chip={origin}
          chipLabel={lt(lang, "search.originTitle")}
          onChipPress={openOriginSearch}
        />
      </View>

      {query.trim() ? <PlaceResults query={query} places={search.places} state={search.state} mode="dest" /> : null}

      {dest && !query.trim() && (
        <Pressable
          style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
          onPress={() => {
            setDestination(dest);
            router.push("/trip");
          }}
          accessibilityRole="button"
        >
          <Image source={require("../../assets/figma/01-home/hero_seomyeon_skyline.jpg")} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={styles.heroFade} />
          <View style={styles.badge}>
            <View style={styles.liveDot} />
            <Text style={styles.badgeText} numberOfLines={1}>{`EXIT ${exitNo?.padStart(2, "0") ?? "–"} · ${stationName}`}</Text>
          </View>
          <Text style={styles.heroMeta} numberOfLines={1}>
            {meta}
          </Text>
          <Text style={styles.heroTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {dest.name}
          </Text>
          <View style={styles.heroBtn}>
            <Text style={styles.heroBtnText} numberOfLines={1}>
              {ltf(lang, "home.startRoute", { minutes })}
            </Text>
            <Image source={require("../../assets/figma/01-home/hero_arrow_btn.svg")} contentFit="fill" style={styles.heroArrow} />
          </View>
        </Pressable>
      )}
    </Screen>
  );
}

function Story({
  label,
  on,
  disabled,
  hint,
  onPress,
  children,
}: {
  label: string;
  on?: boolean;
  disabled?: boolean;
  hint?: string;
  onPress?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      style={styles.story}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ selected: on, disabled }}
    >
      <View style={styles.ringBox}>{children}</View>
      <Text style={[styles.storyLabel, on && styles.storyLabelOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.92 },

  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: v(13) },
  brand: { ...f(22, "bold"), color: colors.text },
  langChip: {
    flexDirection: "row",
    alignItems: "center",
    width: s(88),
    height: v(28.9),
    paddingLeft: s(8.9),
    gap: s(5),
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  globe: { width: s(12.2), height: s(12.2) },
  langChipText: { ...f(11, "bold"), color: colors.text },

  headline: { ...f(26, "bold"), color: colors.text, marginTop: v(9) },
  sub: { ...f(12), color: colors.sub, marginTop: v(3.9) },

  stories: { flexDirection: "row", marginTop: v(17.5), marginLeft: s(-10) },
  story: { width: s(68), alignItems: "center" },
  ringBox: { width: s(51), height: s(51), alignItems: "center", justifyContent: "center" },
  ring0: {
    width: s(48),
    height: s(48),
    borderRadius: s(24),
    borderWidth: 1.2,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  swap: { width: s(11.4), height: s(13.5) },
  ringSel: { width: s(51), height: s(51), borderRadius: s(25.5), borderWidth: 2, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  ring: { width: s(50), height: s(50), borderRadius: s(25), borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  storyPhoto: { width: s(43), height: s(43), borderRadius: s(21.5) },
  storyTile: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  storyTileText: { ...f(16, "bold"), color: colors.primary },
  storySearch: { width: s(14.5), height: s(14.6) },
  storyLabel: { ...f(10), color: colors.body, marginTop: v(1.5) },
  storyLabelOn: { fontFamily: f(10, "bold").fontFamily, color: colors.text },


  search: { marginTop: v(15.4) },

  hero: { height: v(423.6), marginTop: v(17.3), borderRadius: s(30), overflow: "hidden", backgroundColor: colors.text },
  heroFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: v(231),
    backgroundImage: "linear-gradient(to bottom, rgba(9,13,22,0) 0%, rgba(9,13,22,0.15) 37%, rgba(9,13,22,0.92) 100%)",
  },
  badge: {
    position: "absolute",
    left: s(18),
    top: v(17.3),
    height: v(27),
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: s(11.5),
    paddingRight: s(14),
    gap: s(6.5),
    borderRadius: radius.pill,
    backgroundColor: "rgba(15,23,42,0.42)",
    borderWidth: 0.8,
    borderColor: "rgba(255,255,255,0.28)",
  },
  liveDot: { width: s(7), height: s(7), borderRadius: s(3.5), backgroundColor: colors.sky },
  badgeText: { ...f(11, "bold"), color: colors.surface },
  heroMeta: { ...f(11.5, "bold"), color: colors.skySoft, position: "absolute", left: s(20), right: s(20), top: v(304.7) },
  heroTitle: { ...f(21, "bold"), color: colors.surface, position: "absolute", left: s(20), right: s(20), top: v(322.5) },
  heroBtn: {
    position: "absolute",
    left: s(18),
    right: s(18),
    top: v(360),
    height: v(46.2),
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: s(24),
    paddingRight: s(12),
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    backgroundImage: "linear-gradient(to right, rgba(255,255,255,0.14), rgba(255,255,255,0.28))",
  },
  heroBtnText: { ...f(14, "medium"), flex: 1, color: colors.surface },
  heroArrow: { width: s(28), height: s(28) },
});
