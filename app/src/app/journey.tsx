import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { stepSentence, tx } from "../core/i18n/index.ts";
import { findRoute } from "../core/route/astar.ts";
import { stations } from "../data/index.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { Button } from "../ui/Button.tsx";
import { BrandBar } from "../ui/BrandBar.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TabBar } from "../ui/TabBar.tsx";
import { lt } from "../ui/strings.ts";
import { colors, f, s, v } from "../ui/theme.ts";

export default function JourneyScreen() {
  const { lang } = useLang();
  const { activeGuide: guide } = useTrip();
  const station = guide && stations[guide.station];
  const route = station && guide && (findRoute(station, guide.from, guide.to, { avoidStairs: guide.noStairs === "1" })
    ?? findRoute(station, guide.from, guide.to));
  const nodeName = (id: string) => {
    const node = station?.nodes.find((n) => n.id === id);
    return node ? tx(node.name, lang) : id;
  };
  const edge = guide && route?.[guide.step];
  const next = station?.nodes.find((n) => n.id === edge?.to);
  return (
    <Screen header={<><BrandBar padded /><NavHeader back={false} title={lt(lang, "tab.journey")} /></>} tabBar={<TabBar active="journey" />}>
      <View style={styles.card}>
        {guide && station && route ? (
          <>
            <Text style={styles.label}>{tx(station.name, lang)}</Text>
            <Text style={styles.title}>{nodeName(guide.from)} → {nodeName(guide.to)}</Text>
            {edge && next && <Text style={styles.body}>{guide.step + 1} / {route.length} · {stepSentence(lang, edge, next)}</Text>}
            <Button title={lt(lang, "journey.resume")} onPress={() => router.push({ pathname: "/guide", params: { ...guide, step: String(guide.step) } })} />
          </>
        ) : <Text style={styles.body}>{lt(lang, "journey.empty")}</Text>}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: v(18), backgroundColor: colors.surface, borderRadius: s(22), padding: s(20), gap: v(14) },
  label: { ...f(13, "bold"), color: colors.primary },
  title: { ...f(20, "bold"), color: colors.text },
  body: { ...f(15), color: colors.body },
});
