import { composePose, computeArFromMap, computeArFromMap6Dof, alignmentTilt, mapToAr, quatFromAxisAngle, quatMul, yawOnly } from "../geo/align";
import type { Pose, Vec3 } from "../types";

// Truth: a gravity-aligned map yawed 37° from the AR frame and shifted. Phone 1.3 m above the floor, looking
// level along map -z. Floor points 10 m ahead (and 10 m ahead, 2 m to the right) are what the path draws.
const DEG = Math.PI / 180;
const truth: Pose = { rotation: quatFromAxisAngle([0, 1, 0], 37 * DEG), position: [4, -0.7, -9] };
const mapFromCamGl: Pose = { rotation: [0, 0, 0, 1], position: [100, 1.3, 50] };
const arPose = composePose(truth, mapFromCamGl);
const CV: Pose = { rotation: [1, 0, 0, 0], position: [0, 0, 0] };
/** VPS answer with an extra camera-frame rotation error (about camera x = pitch, z = roll). */
const vpsWithError = (axis: Vec3, deg: number) => composePose(composePose(mapFromCamGl, { rotation: quatFromAxisAngle(axis, deg * DEG), position: [0, 0, 0] }), CV);
const AHEAD: Vec3 = [100, 0, 40];
const AHEAD_RIGHT: Vec3 = [102, 0, 40];

function errors(align: Pose, p: Vec3) {
  const got = mapToAr(align, p);
  const want = mapToAr(truth, p);
  return { vertical: Math.abs(got[1] - want[1]), horizontal: Math.hypot(got[0] - want[0], got[2] - want[2]) };
}

test("with an exact VPS pose, 4-DoF and 6-DoF agree with the truth", () => {
  const vps = composePose(mapFromCamGl, CV);
  for (const align of [computeArFromMap(vps, arPose), computeArFromMap6Dof(vps, arPose)]) {
    for (const p of [AHEAD, AHEAD_RIGHT]) {
      const e = errors(align, p);
      expect(e.vertical).toBeLessThan(1e-9);
      expect(e.horizontal).toBeLessThan(1e-9);
    }
  }
});

test.each([
  ["pitch", [1, 0, 0] as Vec3],
  ["roll", [0, 0, 1] as Vec3],
])("a %s error in the VPS pose tilts the path under 6-DoF, not under 4-DoF", (_name, axis) => {
  for (const deg of [1.7, 3, 5]) {
    const vps = vpsWithError(axis, deg);
    for (const p of [AHEAD, AHEAD_RIGHT]) {
      const six = errors(computeArFromMap6Dof(vps, arPose), p);
      const four = errors(computeArFromMap(vps, arPose), p);
      expect(four.vertical).toBeLessThan(1e-9); // tilt no longer reaches the path
      expect(four.horizontal).toBeLessThanOrEqual(six.horizontal + 1e-9);
    }
  }
  // 6-DoF: a 1.7° pitch error lifts or sinks the floor 10 m ahead by ~0.30 m.
  expect(errors(computeArFromMap6Dof(vpsWithError([1, 0, 0], 1.7), arPose), AHEAD).vertical).toBeCloseTo(10 * Math.tan(1.7 * DEG), 2);
});

test("yawOnly keeps just the rotation about +y; alignmentTilt reports what was dropped", () => {
  const q = quatMul(quatFromAxisAngle([1, 0, 0], 3 * DEG), quatFromAxisAngle([0, 1, 0], 50 * DEG));
  const y = yawOnly(q);
  expect(y[0]).toBe(0);
  expect(y[2]).toBe(0);
  const tilt = alignmentTilt(vpsWithError([1, 0, 0], 2), arPose);
  expect(tilt.yawDeg).toBeCloseTo(37, 0);
  expect(Math.hypot(tilt.pitchDeg, tilt.rollDeg)).toBeCloseTo(2, 1);
});

test("report", () => {
  const rows: string[] = [];
  for (const [name, axis] of [["pitch", [1, 0, 0]], ["roll", [0, 0, 1]]] as const) {
    for (const deg of [1.7, 3, 5]) {
      const vps = vpsWithError(axis as Vec3, deg);
      for (const [label, p] of [["10m ahead", AHEAD], ["10m ahead+2m right", AHEAD_RIGHT]] as const) {
        const six = errors(computeArFromMap6Dof(vps, arPose), p as Vec3);
        const four = errors(computeArFromMap(vps, arPose), p as Vec3);
        rows.push(`${name} ${deg}°\t${label}\t6DoF v=${six.vertical.toFixed(2)} h=${six.horizontal.toFixed(2)}\t4DoF v=${four.vertical.toFixed(2)} h=${four.horizontal.toFixed(2)}`);
      }
    }
  }
  console.log(rows.join("\n"));
});
