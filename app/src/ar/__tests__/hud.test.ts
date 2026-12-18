import { quatFromAxisAngle } from "../../core/geo/align";
import type { Pose } from "../../core/types";
import { bearingTo, compassOffset, facingYaw, headingFromMap, smoothHeading } from "../hud";

const ID: Pose = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };

test("camera looking -z: ahead, right, left, behind", () => {
  expect(bearingTo(ID, ID, [0, 0, -5])).toBeCloseTo(0);
  expect(bearingTo(ID, ID, [5, 0, 0])).toBeCloseTo(Math.PI / 2);
  expect(bearingTo(ID, ID, [-5, 0, 0])).toBeCloseTo(-Math.PI / 2);
  expect(Math.abs(bearingTo(ID, ID, [0, 0, 5]))).toBeCloseTo(Math.PI);
});

test("camera turned 90° left (yaw +90° about y) sees -x ahead", () => {
  const cam: Pose = { position: [1, 0, 1], rotation: quatFromAxisAngle([0, 1, 0], Math.PI / 2) };
  expect(bearingTo(cam, ID, [-4, 0, 1])).toBeCloseTo(0);
  expect(bearingTo(cam, ID, [1, 0, -4])).toBeCloseTo(Math.PI / 2);
});

test("map is shifted into the AR frame first", () => {
  const arFromMap: Pose = { position: [10, 0, 0], rotation: [0, 0, 0, 1] };
  expect(bearingTo(ID, arFromMap, [-10, 0, -3])).toBeCloseTo(0);
});

describe("headingFromMap", () => {
  const STATION_NORTH = [0, -1] as const; // x east, z south

  test("camera looking -z in a station-style frame faces north; turned 90° left faces west", () => {
    expect(headingFromMap(ID, ID, STATION_NORTH)).toBeCloseTo(0);
    const left: Pose = { position: [3, 0, 2], rotation: quatFromAxisAngle([0, 1, 0], Math.PI / 2) };
    expect(headingFromMap(left, ID, STATION_NORTH)).toBeCloseTo(-Math.PI / 2);
    const right: Pose = { position: [0, 0, 0], rotation: quatFromAxisAngle([0, 1, 0], -Math.PI / 2) };
    expect(headingFromMap(right, ID, STATION_NORTH)).toBeCloseTo(Math.PI / 2);
  });

  test("uses the map's own north and the AR alignment", () => {
    // Map north along +x makes +z east, so a camera looking -z faces west (-90°).
    expect(headingFromMap(ID, ID, [1, 0])).toBeCloseTo(-Math.PI / 2);
    // AR frame yawed 90° from the map: the same AR pose looks along a different map direction.
    const arFromMap: Pose = { position: [5, 0, 5], rotation: quatFromAxisAngle([0, 1, 0], Math.PI / 2) };
    // camera looks -z in AR = map direction R^-1(-z) = +x  -> north in station-style frame means east (+90°).
    expect(headingFromMap(ID, arFromMap, STATION_NORTH)).toBeCloseTo(Math.PI / 2);
  });

  test("pitching the phone up or down does not change the heading", () => {
    const pitched: Pose = { position: [0, 0, 0], rotation: quatFromAxisAngle([1, 0, 0], 0.6) };
    expect(headingFromMap(pitched, ID, STATION_NORTH)).toBeCloseTo(0);
  });
});

test("smoothHeading eases toward the reading and crosses north the short way", () => {
  expect(smoothHeading(null, 1)).toBe(1);
  expect(smoothHeading(0, 1, 0.5)).toBeCloseTo(0.5);
  const near = (deg: number) => (deg * Math.PI) / 180;
  // 350° -> 10°: moves +10° (half of +20°), not -170°.
  expect(smoothHeading(near(350), near(10), 0.5)).toBeCloseTo(near(360));
});

describe("compass before alignment", () => {
  const up = quatFromAxisAngle([1, 0, 0], 0); // AR posture: phone upright, camera looks -z
  const flat = quatFromAxisAngle([1, 0, 0], -Math.PI / 2); // screen up, camera looks at the floor, top edge along -z

  test("facing = camera direction when upright, top edge when flat", () => {
    expect(facingYaw({ position: [0, 0, 0], rotation: up })).toBeCloseTo(0);
    expect(facingYaw({ position: [0, 0, 0], rotation: flat })).toBeCloseTo(0);
    const turned = quatFromAxisAngle([0, 1, 0], -Math.PI / 2); // turned right
    expect(facingYaw({ position: [0, 0, 0], rotation: turned })).toBeCloseTo(Math.PI / 2);
  });

  test("offset only from a tilted phone; AR yaw + offset = compass heading", () => {
    expect(compassOffset({ position: [0, 0, 0], rotation: up }, 1)).toBeNull(); // top edge points at the sky
    const cam: Pose = { position: [0, 0, 0], rotation: flat };
    const off = compassOffset(cam, Math.PI / 3)!; // compass says 60° while the top edge is AR yaw 0
    expect(off).toBeCloseTo(Math.PI / 3);
    // Lift the phone up and turn right 90°: heading = 60° + 90°.
    const lifted: Pose = { position: [0, 0, 0], rotation: quatFromAxisAngle([0, 1, 0], -Math.PI / 2) };
    expect(facingYaw(lifted) + off).toBeCloseTo((150 * Math.PI) / 180);
  });
});
