/** VPS localization client (FR-VPS-01/02/11, API §7.1). */
import type { Pose, Vec3 } from "../types.ts";

export interface Intrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface LocalizeRequest {
  /** Local file URI of a JPEG, long side <= 1024 px (NFR-PERF-05). */
  imageUri: string;
  intrinsics: Intrinsics;
  /** AR camera pose (AR_from_cam) at capture time, see geo/align.ts. */
  arPose: Pose;
  mapId: string; // e.g. "seomyeon-v1"
  /**
   * Optional search area in the map frame: the server only matches map images within radiusM of
   * position (falls back to the whole map if too few). Stops repeated-structure mix-ups (S06 test).
   */
  prior?: { position: Vec3; radiusM: number };
}

export interface LocalizeResult {
  success: boolean;
  /** map_from_cam, server convention (see vpsPoseToMapFromArCamera). Present when success. */
  pose?: Pose;
  confidence?: number;
  inliers?: number;
  /** Server processing time. */
  elapsedMs?: number;
  /** Client-measured request->response time (FR-VPS-09). */
  roundTripMs?: number;
  /** "no_match" | "low_inliers" | "timeout" | "network_error" | "http_<status>" | ... */
  reason?: string;
  /** Whether the server applied the request's prior. */
  priorUsed?: boolean;
}

export interface Localizer {
  localize(req: LocalizeRequest): Promise<LocalizeResult>;
}

export const DEFAULT_TIMEOUT_MS = 5000; // NFR-AVL-03

export class HttpLocalizer implements Localizer {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {}

  async localize(req: LocalizeRequest): Promise<LocalizeResult> {
    const form = new FormData();
    form.append("image", imagePart(req.imageUri) as unknown as Blob);
    form.append("intrinsics", JSON.stringify(req.intrinsics));
    form.append("arPose", JSON.stringify(req.arPose));
    form.append("mapId", req.mapId);
    if (req.prior) form.append("prior", JSON.stringify(req.prior));

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/v1/localize`, {
        method: "POST",
        body: form,
        signal: ctrl.signal,
      });
      const roundTripMs = Date.now() - started;
      if (!res.ok) return { success: false, reason: `http_${res.status}`, roundTripMs };
      const body = (await res.json()) as LocalizeResult;
      return { ...body, success: body.success === true, roundTripMs };
    } catch (e) {
      if (ctrl.signal.aborted) return { success: false, reason: "timeout", roundTripMs: Date.now() - started };
      // Keep the cause: a failure within a few ms means the upload never left the phone (e.g. the image
      // part could not be read), which a bare "network_error" hid in the field test.
      const msg = e instanceof Error ? e.message : String(e);
      const img = `${req.imageUri.slice(0, 32)}…(${req.imageUri.length})`;
      return { success: false, reason: `network_error: ${msg} | img=${img}`, roundTripMs: Date.now() - started };
    } finally {
      clearTimeout(timer);
    }
  }
}

export interface MockLocalizerOptions {
  /** Pose returned on success. Default: identity (map frame == camera at origin). */
  pose?: Pose;
  /** 0..1, default 1. */
  successRate?: number;
  delayMs?: number;
  confidence?: number;
}

/** Offline stand-in for the VPS server. */
export class MockLocalizer implements Localizer {
  constructor(private readonly opts: MockLocalizerOptions = {}) {}

  async localize(_req: LocalizeRequest): Promise<LocalizeResult> {
    const { pose = { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, successRate = 1, delayMs = 0, confidence = 0.9 } =
      this.opts;
    if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    if (Math.random() >= successRate) return { success: false, reason: "no_match", elapsedMs: delayMs, roundTripMs: delayMs };
    return { success: true, pose, confidence, inliers: 300, elapsedMs: delayMs, roundTripMs: delayMs };
  }
}

export type LocalizerConfig = { kind: "http"; baseUrl: string; timeoutMs?: number } | ({ kind: "mock" } & MockLocalizerOptions);

export function createLocalizer(config: LocalizerConfig): Localizer {
  return config.kind === "http" ? new HttpLocalizer(config.baseUrl, config.timeoutMs) : new MockLocalizer(config);
}

/**
 * The multipart "image" part. Expo SDK 58 replaces global fetch with expo/fetch, whose FormData
 * encoder only accepts strings, Blobs or File-like objects with `bytes()`; React Native's
 * `{ uri, name, type }` descriptor fails on device with "Unsupported FormDataPart implementation"
 * before any request is sent (field test: network_error after 2 ms). Frames arrive as base64
 * `data:` URIs (see ar/capture.ts), so decode them in memory; anything else keeps the RN descriptor.
 */
export function imagePart(imageUri: string): object {
  const comma = imageUri.indexOf(",");
  if (!imageUri.startsWith("data:") || comma < 0) return { uri: imageUri, name: "frame.jpg", type: "image/jpeg" };
  const binary = atob(imageUri.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { name: "frame.jpg", type: "image/jpeg", size: bytes.length, bytes: async () => bytes };
}
