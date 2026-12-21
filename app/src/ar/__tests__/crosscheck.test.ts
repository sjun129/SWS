/**
 * Pins the app's pose convention to vps-mock/server.py. The numbers below were produced by
 * `server.server_pose(AR_POSE)` with the server's DEFAULT_MAP_FROM_AR (see vps-mock/README.md);
 * if either side changes its convention, this test or vps-mock/test_server.py fails.
 */
import { computeArFromMap6Dof, invertPose } from "../../core/geo/align";
import type { Pose } from "../../core/types";

const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

const MAP_FROM_AR: Pose = {
  position: [12.0, -5.0, 30.0],
  rotation: [0.03407745808026771, 0.3407745808026771, 0.017038729040133854, 0.9393727128473789],
};
const AR_POSE: Pose = {
  position: [1.5, 1.4, -2.0],
  rotation: [0.1181202915010523, 0.5906014575052615, -0.05906014575052615, 0.7960837985490559],
};
/** What the mock server answers for AR_POSE. */
const SERVER_POSE: Pose = {
  position: [11.85566682456041, -3.416388836189198, 27.616443074663138],
  rotation: [0.5435385039325252, -0.062041429608396044, -0.830105255364747, -0.10789819632768162],
};

test("computeArFromMap6Dof(server pose) recovers inverse(MAP_FROM_AR)", () => {
  const t = computeArFromMap6Dof(SERVER_POSE, AR_POSE);
  const expected = invertPose(MAP_FROM_AR);
  close(t.position, expected.position);
  const sign = Math.sign(t.rotation[3] * expected.rotation[3]) || 1;
  close(t.rotation.map((v) => v * sign), expected.rotation);
});
