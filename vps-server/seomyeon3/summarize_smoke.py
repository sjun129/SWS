import json, sys
d = json.load(open(sys.argv[1]))
print("all", d["all_track15"])
for k, v in d["per_segment_track15"].items(): print(f"{k:22s} {v}")
for k, v in d["route_B_start_326_342s"].items(): print("B start", k, v)
print("uprightK", sorted({r["uprightK"] for r in d["rows"]}, key=str), "gap s max", max(r["gap_to_map_frame_s"] for r in d["rows"]))
