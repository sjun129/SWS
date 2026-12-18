import { router } from "expo-router";
import * as Location from "expo-location";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { tx } from "../../core/i18n/index.ts";
import type { Trip } from "../../core/types.ts";
import { stations, trips } from "../../data/index.ts";
import { useLang } from "../../state/lang.tsx";
import { useTrip } from "../../state/trip.tsx";
import { lt, ltf, shortName } from "../../ui/strings.ts";
import { colors, f, radius, s, v } from "../../ui/theme.ts";
import { localMatches, matchDestination, matchOrigin, type LocalHit, type Place } from "./match.ts";
import type { SearchState } from "./usePlaceSearch.tsx";

type Row = { key: string; title: string; sub: string; tag?: string; muted?: boolean; onPress: () => void };
const km = (m: number) => (m / 1000).toFixed(m < 10_000 ? 1 : 0);

/**
 * Results under a search field. dest: app-data matches first, then Kakao places; picking one sets the destination
 * (its nearest exit) and opens the route. origin: current location, supported origins, then places.
 */
export function PlaceResults({ query, places, state, mode }: { query: string; places: Place[]; state: SearchState; mode: "dest" | "origin" }) {
  const { lang } = useLang();
  const { trip, setOriginId, chooseDestination, rememberStation } = useTrip();
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const stationName = (id: string) => ltf(lang, "station.name", { name: tx(stations[id].name, lang) });
  const exitName = (stationId: string, exitId: string) => {
    const n = stations[stationId].nodes.find((x) => x.id === exitId);
    return n ? tx(n.name, lang) : exitId;
  };
  const originName = (id: string) => shortName(trips.find((t: Trip) => t.originId === id)!.origin, lang);

  function goDestination(d: Parameters<typeof chooseDestination>[0]) {
    if (!trips.some((t) => t.originId === trip.originId && t.destinationStationId === d.stationId))
      return setNotice(ltf(lang, "search.noTrip", { origin: shortName(trip.origin, lang), station: stationName(d.stationId) }));
    chooseDestination(d);
    router.push("/trip");
  }
  function pickPlace(p: Place) {
    const m = matchDestination(p, stations);
    if (m.kind === "ok") return goDestination({ kind: "place", key: `place:${p.id}`, name: p.name, stationId: m.stationId, exitNodeId: m.exitNodeId, walkM: m.walkM });
    if (m.kind === "unsupported") setNotice(ltf(lang, "search.unsupportedDest", { station: stationName(m.nearestStationId), km: km(m.distanceM) }));
  }
  function pickHit(h: LocalHit) {
    if (h.kind === "station") {
      if (h.stationId !== trip.destinationStationId)
        return setNotice(ltf(lang, "search.noTrip", { origin: shortName(trip.origin, lang), station: stationName(h.stationId) }));
      rememberStation(h.stationId, h.label);
      return router.push("/destinations");
    }
    goDestination({ kind: h.kind, key: h.kind === "exit" ? `exit:${h.stationId}:${h.exitNodeId}` : h.key, name: h.label, stationId: h.stationId, exitNodeId: h.exitNodeId, walkM: h.kind === "destination" ? h.walkM : undefined });
  }
  function pickOrigin(p: { lat: number; lon: number }) {
    const m = matchOrigin(p, trips);
    if (m.kind === "ok") {
      setOriginId(m.originId);
      return router.back();
    }
    if (m.kind === "unsupported") setNotice(ltf(lang, "search.unsupportedOrigin", { origin: originName(m.nearestOriginId), km: km(m.distanceM) }));
  }
  async function locateMe() {
    setNotice(null);
    setLocating(true);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) return setNotice(lt(lang, "search.locationDenied"));
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      pickOrigin({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch {
      setNotice(lt(lang, "search.locationFailed"));
    } finally {
      setLocating(false);
    }
  }

  const q = query.trim();
  const placeRows: Row[] = places.map((p) => {
    if (mode === "origin") return { key: p.id, title: p.name, sub: p.address, onPress: () => pickOrigin(p) };
    const m = matchDestination(p, stations);
    const tag = m.kind === "ok" ? `${stationName(m.stationId)} ${exitName(m.stationId, m.exitNodeId)}` : lt(lang, "search.outOfRange");
    return { key: p.id, title: p.name, sub: [p.category, p.address].filter(Boolean).join(" · "), tag, muted: m.kind !== "ok", onPress: () => pickPlace(p) };
  });

  let appRows: Row[];
  if (mode === "origin") {
    const all = [...new Map(trips.map((t) => [t.originId, t])).values()];
    appRows = all
      .filter((t) => !q || Object.values(t.origin).some((n) => n?.includes(q)))
      .map((t) => ({ key: t.originId, title: shortName(t.origin, lang), sub: tx(t.origin, lang), tag: t.originId === trip.originId ? "✓" : undefined, onPress: () => {
          setOriginId(t.originId);
          router.back();
        },
      }));
  } else {
    const hits = localMatches(q, stations, lang);
    appRows = hits.map((h, i) => ({ key: `app${i}`, title: h.label, sub: h.sub, tag: h.kind === "station" ? undefined : exitName(h.stationId, h.exitNodeId), onPress: () => pickHit(h) }));
  }

  const status =
    state === "loading" ? lt(lang, "search.loading") : state === "offline" && q ? lt(lang, "search.offline") : state === "done" && !places.length && !appRows.length ? lt(lang, "search.noResults") : null;

  return (
    <View style={styles.wrap}>
      {notice ? (
        <Text style={styles.notice} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
      {mode === "origin" && (
        <Pressable style={[styles.row, styles.locRow]} onPress={() => void locateMe()} disabled={locating} accessibilityRole="button">
          <View style={styles.dot} />
          <Text style={styles.locText}>{lt(lang, locating ? "search.locating" : "search.currentLocation")}</Text>
        </Pressable>
      )}
      {appRows.length > 0 && <Text style={styles.section}>{lt(lang, mode === "origin" ? "search.sectionOrigins" : "search.sectionApp")}</Text>}
      {appRows.map((r) => (
        <ResultRow key={r.key} row={r} />
      ))}
      {placeRows.length > 0 && <Text style={styles.section}>{lt(lang, "search.sectionPlaces")}</Text>}
      {placeRows.map((r) => (
        <ResultRow key={r.key} row={r} />
      ))}
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

function ResultRow({ row }: { row: Row }) {
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={row.onPress} accessibilityRole="button">
      <View style={styles.rowText}>
        <Text style={styles.title} numberOfLines={1}>
          {row.title}
        </Text>
        {row.sub ? (
          <Text style={styles.sub} numberOfLines={1}>
            {row.sub}
          </Text>
        ) : null}
      </View>
      {row.tag ? (
        <View style={[styles.tag, row.muted && styles.tagMuted]}>
          <Text style={[styles.tagText, row.muted && styles.tagTextMuted]} numberOfLines={1}>
            {row.tag}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: v(12) },
  pressed: { opacity: 0.85 },
  section: { ...f(11.5, "bold"), color: colors.sub, marginLeft: s(8), marginTop: v(12), marginBottom: v(6) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: s(10),
    minHeight: v(62),
    marginBottom: v(8),
    paddingHorizontal: s(18),
    paddingVertical: v(10),
    borderRadius: s(20),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowText: { flex: 1 },
  title: { ...f(14, "bold"), color: colors.text },
  sub: { ...f(11.5), color: colors.sub, marginTop: v(4) },
  tag: { maxWidth: s(130), height: v(23.1), paddingHorizontal: s(9), borderRadius: radius.pill, backgroundColor: colors.primarySoft, justifyContent: "center" },
  tagMuted: { backgroundColor: "#f1f5f9" },
  tagText: { ...f(10.5, "bold"), color: colors.primary },
  tagTextMuted: { color: colors.muted },
  locRow: { minHeight: v(52), borderColor: colors.primaryBorder },
  dot: { width: s(10), height: s(10), borderRadius: s(5), backgroundColor: colors.primary },
  locText: { ...f(14, "bold"), color: colors.primary },
  notice: { ...f(12.5), lineHeight: s(18), color: colors.warn, backgroundColor: colors.warnSoft, borderRadius: s(14), padding: s(12), marginBottom: v(8) },
  status: { ...f(12), color: colors.sub, textAlign: "center", marginTop: v(14) },
});
