// Pure recommendation logic (FR-TICKET-02). No React, no I/O.
import { fares } from "../../data/index.ts";
import type { TicketOption, Trip } from "../../core/types.ts";

/**
 * Ranks fare options for a trip (facts in data/fares.json, checked 2026-11-30).
 * - Light-rail trips drop every option with `transferAllowed === false` (FR-TRIP-05 / FR-TICKET-02):
 *   single-journey and metro QR tickets (app, WeChat Pay) do not continue onto the Busan-Gimhae
 *   light rail. The transit card is the one option valid on both with a free transfer.
 * - Metro-only trips: the Busan Metro app wins for stays of 2+ days (1-day / 3-day passes),
 *   otherwise transit card and app.
 * - The Visit Busan Pass is an attractions pass with a rechargeable card; fares are not included,
 *   so it is listed but never recommended as a fare option.
 */
export type RankedFare = TicketOption & { recommended: boolean };

export function recommendFares(trip: Trip, stayDays?: number): RankedFare[] {
  const eligible = fares.options.filter((o) => !(trip.usesLightRail && o.transferAllowed === false));
  const multiDay = stayDays !== undefined && stayDays >= 2;
  const recommendedIds = new Set<string>(
    trip.usesLightRail ? ["transit_card"] : multiDay ? ["busan_metro_app"] : ["transit_card", "busan_metro_app"],
  );
  return eligible
    .map((o) => ({ ...o, recommended: recommendedIds.has(o.id) }))
    .sort((a, b) => Number(b.recommended) - Number(a.recommended));
}
