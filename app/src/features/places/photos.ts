import { plainLabel } from "../../core/i18n/index.ts";

// Photos only where a Figma photo shows that very place (assets/figma/README.md); everything else gets a tile.
// Plain substring keys, not a regex: a case-insensitive regex with Hangul matched in Jest but not in the
// release (Hermes) build on the phone, so Lotte fell back to a letter tile.
const PHOTOS: { keys: string[]; photo: number }[] = [{ keys: ["롯데", "lotte", "樂天"], photo: require("../../../assets/figma/02-destination/lotte_dept.jpg") }];

/** Photo for a place known by any of `names` (names, aliases), if the app has one of it. */
export function photoFor(names: readonly (string | undefined)[]): number | undefined {
  const hay = names.filter((n): n is string => !!n).map((n) => plainLabel(n).toLowerCase());
  return PHOTOS.find((p) => hay.some((n) => p.keys.some((k) => n.includes(k))))?.photo;
}
