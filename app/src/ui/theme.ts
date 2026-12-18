// Design tokens from Figma "newversion" › BeGo_Screens (254:10700). The file defines no variables or styles,
// so these values are read off the frames' fills, strokes and text (Tailwind slate/blue palette).
import { Dimensions, PixelRatio, type TextStyle } from "react-native";

export const colors = {
  // Neutrals
  text: "#0f172a", // headings, body, dark CTA, active tab
  body: "#475569", // unselected chip text
  sub: "#64748b", // secondary lines
  muted: "#94a3b8", // inactive tab icons, compass letters
  border: "#e2e8f0",
  borderStrong: "#cbd5e1",
  bg: "#f8fafc", // screen background (02–10), search field
  surface: "#ffffff", // cards, sheets, home background

  // Brand
  primary: "#2563eb",
  primarySoft: "#eff6ff", // chips, icon tiles
  primaryBorder: "#dbeafe", // highlighted card stroke
  sky: "#38bdf8", // live dot
  skySoft: "#e0f2fe", // text on dark photo / blue hero

  // Status
  success: "#10b981",
  successText: "#059669",
  successSoft: "#ecfdf5",
  warn: "#ea580c",
  warnSoft: "#fff7ed",
  amber: "#f59e0b",
  amberSoft: "#fef3c7",
  yellow: "#facc15", // exit-number badge on dark glass

  // Metro lines (route pills, timeline badges)
  lrt: "#8b5cf6", // Busan-Gimhae light rail
  lrtText: "#7c3aed",
  lrtSoft: "#f3e8ff",
  line1: "#f06a00",
  line2: "#10b981",

  // Over the camera / photos
  glassDark: "rgba(15,23,42,0.72)",
  glassLight: "rgba(255,255,255,0.86)",
};

// Layout scale: the frames are 393 wide, so every design px is scaled by screen width / 393. The frames' content was
// drawn 0.963x tall (820.23 of 852), so vertical distances read off them go through `v` to get their true size.
const SCALE = Dimensions.get("window").width / 393;
export const UNSQUASH = 852 / 820.2305;
export const s = (px: number) => PixelRatio.roundToNearestPixel(px * SCALE);
export const v = (px: number) => s(px * UNSQUASH);

// Figma sets Inter, which has no Hangul; Pretendard (SIL OFL 1.1, Inter-based Latin) covers both. Bundled through the
// expo-font config plugin, so each weight is its own family and fontWeight must not be set alongside it.
export const font = { regular: "Pretendard-Regular", medium: "Pretendard-Medium", bold: "Pretendard-Bold" } as const;

/** Text style for a Figma size (px at 393 wide) and weight; "normal" leading of the design (≈1.21). */
export const f = (size: number, weight: keyof typeof font = "regular", color?: string): TextStyle => ({
  fontFamily: font[weight],
  fontSize: s(size),
  lineHeight: s(size * 1.21),
  includeFontPadding: false,
  ...(color ? { color } : null),
});

export const space = { page: s(24) };
export const radius = { pill: 999 };

export const shadow = {
  card: "0px 2px 10px rgba(15,23,42,0.04)",
  raised: "0px 6px 16px rgba(37,99,235,0.16)",
  float: "0px 6px 20px rgba(15,23,42,0.18)",
};
