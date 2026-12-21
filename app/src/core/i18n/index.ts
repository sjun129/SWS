/** UI strings and step sentences (FR-LANG-*, FR-PHOTO-04). Missing strings fall back to en, then the key. */
import type { Edge, Lang, Node, Text } from "../types.ts";
import en from "./en.json";
import ja from "./ja.json";
import ko from "./ko.json";
import zhHans from "./zh-Hans.json";
import zhHant from "./zh-Hant.json";

export type TKey = keyof typeof en;
/** Languages the UI offers. In ko, the Korean-original subtitles next to names (FR-LANG-03) are hidden as duplicates. */
export const UI_LANGS = ["en", "ko", "zh-Hant", "zh-Hans", "ja"] as const;
export type UiLang = (typeof UI_LANGS)[number];

const tables: Record<UiLang, Partial<Record<TKey, string>>> = { en, ko, "zh-Hant": zhHant, "zh-Hans": zhHans, ja };

export function t(lang: Lang, key: TKey, vars?: Record<string, string | number>): string {
  const s = tables[lang as UiLang]?.[key] ?? en[key] ?? key;
  return forLang(lang, vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s);
}

/** Localized data text (station/node/destination names), falling back to en. */
export function tx(text: Text, lang: Lang): string {
  return forLang(lang, text[lang] ?? text.en ?? "");
}

const WJ = "⁠"; // WORD JOINER: invisible, forbids a line break at its position.
/**
 * Android and the web wrap Hangul between any two syllables, so Korean breaks mid-word ("맞/춰").
 * Join every character pair inside a word that touches Hangul, so lines only break at spaces.
 * RN exposes no Android word-break option for Korean (only lineBreakStrategyIOS="hangul-word").
 */
export function keepKoreanWords(s: string): string {
  return s.replace(/(?<=[가-힣])(?=[^\s⁠])|(?<=[^\s⁠])(?=[가-힣])/g, WJ);
}
/** Remove display-only line breaking hints before looking up a stored label. */
export function plainLabel(s: string): string {
  return s.split(WJ).join("").normalize("NFC");
}

/** Apply display-only typography fixes for a UI language (strings stay unchanged for other languages). */
export function forLang(lang: Lang, s: string): string {
  return lang === "ko" ? keepKoreanWords(s) : s;
}

/** One sentence per edge, built from the action template + target node name (FR-PHOTO-04). */
export function stepSentence(lang: Lang, edge: Edge, to: Node): string {
  return t(lang, `action.${edge.action}`, { to: tx(to.name, lang) });
}

/**
 * Device locale tags (e.g. expo-localization getLocales().map(l => l.languageTag)) -> UI language.
 * Only the first (preferred) tag counts. ko* -> ko, zh-TW / zh-HK / zh-MO / zh-Hant* -> zh-Hant, else en,
 * because zh-Hans and ja have no strings yet (FR-LANG-01).
 */
export function detectLang(locales: readonly string[]): UiLang {
  const tag = (locales[0] ?? "").toLowerCase();
  if (/^ko\b/.test(tag)) return "ko";
  if (/^zh-(hant|tw|hk|mo)\b/.test(tag)) return "zh-Hant";
  return "en";
}
