import type { Node } from "../types";
import type { LocalizeResult } from "../vps/localizer";
import { DEFAULT_VPS_POLICY, initialVpsState, isJump, nextVpsState, shouldRelocalize, trackingLossTimedOut } from "../vps/policy";

const ok: LocalizeResult = { success: true, pose: { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, confidence: 0.9 };
const fail: LocalizeResult = { success: false, reason: "no_match" };
const junction: Node = { id: "j", type: "junction", name: { en: "J" }, floor: -1, relocalize: true };
const corridor: Node = { ...junction, relocalize: false };

test("localizes at start, then after 5 m, 3 s, or at a relocalize node", () => {
  const cfg = DEFAULT_VPS_POLICY;
  let s = initialVpsState();
  expect(shouldRelocalize(s, [0, 0, 0], null, cfg, 0)).toBe(true);
  s = nextVpsState(s, ok, [0, 0, 0], cfg, null, 1000).state;
  expect(shouldRelocalize(s, [0, 0, 4.9], null, cfg, 1000)).toBe(false);
  expect(shouldRelocalize(s, [0, 0, 5], null, cfg, 1000)).toBe(true);
  expect(shouldRelocalize(s, [0, 0, 1], corridor, cfg, 3999)).toBe(false);
  expect(shouldRelocalize(s, [0, 0, 1], null, cfg, 4000)).toBe(true);
  expect(shouldRelocalize(s, [0, 0, 1], junction, cfg, 1000)).toBe(true);
});

test("low confidence is discarded and retried", () => {
  const s = nextVpsState(initialVpsState(), ok, [0, 0, 0]).state;
  const r = nextVpsState(s, { ...ok, confidence: 0.2 }, [1, 0, 0]);
  expect(r.accepted).toBe(false);
  expect(r.state.lastFixArPos).toEqual([0, 0, 0]); // keeps the old alignment (FR-VPS-08)
  expect(shouldRelocalize(r.state, [1, 0, 0])).toBe(true);
});

test("photo mode (ask the user) after 3 consecutive failures; success resets the count", () => {
  let s = initialVpsState();
  s = nextVpsState(s, fail, [0, 0, 0]).state;
  s = nextVpsState(s, fail, [0, 0, 0]).state;
  expect(s.mode).toBe("ar");
  expect(nextVpsState(s, ok, [0, 0, 0]).state.consecutiveFailures).toBe(0);
  s = nextVpsState(s, fail, [0, 0, 0]).state;
  expect(s.mode).toBe("photo");
  expect(shouldRelocalize(s, [0, 0, 0])).toBe(false);
});

test('"try AR again" after photo mode localizes again and needs 3 new failures to stop', () => {
  let s = initialVpsState();
  for (let i = 0; i < 3; i++) s = nextVpsState(s, fail, [0, 0, 0]).state;
  expect(s.mode).toBe("photo");
  s = initialVpsState(); // what the AR screen's retry sets
  expect(shouldRelocalize(s, [0, 0, 0])).toBe(true);
  s = nextVpsState(nextVpsState(s, fail, [0, 0, 0]).state, fail, [0, 0, 0]).state;
  expect(s.mode).toBe("ar");
});

test("tracking loss and configurable thresholds", () => {
  const cfg = { ...DEFAULT_VPS_POLICY, relocalizeDistanceM: 10, maxConsecutiveFailures: 1, minConfidence: 0.95, trackingLossFallbackMs: 2000 };
  expect(nextVpsState(initialVpsState(), ok, [0, 0, 0], cfg).state.mode).toBe("photo"); // 0.9 < 0.95
  expect(trackingLossTimedOut(4999)).toBe(false);
  expect(trackingLossTimedOut(5000)).toBe(true);
  expect(trackingLossTimedOut(2000, cfg)).toBe(true);
});

test("rejects a fix that jumps far from the predicted position (repeated-structure mix-up)", () => {
  const aligned = nextVpsState(initialVpsState(), ok, [0, 0, 0]).state;
  const far: LocalizeResult = { ...ok, pose: { position: [30, 0, 0], rotation: [0, 0, 0, 1] } };
  const near: LocalizeResult = { ...ok, pose: { position: [3, 0, 1], rotation: [0, 0, 0, 1] } };
  expect(isJump(far, [0, 0, 0])).toBe(true);
  expect(isJump(near, [0, 0, 0])).toBe(false);
  expect(isJump(far, null)).toBe(false); // first fix: nothing to compare with
  const r = nextVpsState(aligned, far, [1, 0, 0], DEFAULT_VPS_POLICY, [0, 0, 0]);
  expect(r.accepted).toBe(false);
  expect(r.state.consecutiveFailures).toBe(1);
  expect(nextVpsState(aligned, near, [1, 0, 0], DEFAULT_VPS_POLICY, [0, 0, 0]).accepted).toBe(true);
});

test("a jump is ignored once, and accepted only when the next fix agrees with it", () => {
  const at = (x: number, z = 0): LocalizeResult => ({ ...ok, pose: { position: [x, 0, z], rotation: [0, 0, 0, 1] } });
  const aligned = nextVpsState(initialVpsState(), ok, [0, 0, 0]).state;
  const cfg = DEFAULT_VPS_POLICY;

  // Line 1 platform case: the alignment came from a fix ~10 m off; the next two (correct) fixes agree -> realign.
  const first = nextVpsState(aligned, at(10), [0, 0, 0], cfg, [0, 0, 0]);
  expect(first.accepted).toBe(false);
  expect(first.state.pendingJump).toEqual([10, 0, 0]);
  const second = nextVpsState(first.state, at(11, 1), [0, 0, 0], cfg, [0, 0, 0]);
  expect(second.accepted).toBe(true);
  expect(second.state).toMatchObject({ consecutiveFailures: 0, pendingJump: null });

  // Scattered bad fixes (stairs, repeated structure) never agree, so the line never jumps.
  const a = nextVpsState(aligned, at(10), [0, 0, 0], cfg, [0, 0, 0]);
  const b = nextVpsState(a.state, at(-12), [0, 0, 0], cfg, [0, 0, 0]);
  expect(b.accepted).toBe(false);
  expect(b.state.pendingJump).toEqual([-12, 0, 0]);
  // A normal (non-jump) failure in between clears the pending jump.
  const c = nextVpsState(a.state, { success: false, reason: "low_inliers" }, [0, 0, 0], cfg, [0, 0, 0]);
  expect(c.state.pendingJump).toBeNull();
  expect(nextVpsState(c.state, at(10.5), [0, 0, 0], cfg, [0, 0, 0]).accepted).toBe(false);
});
