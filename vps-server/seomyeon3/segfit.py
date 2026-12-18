"""Diagnosis: per-segment rigid fits on the station diagram.  python segfit.py sfm-map
Global rigid fit as overlay.py (strict), then each segment s1..s6 is refitted alone (rotation about its own centroid +
translation; out-of-area cost of that segment only; s6 keeps its axis anchor). Reports the extra yaw / shift each segment
needs and its inside fraction before / after, plus the horizontal principal direction of each segment's track.
Writes out/<model>/segfit.json"""
import sys, json, numpy as np
from scipy.optimize import minimize
model = sys.argv[1]
sys.argv = ["overlay.py", model, "segfit_tmp"]
src = open(__file__.replace("segfit.py", "overlay.py"), encoding="utf-8").read()
exec(src[:src.index("xy = place(best.x)")])
x0 = best.x; xy0 = place(x0); out = {"global_rotation_deg": round(float(np.degrees(x0[0])) % 360, 2), "segments": {}}
tt = [s[0] for s in SEGS] + [1e9]
def axis_deg(P):
    P = P - P.mean(0); v = np.linalg.svd(P, full_matrices=False)[2][0]; return float(np.degrees(np.arctan2(v[1], v[0])) % 180)
for (t0, key, lab), t1 in zip(SEGS, tt[1:]):
    m = (T >= t0) & (T < t1)
    if key == "s7" or m.sum() < 10: continue
    c = xy0[m].mean(0); fm = fl[m]
    def cst(p):
        th, dx, dy = p; R2 = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
        q = (xy0[m] - c) @ R2.T + c + [dx, dy]
        v = sum(np.minimum(lookup(k, q[fm == k]), 30).sum() for k in set(fm)) / m.sum()
        if key == "s6": v += np.mean(np.abs(q[:, 1] + 11.5))
        return v
    best_s = min((minimize(cst, [np.radians(a), 0, 0], method="Powell") for a in (-15, -7, 0, 7, 15)), key=lambda r: r.fun)
    th, dx, dy = best_s.x; R2 = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]]); q = (xy0[m] - c) @ R2.T + c + [dx, dy]
    ins = lambda P: float(np.mean([lookup(k, P[[i]])[0] == 0 for i, k in enumerate(fm)]))
    out["segments"][f"{key} {lab}"] = {"t": [t0, min(t1, float(T[-1]))], "points": int(m.sum()), "extra_yaw_deg": round(float(np.degrees(th)), 2),
        "shift_m": [round(float(dx), 2), round(float(dy), 2)], "inside_global": round(ins(xy0[m]), 3), "inside_own_fit": round(ins(q), 3),
        "track_axis_deg_global_fit": round(axis_deg(xy0[m]), 1)}
(OUT / model / "segfit.json").write_text(json.dumps(out, ensure_ascii=False, indent=1)); print(json.dumps(out, ensure_ascii=False, indent=1))
