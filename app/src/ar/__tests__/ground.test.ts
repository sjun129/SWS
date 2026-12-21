import type { ViroAnchor } from "@reactvision/react-viro";
import { floorAt, groundPath } from "../ground";

const plane: ViroAnchor = {
  type: "plane", anchorId: "a", position: [0, -1.4, 0], rotation: [0, 0, 0],
  scale: [1, 1, 1], width: 3, height: 4, alignment: "HorizontalUpward",
};

test("use a nearby floor, reject vertical, distant, tiny and elevated surfaces", () => {
  const invalid: ViroAnchor[] = [
    { ...plane, alignment: "Vertical" }, { ...plane, position: [12, -1.3, 0] },
    { ...plane, width: 0.2 }, { ...plane, position: [0, -0.5, 0] },
    { ...plane, classification: "Table" },
  ];
  expect(floorAt([0, 0, 0], invalid)).toEqual({ y: -1.3, detected: false });
  expect(floorAt([0, 0, 0], [...invalid, plane])).toEqual({ y: -1.4, detected: true });
});

test("trim walked portion, start under phone and rejoin even on a long edge", () => {
  const { path, pull } = groundPath([[0, 3, 0], [0, 3, 30]], [1, 1.3, 5], 0);
  expect(pull).toBe(1);
  expect(path[0]).toEqual([1, 0, 5]);
  expect(path[4][0]).toBeGreaterThan(0.5);
  expect(path[5][0]).toBeLessThan(0.5);
  expect(path[9]).toEqual([0, 0, 14]);
  expect(path.at(-1)).toEqual([0, 0, 30]);
});

test("cap lateral pull and preserve the stair rise across multiple edges", () => {
  const { path, pull } = groundPath([[0, 1, 0], [0, 1, 2], [0, 4, 6], [0, 4, 15]], [4, 0, 0], -1);
  expect(pull).toBe(2);
  expect(path[0]).toEqual([2, -1, 0]);
  expect(path.at(-1)).toEqual([0, 2, 15]);
  expect(path).toContainEqual([0, 2, 8]);
});
