import { stations, trips } from "../../../data";
import { distanceM, exitDistanceM, exitFor, fromKakao, localMatches, matchDestination, matchOrigin, nearestExit } from "../match";

// Approximate WGS84 of real places (Kakao / OSM).
const LOTTE_BUSAN_MAIN = { lat: 35.15698, lon: 129.05592 };
const JEONPO_CAFE_STREET = { lat: 35.1555, lon: 129.064 };
const HAEUNDAE_BEACH = { lat: 35.1587, lon: 129.1604 };
const GIMHAE_AIRPORT_TERMINAL = { lat: 35.1734, lon: 128.9466 };

test("distance is about right", () => {
  // Seomyeon → Busan Station is ~4.9 km.
  expect(distanceM(stations.seomyeon.geo!, { lat: 35.115, lon: 129.0422 })).toBeGreaterThan(4700);
  expect(distanceM(stations.seomyeon.geo!, { lat: 35.115, lon: 129.0422 })).toBeLessThan(5100);
});

test("Lotte Department Store uses the underground entrance, other places keep the nearest exit", () => {
  for (const name of ["롯데백화점 부산본점", "Lotte Department Store", "樂天百貨"]) {
    expect(matchDestination({ ...LOTTE_BUSAN_MAIN, name }, stations)).toMatchObject({ kind: "ok", exitNodeId: "lotte_entrance" });
  }
  expect(matchDestination(LOTTE_BUSAN_MAIN, stations)).toMatchObject({ kind: "ok", stationId: "seomyeon", exitNodeId: "exit7" });
  expect(nearestExit(stations.seomyeon, LOTTE_BUSAN_MAIN)!.distanceM).toBeLessThan(250);
});

test("a place near Seomyeon picks the nearest exit; a place far away is unsupported with the nearest station", () => {
  const jeonpo = matchDestination(JEONPO_CAFE_STREET, stations);
  expect(jeonpo.kind).toBe("ok");
  expect(["exit6", "exit8", "exit4", "exit10"]).toContain(jeonpo.kind === "ok" && jeonpo.exitNodeId);
  expect(matchDestination(HAEUNDAE_BEACH, stations)).toMatchObject({ kind: "unsupported", nearestStationId: "seomyeon" });
  expect(matchDestination(HAEUNDAE_BEACH, {})).toEqual({ kind: "none" });
});

test("start points match the nearest supported origin within range", () => {
  expect(matchOrigin(GIMHAE_AIRPORT_TERMINAL, trips)).toEqual({ kind: "ok", originId: "gimhae_airport" });
  expect(matchOrigin({ lat: 35.1151, lon: 129.0419 }, trips)).toEqual({ kind: "ok", originId: "busan_station" });
  expect(matchOrigin(HAEUNDAE_BEACH, trips)).toMatchObject({ kind: "unsupported", nearestOriginId: "busan_station" });
});

test("Kakao documents become places; junk is dropped", () => {
  expect(
    fromKakao({ id: "1", place_name: "롯데백화점 부산본점", road_address_name: "부산 부산진구 가야대로 772", address_name: "x", category_group_name: "백화점", x: "129.05592", y: "35.15698" }),
  ).toEqual({ id: "1", name: "롯데백화점 부산본점", address: "부산 부산진구 가야대로 772", category: "백화점", lat: 35.15698, lon: 129.05592 });
  expect(fromKakao({ place_name: "카페", address_name: "부산", category_name: "음식점 > 카페", x: "129", y: "35" })).toMatchObject({ category: "카페", address: "부산" });
  expect(fromKakao({ place_name: "no coords", x: "", y: "abc" })).toBeNull();
  expect(fromKakao({ x: "129", y: "35" })).toBeNull();
  expect(fromKakao(null)).toBeNull();
});

test("app-data matches: destinations first, then exits, then the station", () => {
  expect(localMatches("사상역", stations, "ko")).toContainEqual(expect.objectContaining({ kind: "station", stationId: "sasang" }));
  const lotte = localMatches("롯데", stations, "ko");
  expect(lotte[0]).toMatchObject({ kind: "destination", exitNodeId: "lotte_entrance" });
  expect(localMatches("7번", stations, "ko")[0]).toMatchObject({ kind: "exit", exitNodeId: "exit7" });
  expect(localMatches("서면", stations, "ko").some((h) => h.kind === "station")).toBe(true);
  expect(localMatches("  ", stations, "ko")).toEqual([]);
});

test("data destinations go to the exit nearest their location; no location keeps the fallback exit", () => {
  const st = stations.seomyeon;
  const byName = (ko: string) => st.destinations.find((d) => d.name.ko === ko)!;
  const lotte = exitFor(st, byName("롯데백화점"));
  expect(lotte.exitNodeId).toBe("lotte_entrance");
  expect(exitFor(st, byName("롯데호텔")).exitNodeId).toBe("exit7");
  // Directions ("… 방면") have no location: their data exit stands.
  expect(exitFor(st, byName("전포동 방면"))).toEqual({ exitNodeId: "exit6" });
  // The nearest exit is exactly the minimum of exitDistanceM over the station's exits.
  const p = byName("서면시장").geo!;
  const exits = st.nodes.filter((n) => n.type === "exit");
  const best = Math.min(...exits.map((n) => exitDistanceM(st as typeof st & { geo: { lat: number; lon: number } }, n, p)));
  expect(exitFor(st, byName("서면시장")).distanceM).toBeCloseTo(best, 6);
});
