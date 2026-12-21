"""Demo route for the app from the BA-corrected capture track.  python demo_route.py A|B
Node pos / edge via are in the VPS MAP frame of the packaged candidate (~/vps/candidates/<mapId>/meta.json "frame"):
p_map = scale * R @ (p_sfm - origin), metres, +y = up (gravity, exact: package.py --up 0,1,0), x = levelled principal
axis of the map's cameras, z = x cross y; the same frame the server answers in (map_from_cam), so the app uses them
as-is (align.ts computeArFromMap / mapToAr; no extra map_from_sfm on the app side). Points are on the floor: camera
centre (BA) minus CAM_H along +y. via: track smoothed over +-2 s, one point per ~2 m of walking, in walking order.
Writes viz/demo_<spec>.json (Station, for app/src/data) and viz/demo_route_<spec>.png (on the station diagram, through
the rigid diagram fit of the model, overlay.py)."""
import json, subprocess, sys, numpy as np, pycolmap
from pathlib import Path
from s3 import D, OUT, VIZ, name_t

CAM_H = 1.29  # camera above the floor peak (metrics.py c2)
T = lambda ko, en, zh: {"en": en, "zh-Hant": zh, "ko": ko}
SPECS = {
    "A": dict(id="seomyeon3a", map_id="seomyeon3-b1", model="sfm-b1", fit="sfm-map-pt3/overlay_pt1.json",
              name=T("서면역 B1 시연 (1호선 대합실 → 롯데백화점)", "Seomyeon B1 demo (Line 1 concourse → Lotte Dept. Store)", "西面站 B1 示範（1號線大廳 → 樂天百貨）"),
              nodes=[  # (id, t s in the capture, type, floor, name, relocalize)
                  ("a_l1_concourse", 1345, "junction", -1, T("1호선 대합실", "Line 1 concourse", "1號線大廳"), False),
                  ("a_meet", 1398, "junction", -1, T("두 대합실이 만나는 곳", "Where the two concourses meet", "兩大廳交會處"), True),
                  ("a_l2_concourse_w", 1460, "junction", -1, T("2호선 대합실 서쪽", "Line 2 concourse (west)", "2號線大廳（西側）"), True),
                  ("a_exit7_9", 1511, "junction", -1, T("7·9번 출구 사이", "Between Exits 7 and 9", "7號與9號出口之間"), True),
                  ("a_brick", 1545, "junction", -1, T("벽돌 바닥 통로", "Brick-floored passage", "磚紋地板通道"), False),
                  ("a_lotte", 1574, "exit", -1, T("롯데백화점 입구", "Lotte Department Store entrance", "樂天百貨公司入口"), True)],
              actions=["down_stairs", "straight", "straight", "straight", "straight"]),
    "B": dict(id="seomyeon3b", map_id="seomyeon3-full", model="sfm-map", fit="sfm-map/overlay_pt4.json",
              name=T("서면역 전체 시연 (2호선 승강장 → 롯데백화점)", "Seomyeon full demo (Line 2 platform → Lotte Dept. Store)", "西面站完整示範（2號線月台 → 樂天百貨）"),
              nodes=[
                  ("b_l2_platform", 334, "platform", -3, T("2호선 승강장 (중앙, 열차 하차 위치)", "Line 2 platform (middle, where you get off)", "2號線月台（中央，下車處）"), False),
                  ("b_b3_stairs", 512, "junction", -3, T("2호선 승강장 계단 (B3→B2)", "Line 2 platform stairs (B3→B2)", "2號線月台樓梯（B3→B2）"), True),
                  ("b_l2_hall", 535, "transfer", -2, T("2호선 환승홀", "Line 2 transfer hall", "2號線轉乘大廳"), True),
                  ("b_l1_stairs", 810, "junction", -2, T("1호선 승강장 가는 계단", "Stairs to the Line 1 platform", "往1號線月台樓梯"), True),
                  ("b_l1_platform", 860, "junction", -2, T("1호선 승강장", "Line 1 platform", "1號線月台"), True),
                  ("b_b1_stairs", 1299, "junction", -2, T("1호선 대합실 가는 계단", "Stairs to the Line 1 concourse", "往1號線大廳樓梯"), True),
                  ("b_l1_concourse", 1345, "junction", -1, T("1호선 대합실", "Line 1 concourse", "1號線大廳"), True),
                  ("b_meet", 1398, "junction", -1, T("두 대합실이 만나는 곳", "Where the two concourses meet", "兩大廳交會處"), True),
                  ("b_l2_concourse_w", 1460, "junction", -1, T("2호선 대합실 서쪽", "Line 2 concourse (west)", "2號線大廳（西側）"), True),
                  ("b_exit7_9", 1511, "junction", -1, T("7·9번 출구 사이", "Between Exits 7 and 9", "7號與9號出口之間"), True),
                  ("b_brick", 1545, "junction", -1, T("벽돌 바닥 통로", "Brick-floored passage", "磚紋地板通道"), False),
                  ("b_lotte", 1574, "exit", -1, T("롯데백화점 입구", "Lotte Department Store entrance", "樂天百貨公司入口"), True)],
              actions=["straight", "up_stairs", "straight", "up_stairs", "straight", "up_stairs", "down_stairs", "straight", "straight", "straight", "straight"],
              # capture windows per edge (skip the out-and-back walks and the short trips upstairs and back)
              windows={0: [(334, 422)], 2: [(535, 608)], 4: [(860, 880)]}),  # B3: the westward (towards Lotte) pass only
}
spec = SPECS[sys.argv[1]]
meta = json.loads((Path.home() / "vps/candidates" / spec["map_id"] / "meta.json").read_text()); fr = meta["frame"]
S, Rm, O = fr["scale"], np.array(fr["R"]), np.array(fr["origin"])
to_map = lambda p: S * (np.asarray(p) - O) @ Rm.T
R = pycolmap.Reconstruction(OUT / spec["model"])
tt = np.array(sorted(name_t(R.images[i].name) for i in R.reg_image_ids()))
C = np.array([im.projection_center() for im in sorted((R.images[i] for i in R.reg_image_ids()), key=lambda im: name_t(im.name))])
Cs = np.array([C[np.abs(tt - t) <= 2.0].mean(0) for t in tt])  # +-2 s smoothing (sway, pans)
floor = lambda P: to_map(P) - [0, CAM_H, 0]
at = lambda t: Cs[int(np.argmin(np.abs(tt - t)))]
nodes, edges = [], []
for nid, t, typ, flr, name, reloc in spec["nodes"]:
    n = {"id": nid, "type": typ, "name": name, "pos": [round(float(v), 2) for v in floor(at(t))], "floor": flr}
    if reloc: n["relocalize"] = True
    nodes.append(n)
for k, (a, b) in enumerate(zip(spec["nodes"][:-1], spec["nodes"][1:])):
    win = spec.get("windows", {}).get(k, [(a[1], b[1])])
    P = floor(np.concatenate([Cs[(tt > w0) & (tt < w1)] for w0, w1 in win])); via, acc, last = [], 0.0, floor(at(a[1]))
    for p in P:
        acc += np.linalg.norm(p - last); last = p
        if acc >= 2.0 and np.linalg.norm(p - floor(at(b[1]))) > 1.0: via.append([round(float(v), 2) for v in p]); acc = 0.0
    # The capture doubles back at the hall. Resume at the return pass beside the stairs.
    if a[0] == "b_l2_hall" and len(via) >= 6 and np.linalg.norm(np.array(via[5]) - [217.16, -1.64, 14.53]) < 0.5:
        via = via[5:]
    act = spec["actions"][k]
    edges.append({"from": a[0], "to": b[0], "action": act, "stairs": act.endswith("stairs"), "seconds": int(round(b[1] - a[1])),
                  "photo": f"photos/{spec['id']}/e{k + 1:02d}.jpg", "enabled": True, "via": via})
st = {"_note": f"DEMO route {sys.argv[1]} generated by vps-server/seomyeon3/demo_route.py from the BA-corrected PocketTrack capture "
               f"(session PT_20261209_204125, model {spec['model']}). Node pos and edge via are floor points in the VPS map frame of "
               f"candidate map {spec['map_id']} (metres, +y up = gravity, scale 1.0 from ARCore), i.e. the frame the server answers in; "
               f"node times in the capture: " + ", ".join(f"{n[0]} {n[1]} s" for n in spec["nodes"]) + f"; via windows (s): {spec.get('windows', {})} (others: node to node). Edge seconds = capture walking time. Photos are placeholder paths.",
      "id": spec["id"], "name": spec["name"], "lines": ["1", "2"], "vpsMapId": spec["map_id"], "nodes": nodes, "edges": edges,
      "destinations": [{"name": T("롯데백화점 부산본점", "Lotte Department Store Busan", "樂天百貨 釜山本店"), "aliases": ["롯데백화점", "롯백", "Lotte", "樂天百貨"], "exitNodeId": spec["nodes"][-1][0]}]}
(VIZ / f"demo_{sys.argv[1]}.json").write_text(json.dumps(st, ensure_ascii=False, indent=1))
# ---- drawing: map frame -> SfM -> diagram through the model's rigid fit ----
fit = json.loads((OUT / spec["fit"]).read_text()); th = np.radians(fit["rotation_deg"]); c, s = np.cos(th), np.sin(th); tr = np.array(fit["translation"][:2])  # [tx, ty, (drift w)]
to_sfm = lambda q: np.asarray(q) / S @ Rm + O
def diag(q):
    p = to_sfm(q); ab = np.array([p[0], -p[2]]); return ab @ np.array([[c, s], [-s, c]]) + tr
FL = {-1: -1, -2: -8, -3: -14}
pts, lastf = [], nodes[0]["floor"]
for n, e in zip(nodes, [None] + edges):
    for q in (e["via"] if e else []): pts.append([q, lastf])
    pts.append([n["pos"], n["floor"]]); lastf = n["floor"]
Tr = {"route": [[k, *map(float, (lambda d: (d[0], FL[f], -d[1]))(diag(q)))] for k, (q, f) in enumerate(pts)],
      "nodes": [[k, *map(float, (lambda d: (d[0], FL[n["floor"]], -d[1]))(diag(n["pos"])))] for k, n in enumerate(nodes)]}
tj = VIZ / f"traj_demo_{sys.argv[1]}.json"; tj.write_text(json.dumps({"trajectories": Tr}, ensure_ascii=False))
subprocess.run([str(Path.home() / "vps/.venv/bin/python"), str(D / "scripts/clean_pt.py"), str(VIZ / f"demo_route_{sys.argv[1]}.png"), str(tj),
                f"시연 경로 {sys.argv[1]} ({spec['map_id']}): " + " → ".join(n[4]["ko"] for n in spec["nodes"])], check=True)
print(json.dumps({"nodes": len(nodes), "via": sum(len(e["via"]) for e in edges), "length_m": round(float(sum(np.linalg.norm(np.diff(np.array([p for p, _ in pts]), axis=0), axis=1))), 1)}))
