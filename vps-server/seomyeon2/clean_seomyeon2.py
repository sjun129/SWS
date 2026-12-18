"""Clean per-floor Seomyeon structure diagram traced from the georeferenced BTC drawings (metres, E/N,
origin = OSM station node). Optional trajectory overlay: python clean_seomyeon.py out.png [compose.json]"""
import json, sys, numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from matplotlib.patches import Polygon, FancyArrowPatch
fm.fontManager.addfont(str(__import__("pathlib").Path(__file__).parent.parent / "fonts/malgun.ttf")); plt.rcParams["font.family"] = "Malgun Gothic"; plt.rcParams["axes.unicode_minus"] = False
LOC = json.load(open(__import__("pathlib").Path(__file__).parent / "seomyeon-local.json")); EX = {k[4:]: np.array([x, -z]) for k, (x, z) in LOC["exits"].items()}
L1C, L2C, HALL, STAIR, WALL = "#f06a00", "#2bb24c", "#dfe8f5", "#8a94a6", "#3b4252"


def band(center, half):  # polygon around a polyline
    c = np.asarray(center, float); left, right = [], []
    for i, p in enumerate(c):
        d = c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]])
        left.append(p + n * half); right.append(p - n * half)
    return np.array(left + right[::-1])


def rect(e0, e1, n0, n1): return np.array([[e0, n0], [e1, n0], [e1, n1], [e0, n1]])


ESC = "#2f6fd6"


def stair(ax, a, b, w=4.5, label=None, color=STAIR, kind="stair"):
    """kind: stair (grey, treads) or esc (blue, chevrons pointing a -> b = up)."""
    a, b = np.asarray(a, float), np.asarray(b, float); P = band([a, b], w / 2)
    ax.add_patch(Polygon(P, fc=ESC if kind == "esc" else color, ec=WALL, lw=.8, zorder=3, alpha=.9))
    d = b - a; L = np.linalg.norm(d); d /= L; n = np.array([-d[1], d[0]])
    if kind == "esc":
        for t in np.arange(2.0, L - 0.5, 2.5):  # chevrons
            p = a + d * t; ax.plot(*np.stack([p - n * w * .35 - d * .8, p, p + n * w * .35 - d * .8]).T, c="white", lw=1.2, zorder=4)
    else:
        for t in np.arange(1.2, L, 1.2):  # treads
            p = a + d * t; ax.plot(*np.stack([p - n * w / 2, p + n * w / 2]).T, c="white", lw=.6, zorder=4)
    if label: ax.annotate(label, (b + a) / 2, fontsize=9, ha="center", va="center", color="#222", zorder=6,
                          bbox=dict(boxstyle="round,pad=.15", fc="white", ec="none", alpha=.8))


def elevator(ax, p, label=None):
    p = np.asarray(p, float)
    ax.add_patch(Polygon(rect(p[0] - 2.2, p[0] + 2.2, p[1] - 2.2, p[1] + 2.2), fc="#7b3fb5", ec="white", lw=1, zorder=5))
    ax.text(*p, "EV", fontsize=7, color="white", ha="center", va="center", zorder=6, weight="bold")
    if label: ax.annotate(label, p, xytext=(6, -10), textcoords="offset points", fontsize=8, color="#7b3fb5")


# exits with an escalator / elevator, from the BTC universal-design survey CSV (stairs everywhere else)
EXIT_ESC = {"5", "9", "10", "13"}; EXIT_EV = {"7", "11", "12", "13"}
EXIT_ONLY_ESC, EXIT_ONLY_EV = {"9"}, {"11"}  # survey lists no stairs there


def exit_link(ax, a, b, k, w=4.5):
    """Exit connection: stair, plus a parallel escalator and/or an elevator where the survey lists one."""
    a, b = np.asarray(a, float), np.asarray(b, float); d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]])
    if k in EXIT_ONLY_ESC:
        stair(ax, a, b, w=w, kind="esc")
    elif k in EXIT_ONLY_EV:
        ax.plot(*np.stack([a, b]).T, c="#7b3fb5", lw=1.5, ls="--", zorder=3)
    elif k in EXIT_ESC:
        stair(ax, a - n * w * .55, b - n * w * .55, w=w * .9); stair(ax, a + n * w * .55, b + n * w * .55, w=w * .9, kind="esc")
    else:
        stair(ax, a, b, w=w)
    if k in EXIT_EV: elevator(ax, b + n * (w * 1.6 + 2))
    exit_(ax, k)


def zone(ax, P, fc, label=None, lpos=None, fs=12, rot=0, color="#222"):
    ax.add_patch(Polygon(P, fc=fc, ec=WALL, lw=1.6, zorder=1))
    if label: ax.text(*(lpos if lpos is not None else P.mean(0)), label, fontsize=fs, ha="center", va="center", rotation=rot, color=color, zorder=6, weight="bold")


def track(ax, pts, color):
    ax.plot(*np.asarray(pts).T, c=color, lw=2.2, ls=(0, (7, 3)), zorder=2)


def exit_(ax, k, frm=None, note=None):
    p = EX[k]
    if frm is not None: ax.plot(*np.stack([frm, p]).T, c="#d33", lw=1.2, ls=":", zorder=2)
    ax.scatter(*p, marker="s", s=170, c="#d33", ec="white", lw=1.5, zorder=7)
    ax.annotate(f"{k}", p, fontsize=9, ha="center", va="center", color="white", zorder=8, weight="bold")
    if note: ax.annotate(note, p, xytext=(8, -12), textcoords="offset points", fontsize=8, color="#d33")


L1_CENTER = np.array([[4, -62], [5, -30], [8, 0], [14, 25], [23, 50], [35, 75], [47, 98], [58, 122]])  # L1 axis (B1 concourse and B2 platform)
fig = plt.figure(figsize=(26, 26)); gs = fig.add_gridspec(2, 2, height_ratios=[1.35, .55])
axs = [fig.add_subplot(gs[0, 0]), fig.add_subplot(gs[0, 1]), fig.add_subplot(gs[1, :])]
# ---------------- B1 ----------------
ax = axs[0]
zone(ax, rect(-128, 70, -23, 0), HALL, "2호선 대합실 (B1)", (-50, -11.5))
zone(ax, band(L1_CENTER + [10, 0], 10), HALL, "1호선 대합실 (B1)", (38, 70), rot=62)
ax.add_patch(Polygon(rect(0, 32, -23, 0), fc="#c9d6ea", ec="none", zorder=1)); ax.text(16, -11.5, "두 대합실이\n만나는 곳", fontsize=9, ha="center", va="center", zorder=6)
exit_link(ax, (-120, 0), (-120, 33), "9")
exit_link(ax, (-120, -23), (-120, -52), "7")
exit_link(ax, (-79, 0), (-63, 31), "11")
exit_link(ax, (-79, -23), (-62, -48), "5")
exit_link(ax, (63, -3), (80, -1), "8")
stair(ax, (50, -28), (62, -46)); exit_(ax, "6", frm=(56, -37))
exit_link(ax, (23, 50), (-4, 56), "13")
exit_link(ax, (42, 45), (52, 22), "10")
exit_link(ax, (62, 108), (66, 125), "15")
exit_link(ax, (80, 92), (85, 113), "12")
for k, frm in (("4", (14, -60)), ("1", (10, -62)), ("2", (14, -62)), ("3", (-62, -40))):
    exit_(ax, k, frm=frm, note="도면 범위 밖" if k in "123" else None)
ax.set_title("지하 1층: 대합실과 출구", fontsize=18)
from matplotlib.patches import Patch
ax.legend(handles=[Patch(fc=STAIR, ec=WALL, label="계단"), Patch(fc=ESC, ec=WALL, label="에스컬레이터 (흰 화살표 = 올라가는 방향)"),
                   Patch(fc="#7b3fb5", label="엘리베이터"), Patch(fc="#d33", label="출구 번호")], loc="lower right", fontsize=12)
# ---------------- B2 ----------------
ax = axs[1]
zone(ax, rect(-90, 88, -21, 5), "#e3f4e6", "2호선 환승홀 (B2)", (-45, -8), color="#17702d")
zone(ax, band(L1_CENTER + [6, 0], 6), "#fde3cf", "1호선 승강장 (B2)", (31, 88), rot=58, color="#a64400")
track(ax, band(L1_CENTER + [6, 0], 9)[:len(L1_CENTER)], L1C); track(ax, band(L1_CENTER + [6, 0], 9)[len(L1_CENTER):], L1C)
ax.text(44, 52, "1호선 선로", color=L1C, fontsize=10, rotation=62); ax.text(-2, 52, "1호선 선로", color=L1C, fontsize=10, rotation=62)
ax.add_patch(Polygon(rect(2, 28, -21, 5), fc="#f7d9b5", ec="none", zorder=1.5, alpha=.8))
ax.text(15, -27, "환승 연결부\n(1호선 승강장 ↔ 2호선 환승홀)", fontsize=10, ha="center", va="top", zorder=6, color="#7a3300")
stair(ax, (-74, -4), (-74, -14), w=5, label="B3 계단")
for e in (-20, 48):
    stair(ax, (e, -14), (e, -4), w=5, kind="esc"); ax.annotate("B3 에스컬레이터", (e, -16), fontsize=8, ha="center", va="top", color=ESC)
stair(ax, (-63, 5), (-63, 14), w=4, kind="esc"); stair(ax, (-63, -21), (-63, -30), w=4, kind="esc")
ax.annotate("B1 에스컬레이터", (-63, 16), fontsize=8, ha="center", color=ESC); ax.annotate("B1 에스컬레이터", (-63, -33), fontsize=8, ha="center", va="top", color=ESC)
elevator(ax, (66, -12), "B1·B3 엘리베이터")
stair(ax, (15, 30), (19, 42), w=3.5, label="B1 ↕"); stair(ax, (36, 80), (41, 90), w=3.5, label="B1 ↕")
ax.set_title("지하 2층: 1호선 승강장 + 2호선 환승홀", fontsize=18)
# ---------------- B3 ----------------
ax = axs[2]
zone(ax, rect(-135, 80, -16, -1), "#d3efd9", "2호선 승강장 (B3, 섬식)", (-110, -8.5), color="#17702d")
track(ax, [[-138, 2.5], [90, 2.5]], L2C); track(ax, [[-138, -19.5], [90, -19.5]], L2C)
ax.text(-110, 4.5, "2호선 선로 (동쪽 = 전포 방면, 서쪽 = 부암 방면)", color=L2C, fontsize=11); ax.text(-110, -25, "2호선 선로", color=L2C, fontsize=11)
stair(ax, (-74, -4), (-74, -13), w=6); ax.annotate("계단 → B2", (-74, -14.5), fontsize=9, ha="center", va="top")
for e in (-20, 48):
    stair(ax, (e, -13), (e, -4), w=6, kind="esc"); ax.annotate("에스컬레이터 → B2", (e, -14.5), fontsize=9, ha="center", va="top", color=ESC)
elevator(ax, (66, -12), "엘리베이터")
ax.set_title("지하 3층: 2호선 승강장", fontsize=18)

for ax, lim in zip(axs, ((-135, 95, -108, 135), (-95, 95, -65, 130), (-140, 95, -35, 15))):
    ax.set_aspect("equal"); ax.set_xlim(lim[0], lim[1]); ax.set_ylim(lim[2], lim[3]); ax.grid(alpha=.15)
    ax.set_xlabel("동쪽 (m)"); ax.set_ylabel("북쪽 (m)")
    ax.annotate("N ↑", (0.03, 0.95), xycoords="axes fraction", fontsize=14, weight="bold")

if len(sys.argv) > 2:  # capture trajectories
    T = json.load(open(sys.argv[2]))["trajectories"]
    VN = {"v5101": "1호선-롯백", "v5109": "롯백-1호선 (a)", "v5194": "롯백-1호선 (b)", "v5203": "1호선 내부 (a)", "v5220": "1호선 내부 (b)", "v5398": "1호선 내부 (c)", "v5411": "1호선 내부 (d)", "ph0": "사진 1호선-롯백", "ph1": "사진 롯백-1호선", "ph2": "사진 1호선 내부", "v5101L": "1호선-롯백: 롯데 구간", "v5109L": "롯백-1호선 (a): 롯데 구간", "v5194L": "롯백-1호선 (b): 롯데 구간", "ph0L": "사진 1호선-롯백: 롯데", "ph1L": "사진 롯백-1호선: 롯데"}
    VC = {"v5101": "#d62728", "v5109": "#1f77b4", "v5194": "#17becf", "v5203": "#2ca02c", "v5220": "#98df8a", "v5398": "#9467bd", "v5411": "#bcbd22", "ph0": "#8b0000", "ph1": "#00008b", "ph2": "#006400", "v5101L": "#ff7f0e", "v5109L": "#ffbb78", "v5194L": "#e377c2", "ph0L": "#8c564b", "ph1L": "#c49c94"}
    fl = lambda y: 0 if y > -6.5 else 1 if y > -11.5 else 2
    for v in sorted(VN):
        for i, ax in enumerate(axs):
            P = np.array([(t[1], -t[3]) for t in T.get(v, []) if fl(t[2]) == i and abs(t[1]) < 400 and abs(t[3]) < 400])
            if len(P): ax.plot(*P.T, "o-", ms=3.5, lw=.8, c=VC[v], alpha=.85, zorder=9, label=f"{v} {VN[v]} ({len(P)})")
    for ax in axs:
        if ax.get_legend_handles_labels()[0]: ax.legend(loc="lower right", fontsize=10, title="촬영 경로 (1초 = 점 1개)")
fig.suptitle("서면역 구조도 (부산교통공사 도면을 실제 출구 위치에 맞춰 단순화)   출구별 계단·에스컬레이터·엘리베이터는 유니버설디자인 조사(CSV) 기준", fontsize=19)
if len(sys.argv) > 3: fig.text(0.5, 0.965, sys.argv[3], ha="center", fontsize=17, color="#b00")
plt.tight_layout(); plt.savefig(sys.argv[1], dpi=70)
