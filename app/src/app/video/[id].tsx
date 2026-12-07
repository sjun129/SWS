import { useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { StyleSheet, Text } from "react-native";
import { t } from "../../core/i18n/index.ts";
import { VIDEOS } from "../../features/video/sources.ts";
import { useLang } from "../../state/lang.tsx";
import { colors } from "../../ui/colors.ts";
import { Screen } from "../../ui/Screen.tsx";
import { lt } from "../../ui/strings.ts";

export default function VideoScreen() {
  const { lang } = useLang();
  const { id } = useLocalSearchParams<{ id: string }>();
  const info = VIDEOS[id];
  const player = useVideoPlayer(info?.uri ?? null, (p) => {
    p.loop = false;
  });

  if (!info) {
    return (
      <Screen>
        <Text style={styles.title}>Unknown video</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text style={styles.title}>{t(lang, info.titleKey)}</Text>

      {info.uri ? (
        <VideoView style={styles.video} player={player} nativeControls />
      ) : (
        <Text style={styles.comingSoon}>{lt(lang, "video.comingSoon")}</Text>
      )}

      {/* NFR-UX-03 requires subtitles on every video; no video asset exists yet to burn/attach them to. */}
      <Text style={styles.todo}>{lt(lang, "video.subtitlesTodo")}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: "800", color: colors.text },
  video: { width: "100%", height: 220, borderRadius: 12, backgroundColor: colors.card },
  comingSoon: { fontSize: 18, color: colors.textMuted, textAlign: "center", marginTop: 32 },
  todo: { fontSize: 12, color: colors.textMuted, fontStyle: "italic" },
});
