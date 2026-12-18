"""Steps 6-7: checks on out/sfm-map (+ out/sfm-seg*): registration, scale, jumps, per-segment consistency,
top/side-view PNGs.  python check.py [--walk 1.3] [--height 1.4]   -> out/check.json, out/traj_*.png
Scale evidence (both from the data, no hand-picked frames):
  height: phone height above the floor, via the floor peak of (point - camera)·up over the points each image sees
  walk:   median horizontal camera speed while moving in the two walking segments vs a normal walking pace"""
import argparse, json, numpy as np, pycolmap, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from s2 import D, OUT, SEGS, manifest, segment_of, video_time, map_images

ap = argparse.ArgumentParser()
ap.add_argument("--walk", type=float, default=1.3, help="assumed walking speed m/s")
ap.add_argument("--height", type=float, default=1.4, help="assumed phone height m")
a = ap.parse_args()
fm.fontManager.addfont(str(D / "fonts/malgun.ttf")); plt.rcParams["axes.unicode_minus"] = False; plt.rcParams["font.family"] = fm.FontProperties(fname=str(D / "fonts/malgun.ttf")).get_name()
COL = dict(zip(SEGS, ["tab:red", "tab:blue", "tab:green"]))
man = manifest()


def poses(r):
    P = {}
    for im in r.images.values():
        c = im.cam_from_world() if callable(im.cam_from_world) else im.cam_from_world
        R = np.asarray(c.rotation.matrix()); P[im.name] = (-R.T @ np.asarray(c.translation), R)
    return P


R = pycolmap.Reconstruction(OUT / "sfm-map"); P = poses(R); names = map_images()
up = np.mean([-p[1][1] for p in P.values()], 0); up /= np.linalg.norm(up)
res = {"registered": len(P), "map_images": len(names), "ratio": round(len(P) / len(names), 4),
       "per_segment": {s: [sum(segment_of(n, man) == s for n in P), sum(segment_of(n, man) == s for n in names)] for s in SEGS}}


def tracks(seg=None):  # per video: sorted (t, centre)
    out = {}
    for n, (c, _) in P.items():
        t = video_time(n)
        if t is not None and (seg is None or segment_of(n, man) in seg): out.setdefault(n.split("/")[0], []).append((t, c))
    return {v: sorted(x, key=lambda q: q[0]) for v, x in out.items()}


# --- scale: walking speed (units/s over ~2 s baselines, moving part only) ---
sp = {}
for s in SEGS:
    v = []
    for tr in tracks({s}).values():
        T = np.array([q[0] for q in tr]); C = np.array([q[1] for q in tr])
        for i in range(len(T)):
            j = np.searchsorted(T, T[i] + 2.0)
            if j < len(T) and abs(T[j] - T[i] - 2.0) < 0.3:
                d = C[j] - C[i]; v.append(np.linalg.norm(d - (d @ up) * up) / (T[j] - T[i]))
    v = np.array(v); sp[s] = float(np.median(v[v > np.percentile(v, 40)])) if len(v) > 20 else float("nan")
walk_u = np.nanmedian([sp[SEGS[0]], sp[SEGS[1]]]); s_walk = a.walk / walk_u

# --- scale: camera height above the floor seen in each image ---
X = {pid: p.xyz for pid, p in R.points3D.items() if p.track.length() >= 3}
hs = {s: [] for s in SEGS}
for im in R.images.values():
    c, Rm = P[im.name]
    pts = np.array([X[p.point3D_id] for p in im.points2D if p.has_point3D() and p.point3D_id in X])
    if len(pts) == 0: continue
    d = pts - c; h = d @ up; hor = np.linalg.norm(d - np.outer(h, up), axis=1)
    hs[segment_of(im.name, man)].append(h[(hor < 6 / s_walk) & (h < 0)])


def floor_peak(h):
    h = np.concatenate(h); lo = -3.0 / s_walk
    hist, e = np.histogram(h, bins=150, range=(lo, 0)); hist = np.convolve(hist, np.ones(5) / 5, "same")
    k = np.argmax(hist[: int(150 * 0.85)])  # ignore the bin pile-up right at camera height
    return float((e[k] + e[k + 1]) / 2), hist, e


fl = {s: floor_peak(hs[s])[0] for s in SEGS}
h_all, hist, edges = floor_peak(sum(hs.values(), []))
s_height = a.height / -h_all
res["scale"] = {"walk_units_per_s": sp, "walk_scale_m_per_unit": round(s_walk, 3), "assumed_walk_mps": a.walk,
                "floor_below_camera_units": {**fl, "all": h_all}, "height_scale_m_per_unit": round(s_height, 3),
                "assumed_height_m": a.height, "camera_height_m_at_height_scale_per_segment": {k: round(-v * s_height, 2) for k, v in fl.items()},
                "walk_mps_at_height_scale_per_segment": {k: round(v * s_height, 2) for k, v in sp.items()}}
S = s_height
plt.figure(figsize=(7, 3)); plt.plot((edges[:-1] + edges[1:]) / 2 * S, hist); plt.axvline(h_all * S, c="r")
plt.xlabel("점 높이 - 카메라 높이 (m, 높이 기준 스케일)"); plt.ylabel("점 수"); plt.title("바닥 피크 (카메라 아래)"); plt.tight_layout()
plt.savefig(OUT / "floor_hist.png", dpi=120); plt.close()

# --- jumps: consecutive registered frames of one video, <= 1 s apart ---
jumps = []
for v, tr in tracks().items():
    rot = {video_time(n): P[n][1] for n in P if n.startswith(v + "/")}
    for (t0, c0), (t1, c1) in zip(tr, tr[1:]):
        if t1 - t0 > 1.0: continue
        mps = np.linalg.norm(c1 - c0) * S / (t1 - t0)
        ang = np.degrees(np.arccos(np.clip((np.trace(rot[t1] @ rot[t0].T) - 1) / 2, -1, 1)))
        if mps > 3.0 or ang > 90: jumps.append([v, t0, t1, round(float(mps), 1), round(float(ang))])
res["jumps_over_3mps_or_90deg"] = jumps

# --- plane coordinates: PCA of horizontal centres ---
C = np.array([p[0] for p in P.values()]); mu = C.mean(0)
Hc = (C - mu) - np.outer((C - mu) @ up, up); ax1 = np.linalg.svd(Hc, full_matrices=False)[2][0]; ax2 = np.cross(up, ax1)
xy = lambda c: np.array([(c - mu) @ ax1, (c - mu) @ ax2]) * S
z = lambda c: (c - mu) @ up * S


def draw(axs, Pd, seg_filter=None, color=None, label=True, lw=1.0, alpha=1.0, xf=lambda c: c):
    done = set()
    for n in sorted(Pd, key=lambda n: (n.split("/")[0], video_time(n) or 0)):
        s = segment_of(n, man)
        if seg_filter and s not in seg_filter: continue
        col = color or COL[s]
        if n.startswith("photos/"):
            q = xy(xf(Pd[n][0])); axs[0].scatter(*q, s=6, c=col, marker="o", alpha=alpha, edgecolors="none")
            axs[1].scatter(q[0], z(xf(Pd[n][0])), s=6, c=col, alpha=alpha, edgecolors="none")
    vids = {}
    for n in Pd:
        t = video_time(n)
        if t is not None and (not seg_filter or segment_of(n, man) in seg_filter): vids.setdefault(n.split("/")[0], []).append((t, n))
    for v, tn in sorted(vids.items()):
        tn.sort(); s = segment_of(tn[0][1], man); col = color or COL[s]
        Q = np.array([xy(xf(Pd[n][0])) for _, n in tn]); Z = np.array([z(xf(Pd[n][0])) for _, n in tn]); T = np.array([t for t, _ in tn])
        br = np.where(np.diff(T) > 3.0)[0] + 1  # do not draw across registration gaps
        for k, (i, j) in enumerate(zip(np.r_[0, br], np.r_[br, len(T)])):
            lab = f"{s} ({v})" if label and k == 0 and s not in done else None
            if lab: done.add(s)
            axs[0].plot(Q[i:j, 0], Q[i:j, 1], c=col, lw=lw, alpha=alpha, label=lab); axs[1].plot(Q[i:j, 0], Z[i:j], c=col, lw=lw, alpha=alpha)


fig, axs = plt.subplots(2, 1, figsize=(14, 14), gridspec_kw={"height_ratios": [3, 1]})
draw(axs, P)
for n, (c, _) in P.items():
    if (t := video_time(n)) is not None and any(j[0] == n.split("/")[0] and j[1] == t for j in jumps):
        axs[0].scatter(*xy(c), s=40, facecolors="none", edgecolors="k")
axs[0].set_aspect("equal"); axs[0].grid(alpha=.3); axs[0].legend(loc="best", fontsize=9)
axs[0].set_title(f"서면역 재촬영 지도 (위에서 본 궤적) — 등록 {len(P)}/{len(names)}장, 스케일 {S:.2f} m/unit, 점프 {len(jumps)}건 (검은 원)\n선=동영상 프레임, 점=사진")
axs[0].set_xlabel("주축 (m)"); axs[0].set_ylabel("수평 직교축 (m)")
axs[1].grid(alpha=.3); axs[1].set_xlabel("주축 (m)"); axs[1].set_ylabel("높이 (m)"); axs[1].set_title("옆에서 본 궤적 (층 구분 확인)")
plt.tight_layout(); plt.savefig(OUT / "traj_map.png", dpi=110); plt.close()

# --- per-segment models aligned (Sim3, RANSAC on shared camera centres) onto the full map ---
res["segments"] = {}
fig, axs = plt.subplots(2, 3, figsize=(21, 10), gridspec_kw={"height_ratios": [3, 1]})
for k, s in enumerate(SEGS):
    try: Rs = pycolmap.Reconstruction(OUT / f"sfm-seg{k}")
    except Exception as e: print(s, "no model", e); continue
    Ps = poses(Rs); common = [n for n in Ps if n in P]
    src = np.array([Ps[n][0] for n in common]); tgt = np.array([P[n][0] for n in common])
    sim = pycolmap.estimate_sim3d_robust(src, tgt, pycolmap.RANSACOptions(max_error=1.0 / S))["tgt_from_src"]
    M = np.asarray(sim.matrix()); f = lambda c, M=M: M[:, :3] @ c + M[:, 3]
    err = np.linalg.norm(np.array([f(c) for c in src]) - tgt, axis=1) * S
    nseg = sum(segment_of(n, man) == s for n in names)
    res["segments"][s] = {"registered_alone": len(Ps), "in_segment": nseg, "registered_in_full": res["per_segment"][s][0], "common": len(common),
                          "err_median_m": round(float(np.median(err)), 2), "err_p90_m": round(float(np.percentile(err, 90)), 2),
                          "frac_over_2m": round(float(np.mean(err > 2)), 3), "frac_over_5m": round(float(np.mean(err > 5)), 3)}
    draw(axs[:, k], P, {s}, color="0.6", label=False, lw=3, alpha=.6)
    draw(axs[:, k], Ps, {s}, color=COL[s], label=False, lw=1, xf=f)
    bad = [n for n, e in zip(common, err) if e > 2]
    if bad: axs[0, k].scatter(*np.array([xy(P[n][0]) for n in bad]).T, s=8, c="k", zorder=5)
    axs[0, k].set_aspect("equal"); axs[0, k].grid(alpha=.3); axs[1, k].grid(alpha=.3)
    axs[0, k].set_title(f"{s}: 단독 복원(색) vs 전체 지도(회색)\n오차 중앙값 {np.median(err):.2f} m, 90% {np.percentile(err, 90):.2f} m, >2 m {np.mean(err > 2):.1%} (검은 점)")
plt.tight_layout(); plt.savefig(OUT / "traj_segments.png", dpi=100); plt.close()
(OUT / "check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
print(json.dumps(res, ensure_ascii=False, indent=1))
