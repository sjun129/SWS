/**
 * Frame capture for VPS (OPEN-1, FR-VPS-01). The only module that knows how the image, the
 * intrinsics and the AR pose of one camera frame are obtained.
 *
 * Source: ViroReact 3.2.2 `arSceneNavigator.captureVPSQueryFrame(maxSide)` (iOS + Android native).
 * It returns, for the latest AR frame:
 * - `image`: the camera's luma (Y) plane as a base64 JPEG, sensor-native orientation (landscape),
 *   long side <= maxSide, no AR overlays (it is the camera image, not a screenshot).
 * - `fx, fy, cx, cy, width, height`: pinhole intrinsics in pixels for that downscaled image.
 * - `worldFromCamera`: 16 floats, column-major (VROMatrix4f::getArray()), the sensor camera pose
 *   in the AR world frame with OpenGL camera axes. Viro's own VPS client pairs this with a server
 *   T_map_cam in OpenCV axes, i.e. the same contract as core/geo/align.ts.
 * So no screenshot or FOV approximation is needed; image, intrinsics and pose all describe the
 * same sensor frame.
 */
import type { ViroVPSQueryFrameResult } from "@reactvision/react-viro";
import type { Intrinsics, LocalizeRequest } from "../core/vps/localizer.ts";
import { poseFromColumnMajor } from "./camera.ts";

/** NFR-PERF-05: long side <= 1024 px. */
export const CAPTURE_MAX_SIDE = 1024;

export interface FrameSource {
  captureVPSQueryFrame: (maxSide?: number) => Promise<ViroVPSQueryFrameResult>;
}

export type CapturedFrame = Omit<LocalizeRequest, "mapId">;

/** Captures one frame, or returns the reason it could not (reported as a failed localize attempt). */
export async function captureFrame(nav: FrameSource): Promise<CapturedFrame | { error: string }> {
  const f = await nav.captureVPSQueryFrame(CAPTURE_MAX_SIDE);
  if (!f.success) return { error: f.error };
  if (!f.worldFromCamera) return { error: "no_frame_pose" };
  const intrinsics: Intrinsics = { fx: f.fx, fy: f.fy, cx: f.cx, cy: f.cy, width: f.width, height: f.height };
  return {
    // ponytail: grayscale (luma) JPEG only, which SuperPoint/DISK use anyway; a color frame would
    // need a native module. Sent as a data URI so the image never touches disk (NFR-SEC-01):
    // RN Android's RequestBodyUtil decodes `data:` URIs in FormData; iOS goes through RCTNetworking's
    // data: handler (not yet verified on a device).
    imageUri: `data:image/jpeg;base64,${f.image}`,
    intrinsics,
    arPose: poseFromColumnMajor(f.worldFromCamera),
  };
}
