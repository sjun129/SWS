// No video files exist yet (FR-TICKET-03, FR-GUIDE-01). uri stays null until they're produced.
import type { TKey } from "../../core/i18n/index.ts";

export interface VideoInfo {
  titleKey: TKey;
  uri: string | null;
}

export const VIDEOS: Record<string, VideoInfo> = {
  v1: { titleKey: "video.v1", uri: null },
  v2: { titleKey: "video.v2", uri: null },
};
