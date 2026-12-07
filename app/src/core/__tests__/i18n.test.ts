import { stations } from "../../data";
import { detectLang, keepKoreanWords, stepSentence, t, tx } from "../i18n";

const plain = (s: string) => s.replace(/⁠/g, "");
import en from "../i18n/en.json";
import ko from "../i18n/ko.json";
import zhHant from "../i18n/zh-Hant.json";
import sampleJson from "./fixtures/sample-station.json";
import type { Station as SampleStation } from "../types";
const sample = sampleJson as unknown as SampleStation;

test("zh-Hant and ko have every en key", () => {
  expect(Object.keys(en).filter((k) => !(k in zhHant))).toEqual([]);
  expect(Object.keys(en).filter((k) => !(k in ko))).toEqual([]);
});

test("fallback: missing language -> en -> key", () => {
  expect(t("zh-Hant", "common.next")).toBe("下一步");
  expect(t("ja", "common.next")).toBe("Next"); // ja has no strings yet
  expect(plain(t("ko", "common.next"))).toBe("다음");
  expect(t("en", "missing.key" as never)).toBe("missing.key");
  expect(tx({ en: "Exit 7", ko: "7번 출구" }, "zh-Hant")).toBe("Exit 7");
});

test("variables are substituted", () => {
  expect(t("en", "guide.step", { step: 2, total: 7 })).toBe("Step 2 of 7");
});

test("step sentence from action template + node name", () => {
  const st = sample;
  const edge = st.edges.find((e) => e.action === "turn_left")!;
  const to = st.nodes.find((n) => n.id === edge.to)!;
  expect(stepSentence("en", edge, to)).toBe(`Turn left toward ${to.name.en}`);
  expect(stepSentence("zh-Hant", edge, to)).toBe(`左轉，前往${to.name["zh-Hant"]}`);
  expect(plain(stepSentence("ko", edge, to))).toBe(`왼쪽으로 돌아 ${to.name.ko ?? to.name.en} 쪽으로 가세요`);
});

test("detectLang", () => {
  for (const tag of ["zh-TW", "zh-HK", "zh-Hant-TW", "zh-Hant"]) expect(detectLang([tag])).toBe("zh-Hant");
  for (const tag of ["ko", "ko-KR", "ko-Kore-KR"]) expect(detectLang([tag])).toBe("ko");
  for (const tag of ["zh-CN", "zh-Hans-CN", "ja-JP", "en-US", "kok-IN"]) expect(detectLang([tag])).toBe("en");
  expect(detectLang([])).toBe("en");
});

test("Korean words never break inside: joiners only within words, spaces untouched", () => {
  const out = keepKoreanWords("역 지도와 맞춰 7번 출구, BeGo가");
  expect(out.split(" ")).toHaveLength(6);
  expect(out).toBe("역 지⁠도⁠와 맞⁠춰 7⁠번 출⁠구⁠, BeGo⁠가");
  expect(plain(out)).toBe("역 지도와 맞춰 7번 출구, BeGo가");
  expect(t("en", "common.next")).toBe("Next"); // other languages untouched
});
