/** Which localizer the AR screen uses. EXPO_PUBLIC_VPS_URL set -> HTTP server, else offline mock. */
import type { Pose } from "../core/types.ts";
import { createLocalizer, type Localizer } from "../core/vps/localizer.ts";

// Must stay a literal `process.env.EXPO_PUBLIC_*` access: Expo inlines it at bundle time.
export const VPS_URL = process.env.EXPO_PUBLIC_VPS_URL ?? "";

/** `mockPose`: map_from_cam the offline mock answers with (the route start, see ar.tsx). */
export function makeLocalizer(mockPose: Pose): Localizer {
  return VPS_URL
    ? createLocalizer({ kind: "http", baseUrl: VPS_URL })
    : createLocalizer({ kind: "mock", pose: mockPose, delayMs: 600 });
}
