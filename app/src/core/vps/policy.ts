/** Relocalization and fallback rules (FR-VPS-06/07, FR-AR-06, NFR-RES-03). Pure functions. */
import type { Node, Vec3 } from "../types.ts";
import type { LocalizeResult } from "./localizer.ts";

export interface VpsPolicyConfig {
  /** Relocalize after moving this far (AR frame, m) since the last accepted fix. */
  relocalizeDistanceM: number;
  /** ...or this long (ms) since it, so drift is corrected continuously even when standing still. */
  relocalizeIntervalMs: number;
  /** Consecutive failed/rejected attempts before asking the user (photo guide or retry). Never auto-switches. */
  maxConsecutiveFailures: number;
  /** Results below this confidence are discarded. Placeholder until the PoC fixes it (OPEN-3). */
  minConfidence: number;
  /** AR tracking lost this long -> stop and ask the user (photo guide or retry). */
  trackingLossFallbackMs: number;
  /**
   * Once aligned, a fix more than this far (map frame, m) from where the current alignment says the
   * camera is gets rejected: a jump that big is a repeated-structure mix-up, not real movement.
   */
  maxJumpM: number;
  /**
   * A jump is ignored once. If the very next fix lands within this distance (map frame, m) of it, the two agree and the
   * alignment is what was off (e.g. a poor first fix), so it is accepted. Scattered bad fixes never agree.
   */
  jumpConfirmM: number;
}

export const DEFAULT_VPS_POLICY: VpsPolicyConfig = {
  relocalizeDistanceM: 5, // server answers in ~130 ms, so near-continuous correction is affordable
  relocalizeIntervalMs: 3000,
  maxConsecutiveFailures: 3,
  minConfidence: 0.6,
  trackingLossFallbackMs: 5000,
  maxJumpM: 8,
  jumpConfirmM: 3,
};

export interface VpsState {
  mode: "ar" | "photo";
  /** AR camera position at the last accepted fix; null = not aligned yet (start point). */
  lastFixArPos: Vec3 | null;
  /** Date.now() of the last accepted fix. */
  lastFixAt: number;
  consecutiveFailures: number;
  /** Map position of the fix just rejected as a jump, if the last attempt was one. */
  pendingJump: Vec3 | null;
}

/** Also the state for "try AR again" and resuming from photo mode (FR-AR-07): forces a fresh localization. */
export function initialVpsState(): VpsState {
  return { mode: "ar", lastFixArPos: null, lastFixAt: 0, consecutiveFailures: 0, pendingJump: null };
}

/**
 * Whether to send a localize request now. The caller must not call localize while a request
 * is in flight and keeps rendering with the previous alignment meanwhile (FR-VPS-08).
 */
export function shouldRelocalize(
  state: VpsState,
  arPos: Vec3,
  arrivedAt: Node | null = null,
  cfg: VpsPolicyConfig = DEFAULT_VPS_POLICY,
  now: number = Date.now(),
): boolean {
  if (state.mode !== "ar") return false;
  if (!state.lastFixArPos) return true; // start point
  if (state.consecutiveFailures > 0) return true; // retry after a discarded result
  if (arrivedAt?.relocalize) return true; // junction etc.
  if (now - state.lastFixAt >= cfg.relocalizeIntervalMs) return true;
  const [a, b] = [arPos, state.lastFixArPos];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= cfg.relocalizeDistanceM;
}

/** Whether a result may update the alignment. */
export function isAcceptable(result: LocalizeResult, cfg: VpsPolicyConfig = DEFAULT_VPS_POLICY): boolean {
  return result.success && !!result.pose && (result.confidence ?? 0) >= cfg.minConfidence;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** True if an accepted-looking fix lands implausibly far from where the current alignment predicts. */
export function isJump(result: LocalizeResult, predictedMapPos: Vec3 | null, cfg: VpsPolicyConfig = DEFAULT_VPS_POLICY): boolean {
  if (!predictedMapPos || !result.pose) return false;
  const [a, b] = [result.pose.position, predictedMapPos];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > cfg.maxJumpM;
}

/**
 * Next state after a localize result. `arPosAtCapture` is the AR camera position sent in the
 * request. `predictedMapPos` is that position mapped through the current alignment (null before the
 * first fix). When `accepted`, the caller recomputes T_ar_from_map with computeArFromMap().
 */
export function nextVpsState(
  state: VpsState,
  result: LocalizeResult,
  arPosAtCapture: Vec3,
  cfg: VpsPolicyConfig = DEFAULT_VPS_POLICY,
  predictedMapPos: Vec3 | null = null,
  now: number = Date.now(),
): { state: VpsState; accepted: boolean } {
  const ok = isAcceptable(result, cfg);
  const jump = ok && isJump(result, predictedMapPos, cfg);
  const confirmed = jump && !!state.pendingJump && dist(result.pose!.position, state.pendingJump) <= cfg.jumpConfirmM;
  if (ok && (!jump || confirmed)) {
    return { accepted: true, state: { ...state, lastFixArPos: arPosAtCapture, lastFixAt: now, consecutiveFailures: 0, pendingJump: null } };
  }
  const consecutiveFailures = state.consecutiveFailures + 1;
  const mode = consecutiveFailures >= cfg.maxConsecutiveFailures ? "photo" : state.mode;
  return { accepted: false, state: { ...state, consecutiveFailures, mode, pendingJump: jump ? result.pose!.position : null } };
}

/** FR-AR-06: `lostForMs` = time since AR tracking became limited/unavailable. */
export function trackingLossTimedOut(lostForMs: number, cfg: VpsPolicyConfig = DEFAULT_VPS_POLICY): boolean {
  return lostForMs >= cfg.trackingLossFallbackMs;
}
