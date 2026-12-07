"""Per-floor Seomyeon: georeferenced official drawings + capture trajectories (compose2) + OSM exits."""
import json, sys, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from PIL import Image
fm.fontManager.addfont("/tmp/malgun.ttf"); plt.rcParams["font.family"] = "Malgun Gothic"; plt.rcParams["axes.unicode_minus"] = False
G = json.load(open("/tmp/seomyeon-georef.json")); ext = G["extent"]
T = json.load(open(sys.argv[2] if len(sys.argv) > 2 else "/tmp/seomyeon-compose2.json"))["trajectories"]
LOC = json.load(open("/tmp/seomyeon-local.json")); EX = {k[4:]: (x, -z) for k, (x, z) in LOC["exits"].items()}
VN = {"v1": "1→2호선 환승 1", "v2": "1→2호선 환승 2", "v3": "1호선 스크린도어", "v4": "1호선 스크린도어 2",
      "v5": "2→1호선 환승", "v6": "2호선 스크린도어", "v7": "자유 이동", "v8": "환승구간"}
VC = dict(zip(sorted(VN), plt.cm.tab10.colors))
floor_of = lambda y: "B1" if y > -6.5 else "B2" if y > -11.5 else "B3"
titles = {"B1": "지하 1층: 대합실 (1호선·2호선 도면)", "B2": "지하 2층: 1호선 승강장 + 2호선 환승홀", "B3": "지하 3층: 2호선 승강장"}
fig, axs = plt.subplots(1, 3, figsize=(30, 11))
for ax, f in zip(axs, ("B1", "B2", "B3")):
    ax.imshow(np.asarray(Image.open(f"/tmp/underlay_{f}.png")), cmap="gray", extent=ext, vmin=0, vmax=255, alpha=.55, zorder=0)
    for k, (x, n) in EX.items():
        ax.scatter(x, n, marker="s", s=60, c="#d33", zorder=3); ax.annotate(f"{k}번", (x, n), xytext=(4, 4), textcoords="offset points", fontsize=10, color="#d33")
    for v in sorted(VN):
        pts = [(t[1], -t[3]) for t in T.get(v, []) if floor_of(t[2]) == f and abs(t[1]) < 250 and abs(t[3]) < 250]
        if pts:
            P = np.array(pts); ax.plot(*P.T, "-", c=VC[v], lw=1.2, alpha=.5, zorder=5); ax.plot(*P.T, "o", ms=4, c=VC[v], label=f"{v} {VN[v]} ({len(P)})", zorder=6)
    ax.set_title(titles[f], fontsize=17); ax.set_aspect("equal"); ax.set_xlim(ext[0], ext[1]); ax.set_ylim(ext[2], ext[3])
    ax.set_xlabel("동쪽 (m)"); ax.set_ylabel("북쪽 (m)"); ax.grid(alpha=.2)
    if ax.get_legend_handles_labels()[0]: ax.legend(loc="lower right", fontsize=11, title="촬영 영상 (1초 = 점 1개)")
fig.suptitle("서면역: 부산교통공사 도면을 실제 출구 위치(OSM)에 맞춰 깐 층별 지도 + 360 촬영 경로   (빨간 사각형 = 실제 출구)", fontsize=18)
plt.tight_layout(); plt.savefig(sys.argv[1], dpi=70)
