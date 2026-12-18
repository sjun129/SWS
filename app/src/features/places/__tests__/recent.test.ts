import { addRecent, MAX_RECENT, parseRecent, type RecentPlace } from "../recent";

const p = (key: string, extra: Partial<RecentPlace> = {}): RecentPlace => ({ key, kind: "place", name: key, stationId: "seomyeon", exitNodeId: "exit7", ...extra });

test("adds newest first, moves a repeat to the front without duplicating, caps the length", () => {
  let list: RecentPlace[] = [];
  list = addRecent(list, p("a"));
  list = addRecent(list, p("b"));
  list = addRecent(list, p("c"));
  expect(list.map((r) => r.key)).toEqual(["c", "b", "a"]);
  list = addRecent(list, p("a", { walkM: 120 }));
  expect(list.map((r) => r.key)).toEqual(["a", "c", "b"]);
  expect(list[0].walkM).toBe(120); // the newer pick replaces the old entry
  list = addRecent(list, p("d"));
  expect(list.map((r) => r.key)).toEqual(["d", "a", "c", "b"]);
  expect(addRecent(list, p("e")).map((r) => r.key)).toEqual(["e", "d", "a", "c"]);
  expect(list).toHaveLength(MAX_RECENT);
});

test("addRecent does not mutate its input", () => {
  const list = [p("a")];
  addRecent(list, p("b"));
  expect(list.map((r) => r.key)).toEqual(["a"]);
});

test("parseRecent round-trips and drops junk, duplicates and overflow", () => {
  const list = [p("a"), p("b", { kind: "station", exitNodeId: undefined })];
  expect(parseRecent(JSON.stringify(list))).toEqual(list);
  expect(parseRecent(null)).toEqual([]);
  expect(parseRecent("not json")).toEqual([]);
  expect(parseRecent('{"key":"a"}')).toEqual([]);
  expect(parseRecent(JSON.stringify([p("a"), { key: 1 }, p("a"), { ...p("x"), kind: "bogus" }, p("b"), p("c"), p("d")])).map((r) => r.key)).toEqual(["a", "b", "c", "d"]);
});
