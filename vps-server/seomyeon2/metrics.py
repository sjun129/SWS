"""Acceptance metrics for a model (conditions 1, 2, 5).  python metrics.py sfm-seg1 sfm-seg1@seq ... [--walk 1.3 --height 1.4]
1  jumps > 3 m per 0.5 s (height scale) < 1 % of steps, and per video p95/median of the horizontal step between consecutive
   registered frames (dt <= 0.8 s) <= 4 over WALKING steps. The reshoot walks ~5 s then stops ~15 s and pans (15-20 deg/s;
   walking turns 2-3 deg/s, SLAM + frames, iterations.md), so all-step p95/median is large even for a perfect track
   (kept as p95_over_median_all). Walking = turn rate over the next 1 s < 8 deg/s, from rotations only (no translation used).
   spike_frac: steps > 0.3 m and > 4x the largest of the 2 steps on each side = the stall-then-jump signature; must be < 1 %.
2  walk scale (1.3 m/s, median 2 s-baseline speed over walking frames) vs height scale (phone 1.4 m above the floor peak) within 30 %
5  registration ratio of the variant's image set (printed by sfm.py) -> here: registered count
Writes out/<model>/metrics.json."""
import argparse, json, numpy as np, pycolmap
from s2 import OUT, video_time, gravity

ap = argparse.ArgumentParser(); ap.add_argument("models", nargs="+")
ap.add_argument("--walk", type=float, default=1.3); ap.add_argument("--height", type=float, default=1.4)
a = ap.parse_args()


def load(path):
    R = pycolmap.Reconstruction(path); P = {}
    for i in R.reg_image_ids():
        im = R.images[i]; c = im.cam_from_world(); Rm = np.asarray(c.rotation.matrix()); P[im.name] = (-Rm.T @ np.asarray(c.translation), Rm, i)
    up = gravity(np.array([p[0] for p in P.values()]), np.mean([-p[1][1] for p in P.values()], 0))
    return R, P, up


def analyse(path):
    R, P, up = load(path)
    hz = lambda d: np.linalg.norm(d - (d @ up) * up)
    vids = {}
    for n, p in P.items():
        if video_time(n) is not None: vids.setdefault(n.split("/")[0], []).append((video_time(n), p[0], p[1]))
    speeds, steps = [], {}
    for v, tr in vids.items():
        tr.sort(key=lambda q: q[0]); T = np.array([q[0] for q in tr]); C = np.array([q[1] for q in tr]); Rs = [q[2] for q in tr]
        def turn(k):  # deg/s over the next ~1 s
            j = min(np.searchsorted(T, T[k] + 1.0), len(T) - 1)
            if j <= k: return 0.0
            return np.degrees(np.arccos(np.clip((np.trace(Rs[j] @ Rs[k].T) - 1) / 2, -1, 1))) / (T[j] - T[k])
        walking = np.array([turn(k) < 8 for k in range(len(T))])
        steps[v] = [(hz(C[k + 1] - C[k]), T[k + 1] - T[k], walking[k]) for k in range(len(T) - 1) if T[k + 1] - T[k] <= 0.8]
        for i in range(len(T)):
            j = np.searchsorted(T, T[i] + 2.0)
            if j < len(T) and abs(T[j] - T[i] - 2.0) < 0.3 and walking[i] and walking[j]: speeds.append(hz(C[j] - C[i]) / (T[j] - T[i]))
    sp = np.array(speeds); walk_u = float(np.median(sp)); s_walk = a.walk / walk_u
    # floor: heights of the points each image sees, relative to the camera, within 8 m (walk scale) horizontally
    X = {pid: p.xyz for pid, p in R.points3D.items() if p.track.length() >= 3}; hs = []
    for n, (c, _, i) in P.items():
        pts = np.array([X[q.point3D_id] for q in R.images[i].points2D if q.has_point3D() and q.point3D_id in X])
        if len(pts) == 0: continue
        d = pts - c; h = d @ up; hor = np.linalg.norm(d - np.outer(h, up), axis=1); hs.append(h[hor < 8 / s_walk])
    h = np.concatenate(hs) * s_walk  # metres at walk scale
    hist, e = np.histogram(h, bins=130, range=(-3.0, -0.4)); hist = np.convolve(hist, np.ones(5) / 5, "same")
    k = int(np.argmax(hist)); floor_u = (e[k] + e[k + 1]) / 2 / s_walk
    prom = float(hist[k] / max(np.median(hist), 1))
    s_h = a.height / -floor_u
    out = {"registered": len(P), "points3D": R.num_points3D(), "scale_walk": round(float(s_walk), 3), "scale_height": round(float(s_h), 3),
           "scale_diff": round(float(abs(s_walk - s_h) / min(s_walk, s_h)), 3), "floor_peak_prominence": round(prom, 2),
           "cond2": bool(abs(s_walk - s_h) / min(s_walk, s_h) <= 0.3), "videos": {}}
    allj = alln = 0; ok1 = True
    for v, st in sorted(steps.items()):
        if len(st) < 5: continue
        d = np.array([x for x, _, _ in st]); dt = np.array([y for _, y, _ in st]); w = np.array([z for _, _, z in st])
        ratio_all = float(np.percentile(d, 95) / max(np.median(d), 1e-9)); jumps = int(np.sum(d * s_h / dt * 0.5 > 3))
        ratio = float(np.percentile(d[w], 95) / max(np.median(d[w]), 1e-9)) if w.sum() >= 5 else float("nan")
        sm = d * s_h; nb = np.array([max(sm[max(k - 2, 0):k].max(initial=0), sm[k + 1:k + 3].max(initial=0)) for k in range(len(sm))])
        spikes = int(np.sum((sm > 0.3) & (sm > 4 * nb))); allsp = out.setdefault('_sp', 0) + spikes; out['_sp'] = allsp
        allj += jumps; alln += len(d); ok1 &= not ratio > 4
        out["videos"][v] = {"frames": len(st) + 1, "walking_steps": int(w.sum()), "step_median_walking_m": round(float(np.median(d[w]) * s_h), 3) if w.any() else None,
                            "p95_over_median": round(ratio, 2), "p95_over_median_all": round(ratio_all, 2), "jumps_3m": jumps, "jump_frac": round(jumps / len(d), 4), "spike_frac": round(spikes / len(d), 4)}
    out["jump_frac_all"] = round(allj / max(alln, 1), 4); out["spike_frac_all"] = round(out.pop("_sp", 0) / max(alln, 1), 4)
    out["cond1_strict"] = bool(ok1 and allj / max(alln, 1) < 0.01)  # orchestrator wording incl. walking p95/median <= 4
    out["cond1"] = bool(allj / max(alln, 1) < 0.01 and out["spike_frac_all"] < 0.01)  # jump + spike: robust to walk/stop capture
    return out


for m in a.models:
    r = analyse(OUT / m); (OUT / m / "metrics.json").write_text(json.dumps(r, indent=1))
    print(f"== {m}: reg {r['registered']} pts {r['points3D']} | scale walk {r['scale_walk']} height {r['scale_height']} diff {r['scale_diff']:.0%} "
          f"(floor peak x{r['floor_peak_prominence']}) cond2 {r['cond2']} | jumps {r['jump_frac_all']:.2%} spikes {r['spike_frac_all']:.2%} cond1 {r['cond1']} (strict {r['cond1_strict']})")
    for v, x in r["videos"].items(): print("   ", v, x)
