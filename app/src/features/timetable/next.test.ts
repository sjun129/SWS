import timetable from "../../data/timetable.json";
import { dayTypeOf, nextTrain } from "./next.ts";

const at = (iso: string) => new Date(iso); // local time

test("day types: Sunday 3, Saturday 2, weekday 1", () => {
  expect(dayTypeOf(at("2026-11-29T12:00:00"))).toBe("3");
  expect(dayTypeOf(at("2026-11-28T12:00:00"))).toBe("2");
  expect(dayTypeOf(at("2026-11-30T12:00:00"))).toBe("1");
});

test("first train at or after arrival at Sasang, with wait and Seomyeon arrival", () => {
  const now = at("2026-11-30T12:00:00"); // Monday
  const t = nextTrain("227", "219", now, 20)!;
  expect(t).not.toBeNull();
  const list = timetable.stations["227"].departures["1"];
  const firstOk = list.find((x) => x >= "12:20");
  expect(t.departs).toBe(firstOk);
  expect(t.waitMin).toBeGreaterThanOrEqual(0);
  expect(t.waitMin).toBeLessThan(15);
  expect(t.arrives > t.departs).toBe(true);
});

test("null after the last train", () => {
  expect(nextTrain("227", "219", at("2026-11-30T23:59:00"), 60)).toBeNull();
});
