import { trips } from "../../data/index.ts";
import { recommendFares } from "./recommend.ts";

const lightRailTrip = trips[0]; // gimhae_airport -> seomyeon, usesLightRail: true
const metroOnlyTrip = { ...lightRailTrip, usesLightRail: false };

test("light-rail trip drops every option that cannot continue onto the light rail", () => {
  const ranked = recommendFares(lightRailTrip);
  for (const id of ["cash_machine", "busan_metro_app", "wechat_pay"]) expect(ranked.some((o) => o.id === id)).toBe(false);
  expect(ranked.some((o) => o.transferAllowed === false)).toBe(false);
});

test("light-rail trip recommends only the transit card, whatever the stay", () => {
  for (const stay of [undefined, 1, 3]) {
    const ranked = recommendFares(lightRailTrip, stay);
    expect(ranked[0].id).toBe("transit_card");
    expect(ranked.filter((o) => o.recommended).map((o) => o.id)).toEqual(["transit_card"]);
  }
});

test("the Visit Busan Pass is never recommended (fares are not included)", () => {
  for (const trip of [lightRailTrip, metroOnlyTrip])
    for (const stay of [undefined, 1, 3]) expect(recommendFares(trip, stay).find((o) => o.id === "visit_busan_pass")?.recommended).toBe(false);
});

test("metro-only trip: app (day passes) wins for 2+ days, card or app otherwise", () => {
  expect(recommendFares(metroOnlyTrip, 3).filter((o) => o.recommended).map((o) => o.id)).toEqual(["busan_metro_app"]);
  expect(new Set(recommendFares(metroOnlyTrip, 1).filter((o) => o.recommended).map((o) => o.id))).toEqual(new Set(["transit_card", "busan_metro_app"]));
  expect(recommendFares(metroOnlyTrip).some((o) => o.id === "cash_machine")).toBe(true);
});
