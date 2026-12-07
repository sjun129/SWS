"""Georeference the official Seomyeon key maps (BTC universal-design drawings) to the station frame using
exit stair ends <-> OSM exits, and render per-floor underlays (station frame, 0.25 m/px).
Writes /tmp/seomyeon-georef.json (pixel -> (E, N) similarity per drawing panel) and /tmp/underlay_{B1,B2,B3}.png
"""
import json
import numpy as np
from PIL import Image

LOC = json.load(open("/tmp/seomyeon-local.json"))
EX = {k[4:]: np.array([x, -z]) for k, (x, z) in LOC["exits"].items()}  # (E, N)
c1 = np.mean([[x, -z] for x, z in LOC["stops"]["119"]], 0)
u1 = np.array([0.292, 0.956]); u1 /= np.linalg.norm(u1); n1 = np.array([-u1[1], u1[0]])


def sim2(px, en):
    """(E, N) = s * R @ (x, -y) + t  fitted by least squares (Umeyama 2D, no reflection)."""
    P = np.array([[x, -y] for x, y in px], float); Q = np.array(en, float)
    mp, mq = P.mean(0), Q.mean(0); A, B = P - mp, Q - mq
    a = np.arctan2((A[:, 0] * B[:, 1] - A[:, 1] * B[:, 0]).sum(), (A * B).sum())
    R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); s = (B * (A @ R.T)).sum() / (A ** 2).sum()
    t = mq - s * R @ mp
    res = np.linalg.norm(s * P @ R.T + t - Q, axis=1)
    return {"s": s, "a": a, "t": t.tolist(), "dy": 0.0}, res


def to_en(T, x, y):
    R = np.array([[np.cos(T["a"]), -np.sin(T["a"])], [np.sin(T["a"]), np.cos(T["a"])]])
    return T["s"] * R @ np.array([x, -(y - T["dy"])]) + np.array(T["t"])


# anchors: outer end of each exit stair in drawing pixels
L1px = {"13": (563, 348), "10": (470, 655), "15": (968, 543), "12": (930, 655)}
L2px = {"9": (155, 410), "7": (155, 795), "11": (410, 435), "5": (430, 785)}
T1, r1 = sim2(list(L1px.values()), [EX[k] for k in L1px]); T2, r2 = sim2(list(L2px.values()), [EX[k] for k in L2px])
print(f"L1 drawing: {T1['s']:.3f} m/px, rot {np.degrees(T1['a']):.1f} deg, residuals {np.round(r1, 1)} m")
print(f"L2 drawing: {T2['s']:.3f} m/px, rot {np.degrees(T2['a']):.1f} deg, residuals {np.round(r2, 1)} m")
# panels: L2 B2/B3 share x with B1, shifted down by the axis rows (600 -> 1118 / 1443)
panels = {
    "L2_B1": (dict(T2), (20, 395, 1100, 830)), "L2_B2": (dict(T2, dy=1118 - 600), (20, 880, 1105, 1280)),
    "L2_B3": (dict(T2, dy=1443 - 600), (20, 1325, 1105, 1585)), "L1_B1": (dict(T1), (40, 330, 995, 700)),
}
# L1 B2 (platform) panel: same x as B1; vertical shift that puts its platform centre line on the OSM L1 axis
cl = [(600, 1111), (800, 1126)]
best = min(range(450, 700), key=lambda d: sum(abs(n1 @ (to_en(dict(T1, dy=d), x, y) - c1)) for x, y in cl))
panels["L1_B2"] = (dict(T1, dy=best), (35, 960, 1000, 1335))
print("L1 B2 shift", best, "px; platform line offsets", [round(float(n1 @ (to_en(panels['L1_B2'][0], x, y) - c1)), 1) for x, y in cl])

E0, E1, N0, N1, RES = -140.0, 110.0, -130.0, 140.0, 0.25
W, H = int((E1 - E0) / RES), int((N1 - N0) / RES)
src = {"L1": np.asarray(Image.open("/tmp/keymap_L1.png").convert("L")), "L2": np.asarray(Image.open("/tmp/keymap_L2.png").convert("L"))}
floors = {"B1": ["L2_B1", "L1_B1"], "B2": ["L2_B2", "L1_B2"], "B3": ["L2_B3"]}
E, N = np.meshgrid(E0 + (np.arange(W) + .5) * RES, N1 - (np.arange(H) + .5) * RES)
for f, names in floors.items():
    out = np.full((H, W), 255, np.uint8)
    for nm in names:
        T, (x0, y0, x1, y1) = panels[nm]; img = src[nm[:2]]
        R = np.array([[np.cos(T["a"]), -np.sin(T["a"])], [np.sin(T["a"]), np.cos(T["a"])]])
        q = np.stack([E - T["t"][0], N - T["t"][1]], -1) @ R / T["s"]  # = (x, -(y - dy))
        x, y = q[..., 0], -q[..., 1] + T["dy"]
        ok = (x >= x0) & (x < x1) & (y >= y0) & (y < y1)
        out[ok] = np.minimum(out[ok], img[y[ok].astype(int), x[ok].astype(int)])
    Image.fromarray(out).save(f"/tmp/underlay_{f}.png")
json.dump({"extent": [E0, E1, N0, N1], "panels": {k: v[0] for k, v in panels.items()}}, open("/tmp/seomyeon-georef.json", "w"))
