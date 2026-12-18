"""Print the loc_eval summaries (all / per segment / per distance to the nearest map camera) and failure reasons."""
import json, sys
for f in sys.argv[1:]:
    d = json.load(open(f)); print("==", d["map"], "ref", d["ref_model"], "align", d["ref_alignment"])
    line = lambda k, v: print(f"  {k:28s} n={v['n']:3d} succ={v['success_rate']:.2f} pos med/p90={v['pos_err_median_m']}/{v['pos_err_p90_m']} "
                              f"rot med/p90={v['rot_err_median_deg']}/{v['rot_err_p90_deg']} >5m={v['over_5m']}")
    line("all", d["all"])
    for g in ("per_segment", "per_distance_to_map_camera"):
        for k, v in d[g].items(): line(k, v)
    fails = {}
    for r in d["rows"]:
        if not r["success"]: fails.setdefault(r["segment"], []).append(r["reason"])
    print("  fail reasons", {k: {x: v.count(x) for x in set(v)} for k, v in fails.items()})
