import { findRoute } from "../../../core/route/astar";
import { stations, trips } from "../../../data";
import { AR_HANDOFF, arParams, arStartAt, arTarget, resumeStep } from "../handoff";

test("every handoff maps a photo station to a drawable AR route on a VPS map", () => {
  for (const [id, h] of Object.entries(AR_HANDOFF)) {
    const photo = stations[id];
    const ar = stations[h.station];
    expect(photo.vpsMapId).toBeUndefined(); // otherwise AR would run on the unaligned photo-route positions
    expect(ar.vpsMapId).toBeTruthy();
    for (const [entry, start] of Object.entries(h.entries)) {
      expect(photo.nodes.some((n) => n.id === entry)).toBe(true);
      expect(findRoute(ar, start, h.to)?.length).toBeGreaterThan(0);
    }
    for (const [arNode, photoNodes] of Object.entries(h.photoNode)) {
      expect(ar.nodes.some((n) => n.id === arNode)).toBe(true);
      for (const p of photoNodes) expect(photo.nodes.some((n) => n.id === p)).toBe(true);
    }
    expect(ar.nodes.every((n) => n.id in h.photoNode)).toBe(true);
  }
});

test("Seomyeon exit 7 trips run AR on route B from the platform they arrive at", () => {
  const starts: Record<string, string> = {};
  for (const trip of trips) {
    const leg = trip.legs.find((l) => l.kind === "exit");
    if (leg?.kind !== "exit" || leg.stationId !== "seomyeon") continue;
    const target = arTarget(stations.seomyeon, leg.fromNodeId, "exit7");
    expect(target).toMatchObject({ station: "seomyeon3b", to: "b_lotte" });
    starts[leg.fromNodeId] = target!.from;
  }
  expect(starts).toEqual({ l2_platform: "b_l2_platform", l1_platform: "b_l1_platform" });
  expect(arTarget(stations.seomyeon, "l2_platform", "exit15")).toBeNull(); // other exits: photo guide only
  expect(arTarget(stations.seomyeon, "l2_platform", "exit7", true)).toBeNull(); // route B is all stairs
  expect(arTarget(stations.s06, "s06_start", "s06_end")).toEqual({ station: "s06", from: "s06_start", to: "s06_end" });
});

test("AR params carry the photo route, and falling back resumes at the matching photo step", () => {
  const photo = { station: "seomyeon", from: "l2_platform", to: "exit7" };
  const p = arParams(arTarget(stations.seomyeon, photo.from, photo.to)!, photo);
  expect(JSON.parse(p.resume)).toEqual(photo);
  const route = findRoute(stations.seomyeon, photo.from, photo.to)!;
  expect(resumeStep(photo, "b_l2_platform")).toBe(0);
  expect(route[resumeStep(photo, "b_l2_hall")].from).toBe("l2_b2_hall");
  expect(route[resumeStep(photo, "b_l1_platform")].from).toBe("l2_b2_hall"); // Line 2 riders' photo route skips Line 1
  expect(route[resumeStep(photo, "b_exit7_9")].from).toBe("b1_west_hall");
  // Switching to AR mid-way starts route B where the rider is, so the first fix's prior is right.
  expect(arStartAt("seomyeon", "l2_b2_hall")).toBe("b_l2_hall");
  expect(arStartAt("seomyeon", "b1_paid_area")).toBe("b_l1_concourse");
  expect(arStartAt("seomyeon", "gates_west")).toBeUndefined();
});
