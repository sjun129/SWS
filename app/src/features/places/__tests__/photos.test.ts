import { keepKoreanWords } from "../../../core/i18n";
import { photoFor } from "../photos";

test("Lotte names get the Lotte photo, composed or decomposed Hangul", () => {
  expect(photoFor([keepKoreanWords("롯데백화점")])).toBeDefined();
  expect(photoFor(["롯데백화점·롯데호텔"])).toBeDefined();
  expect(photoFor(["롯데백화점 부산본점".normalize("NFD")])).toBeDefined();
  expect(photoFor(["Lotte Department Store"])).toBeDefined();
});

test("other places fall back to a tile", () => {
  expect(photoFor(["서면지하상가", undefined])).toBeUndefined();
});
