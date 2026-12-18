// Photos only where a Figma photo shows that very place (assets/figma/README.md); everything else gets a tile.
const PHOTOS: { match: RegExp; photo: number }[] = [{ match: /롯데|lotte|樂天/i, photo: require("../../../assets/figma/02-destination/lotte_dept.jpg") }];

/** Photo for a place known by any of `names` (names, aliases), if the app has one of it. */
export function photoFor(names: readonly (string | undefined)[]): number | undefined {
  return PHOTOS.find((p) => names.some((n) => n && p.match.test(n)))?.photo;
}
