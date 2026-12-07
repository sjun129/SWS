import { quatFromAxisAngle, quatMul, rotate } from "../../core/geo/align";
import type { Quat, Vec3 } from "../../core/types";
import { poseFromColumnMajor, poseFromForwardUp } from "../camera";

const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
/** q and -q are the same rotation. */
const sameRot = (a: Quat, b: Quat) => close(a.map((v) => v * (Math.sign(a[3] * b[3]) || 1)), b);

test("identity: looking down -z with +y up", () => {
  const p = poseFromForwardUp([1, 2, 3], [0, 0, -1], [0, 1, 0]);
  close(p.position, [1, 2, 3]);
  sameRot(p.rotation, [0, 0, 0, 1]);
});

test("90° yaw to the left: forward -x", () => {
  sameRot(poseFromForwardUp([0, 0, 0], [-1, 0, 0], [0, 1, 0]).rotation, quatFromAxisAngle([0, 1, 0], Math.PI / 2));
});

test("forward/up roundtrip for arbitrary rotations, also with skewed up", () => {
  for (const q of [
    quatFromAxisAngle([0.3, 1, -0.2], 2.1),
    quatMul(quatFromAxisAngle([1, 0, 0], -0.7), quatFromAxisAngle([0, 0, 1], 0.4)),
    quatFromAxisAngle([1, 0, 0], Math.PI), // trace < 0 branch
  ]) {
    const f = rotate(q, [0, 0, -1]);
    const u = rotate(q, [0, 1, 0]);
    sameRot(poseFromForwardUp([0, 0, 0], f, u).rotation, q);
    const skewed: Vec3 = [u[0] + 0.05 * f[0], u[1] + 0.05 * f[1], u[2] + 0.05 * f[2]];
    sameRot(poseFromForwardUp([0, 0, 0], f, skewed).rotation, q);
  }
});

test("column-major 4x4 -> pose", () => {
  const q = quatFromAxisAngle([0.2, 1, 0.1], -2.3);
  const [x, y, z] = [rotate(q, [1, 0, 0]), rotate(q, [0, 1, 0]), rotate(q, [0, 0, 1])];
  const m = [...x, 0, ...y, 0, ...z, 0, 4, 5, 6, 1];
  const p = poseFromColumnMajor(m);
  close(p.position, [4, 5, 6]);
  sameRot(p.rotation, q);
});
