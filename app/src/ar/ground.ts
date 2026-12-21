import type { ViroAnchor } from "@reactvision/react-viro";
import type { Vec3 } from "../core/types.ts";
import { dist, lerp, polylineProgress } from "./route.ts";

export function floorAt(cam: Vec3, planes: Iterable<ViroAnchor>) {
  const estimate = cam[1] - 1.3;
  let best = Infinity;
  let y = estimate;
  for (const a of planes) {
    if (a.type !== "plane" || !a.position || !/^horizontal(upward)?$/i.test(a.alignment ?? "Horizontal")) continue;
    if (a.classification && !/^(floor|unknown|none)$/i.test(a.classification)) continue;
    const [x, h, z] = a.position;
    const w = a.width ?? 0, d = a.height ?? 0;
    // Reject small surfaces and planes on another landing or across the hall.
    if (Math.min(w, d) < 0.5 || Math.abs(h - estimate) > 0.55) continue;
    const angle = -(a.rotation?.[1] ?? 0) * Math.PI / 180;
    const dx = cam[0] - x, dz = cam[2] - z;
    const u = dx * Math.cos(angle) + dz * Math.sin(angle) - (a.center?.[0] ?? 0);
    const v = -dx * Math.sin(angle) + dz * Math.cos(angle) - (a.center?.[2] ?? 0);
    const gap = Math.hypot(Math.max(0, Math.abs(u) - w / 2), Math.max(0, Math.abs(v) - d / 2));
    if (gap > 1.5) continue;
    const score = gap + Math.abs(h - estimate);
    if (score < best) { best = score; y = h; }
  }
  return { y, detected: best < Infinity };
}

// Only the rendered geometry moves. Use one height offset so stairs retain their rise.
export function groundPath(pts: Vec3[], cam: Vec3, floor: number, tracked: number | null = null) {
  const feet: Vec3 = [cam[0], floor, cam[2]];
  const segment = tracked ?? polylineProgress(feet, pts).segment;
  const a = pts[segment] ?? feet, b = pts[segment + 1] ?? a;
  const x = b[0] - a[0], z = b[2] - a[2];
  const t = ((cam[0] - a[0]) * x + (cam[2] - a[2]) * z) / (x*x + z*z || 1);
  const start = lerp(a, b, Math.max(0, Math.min(1, t)));
  const dx = cam[0] - start[0], dz = cam[2] - start[2];
  const offset = Math.hypot(dx, dz);
  const pull = Math.min(2, offset);
  const lift = floor - start[1];
  function place(p: Vec3, distance: number): Vec3 {
    const u = Math.min(1, distance / 9);
    const k = (1 - u*u*(3 - 2*u)) * pull / (offset || 1);
    return [p[0] + k*dx, p[1] + lift, p[2] + k*dz];
  }
  const path = pts.length ? [place(start, 0)] : [];
  const ahead = new Map<Vec3, number>();
  let distance = 0, prev = start;
  if (pts.length && dist(a, start) < 0.01) ahead.set(a, 0);
  for (const p of pts.slice(segment + 1)) {
    if (tracked !== null && distance >= 18) break;
    const length = dist(prev, p);
    // Sample even long, straight edges so the fade finishes at 9 m.
    for (let s = 1; s < length && distance + s < 9; s++) {
      path.push(place(lerp(prev, p, s / length), distance + s));
    }
    if (distance < 9 && distance + length > 9)
      path.push(place(lerp(prev, p, (9 - distance) / length), 9));
    distance += length;
    ahead.set(p, distance);
    if (length > 0) path.push(place(p, distance));
    prev = p;
  }
  return { path, pull, lift, ahead, place };
}
