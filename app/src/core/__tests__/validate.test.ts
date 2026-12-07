import { fares, stations, trips } from "../../data";
import type { Station } from "../types";
import { validateAll, validateStation } from "../validate";
import sampleJson from "./fixtures/sample-station.json";
import type { Station as SampleStation } from "../types";
const sample = sampleJson as unknown as SampleStation;

test("sample data passes", () => {
  expect(validateAll(stations, trips, fares)).toEqual([]);
});

test("catches broken data", () => {
  const st = sample;
  const broken: Station = {
    ...st,
    nodes: st.nodes.map((n) => (n.id === "exit5" ? { ...n, pos: undefined, name: { en: "Exit 5" } } : n)),
    edges: [
      ...st.edges.filter((e) => e.to !== "exit5"),
      { from: "b1_exit_hall", to: "ghost", action: "straight", stairs: false, seconds: 5, photo: "", enabled: true },
    ],
  };
  const errors = validateStation(broken).join("\n");
  expect(errors).toMatch(/unknown node "ghost"/);
  expect(errors).toMatch(/missing photo/);
  expect(errors).toMatch(/exit "exit5" unreachable from platform "p2_center"/);
  expect(errors).toMatch(/node "exit5" name: missing zh-Hant/);
  expect(errors).toMatch(/node "exit5" has no valid pos/);
});
