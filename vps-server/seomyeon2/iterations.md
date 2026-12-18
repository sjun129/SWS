# seomyeon2 map: iteration log

Conditions: C1 continuity (p95/median step <= 4 per video, jumps > 3 m per 0.5 s < 1 %), C2 walk vs height scale within 30 %,
C3 >= 90 % of track points inside their floor's area (3 m margin) + B2->B1 change at a stair, C4 the two opposite walks overlap,
C5 map registration >= 90 % in one component. Metrics: scripts/metrics.py (C1, C2), scripts/overlay.py (C3, C4).

- iter0 (baseline: GLOMAP, all pairs, uncalibrated video cameras). seg1/raw: C1 FAIL (p95/med 99, jumps 8.1 %), C2 FAIL (walk 1.29 vs height 2.22, 73 %),
  C3 meaningless (collapsed blob, 98 % "inside"). seg0/raw: p95/med 119, jumps 11.9 %, scale diff 211 %. map: 99.5 % registered, 1 component (C5 pass on paper only).
  Diagnosis: stop-and-jump trajectories; 12 % of images see < 30 points and are parked kilometres away.
- iter1 (seg1 diagnosis). seq pairs only + GLOMAP: 14 models, largest 36 %, p95/med 122, jumps 15 % -> retrieval/forced pairs are NOT the cause.
  Incremental mapper (all pairs): 729/971 in largest, p95/med 154, jumps 8.4 % (C1 FAIL); with the gravity fix (below) C2 PASS (walk 9.95 vs height 9.88, 1 %);
  overlay: one straight B1 corridor (2호선 대합실), 95 % inside, but the 1호선 part is missing and spikes remain (C3 FAIL: no stair transition).
  Also found: (a) my up vector (mean image -y) was tilted by the phone's walking pitch, which turned flat corridors into ramps that crossed floor
  thresholds -> now plane normal of the camera centres (s2.gravity); (b) all video pairs were verified UNCALIBRATED (no focal prior),
  25 % of seq pairs degenerate (few raw matches: turns, fast motion).
- iter2 (calibrated verification + gravity fix). Ground truth check first: dense optical flow on the floor region shows the camera
  walking forward (floor flow 5-23 px vs ceiling 2-4 px at 270 px width) exactly where SfM "stalls" (0.01 m/0.5 s), so the stalls are
  reconstruction errors, not stops. Stalled pairs have ~1000 verified inliers incl. ~290 on the floor -> not a matching problem.
  Fix tried: focal prior for all cameras (video 1290 px, photos 2365 px from EXIF 23-24 mm-eq.) and E-matrix re-verification
  (out/database_calib.db: 29k CALIBRATED pairs). seg1 GLOMAP: 971/971 registered, C1 FAIL (p95/med 172, jumps 6.9 %), C2 FAIL (0.86 vs 1.66, 92 %).
- iter3 (photo skeleton: photos have wide baselines, frames could be registered into it afterwards). Added 2.9k photo-photo pairs
  (IMG sequence +-5 and photo-only NetVLAD top-10). Photos only, GLOMAP: 405/413 in one model but collapsed onto one hub (overlay_iter3.png);
  incremental: largest model 50/413 (4 models) -> photos overlap too little to carry the geometry. FAIL.
- iter2b (calibrated + incremental, seg1): 754/971 in largest, C2 PASS (walk 8.64 vs height 10.0, 16 %), C1 FAIL (p95/med 323, jumps 9.5 %),
  C3 FAIL (94 % inside but one straight B1 corridor plus spikes, no B2->B1 transition; fitted scale 14.4 vs 8.6-10.0 = track compressed by stalls).
- STOP (same C1 failure in iter1, iter2, iter2b; photo skeleton iter3 failed too). No candidate packaged.
  Remaining hypothesis: forward walking down long, repetitive corridors at 2 fps leaves frames seeing mostly far points; PnP / global
  positioning cannot fix the forward translation, a misplaced frame then cannot triangulate new near points, and the error persists
  (stall) until a wide-baseline link snaps it forward (jump). Next: video odometry (learned SLAM) or ARKit poses as pose priors; see report.

## SLAM track (approved next step 1)
- slam-install: MASt3R-SLAM chosen over DROID-SLAM (2021 code, old torch/compiler pins; MASt3R's 3D priors suit low-parallax forward motion).
  Separate env ~/slam/env (micromamba, user space, no apt): CUDA 12.4 toolkit + conda gcc 12 (system gcc 13.3 is too new for nvcc 12.4),
  torch 2.5.1+cu124, MASt3R-SLAM + checkpoints. Viewer (in3d/imgui) skipped; headless runner slam/run_slam.py stores every frame's pose
  (relative to its tracking keyframe, recomposed after the backend). ~/vps/.venv untouched. SLAM input: 6 fps, 540x960, f 645 (=1290 at 1080x1920).
- slam-seg1 (v5194, v5109; MASt3R-SLAM poses fixed, points triangulated from the existing matches). Fixes on the way: headless OpenCV +
  numpy 1.26 pin in the SLAM env; tracking loss is never recovered in new areas -> restart a new segment after 2 s in RELOC
  (v5194 -> 4 segments, 2422/2461 frames posed); hloc leaves verified pairs config UNDEFINED, which pycolmap 4 ignores -> set CALIBRATED.
  SLAM relative poses agree with independent E-matrix estimates (rotation diff 0.02-0.13 deg, same translation direction).
  FINDING: the capture is walk ~5 s / stop ~15 s and pan (walking 24-28 % of seconds at 2-3 deg/s; stops 15-20 deg/s; v5109 is a
  360 deg pan on the spot), so "p95/median <= 4" cannot hold even for a perfect track. Metrics changed (scripts/metrics.py):
  C2 walk speed from walking frames only (turn rate < 8 deg/s, rotation-based); C1 = jumps < 1 % AND spikes < 1 % (step > 0.3 m
  and > 4x its neighbours = stall-then-jump signature); strict walking-step p95/median still reported (cond1_strict).
  Result: SLAM segments jumps 0 %, spikes 0 %, C2 1-22 % -> PASS (strict ratio 2.4-10: FAIL, see above).
  Same metrics on the old COLMAP models: jumps 8.4-13.4 %, spikes 3.3-5.3 % -> FAIL. The stall-then-jump is gone with SLAM poses.
- slam1 (merge of the walking routes v5101 + v5194 + v5109: 12 SLAM segments, all attached by Sim3, 2325 frames, 134k points, BA
  with fixed intrinsics; overlay_slam1.png): C1 FAIL (jumps 1.45 %, spikes 0.95 %; merge seams), C2 PASS (walk 1.10 vs height 1.01,
  9 %), C3 FAIL (80 % inside, fit scale 0.52 << 1.0-1.1: the track is a ~80 m ring), C4 FAIL (A->B median 5.5 m). Cause: every
  SLAM segment bends into arcs/spirals (slam_segments_top.png; v5101_s06 curls ~360 deg in 288 s) = yaw drift, aggravated by the
  constant panning; cross-walk matches that could correct it fail the epipolar check against the drifted poses.
  Next: rotations from global rotation averaging over the verified pair graph (drift-free; GLOMAP's failure was positions, not
  rotations) + SLAM relative translations chained with those rotations.
- slam2 (RA drift fix: ra.py = GLOMAP rotation averaging only over database_calib.db; RA agrees with SLAM per 0.5 s step to
  0.3-0.5 deg while walking (< 10 deg/step) but not on fast pans (map frames 2 fps have 4-18 inliers there), so slam2map.correct()
  maps SLAM onto RA with W(t) = R_ra R_slam^T at walking frames, local-mean outlier rejection (15 deg), Gaussian smoothing 5 s,
  and re-integrates SLAM steps with W(t)). Segments become straight corridors (slam_segments_top_fixed.png; corrections up to 180 deg).
  Merge of the walking routes (12 segments, 2325 frames, 130k points; overlay_slam2.png): C2 PASS (walk 1.18 vs height 1.17, 1 %),
  C1 FAIL (jumps 3.5 %, spikes 1.0 %: merge seams + bad frames inside v5101_s04), C3 FAIL (84 % inside, fit scale 0.67, no B2
  part), C4 FAIL by the 80 % rule (A within 3 m 77 %, B 93 %; medians 0.5 / 0.3 m).
- CRITERIA CHANGE (orchestrator, 12/9): the walks continue into the Lotte department store basement (end of v5101, start of v5194 and
  v5109, their photos), which is not on the diagram. From slam3 on, the "Lotte part" (the continuous stretch beyond the B1 2호선
  concourse west end / exit 7 connection near (-120,-23)) is excluded from the diagram fit and from C3, drawn in its own colour,
  and must start at that connection; it stays in the map. slam1/slam2 C3/C4 were judged with the Lotte part included.
- slam3 (merge with pose-independent verification: triangulation uses the E-matrix inliers of database_calib.db instead of an
  epipolar check against drifted poses; BA with Cauchy loss + re-triangulation x2; 160k points): C2 PASS (1.18 vs 1.17),
  C1 FAIL (jumps 5.8 %, spikes 2.1 %), C4 PASS (both walks within 3 m: 96 % / 94 %), C3 FAIL (85 %).
- USER INFO + ALIGNMENT CHANGE (12/9): "go straight on toward exit 7" into the Lotte basement. Diagram: exit 7 passage
  (-120,-23) -> (-120,-52), Lotte beyond its south end. Changes in overlay.py: exit 7 passage added to the B1 walkable area;
  Lotte part = v5101 t >= 640 s (marble floor; 495-640 s is the brick-floored passage, it shares 33k verified matches with v5194
  0-30 s) + all of v5109; fit anchors v5101 495 s -> (-120,-23) and 639 s -> (-120,-52); Lotte part must start within 15 m of
  (-120,-52). slam3b (same model, new rules): Lotte entry 6.7 m from (-120,-52) -> OK; C4 PASS (83 % / 84 %); C3 FAIL (76 %):
  the 1호선 branch points SSE out of the station. Heading check (scripts/turns.py): v5101 keeps one heading from 0-160 s and
  280-620 s, i.e. the ~70 deg right turn 1호선 -> 2호선 concourse is missing; 160-440 s (short segments v5101_s01-s04) jumps
  20-70 units per 20 s. The turn falls in a pan-heavy stretch where SLAM drifts and RA is wrong (median 87 deg on fast-pan pairs).
- CORRECTION (orchestrator, 12/9): the route is "through the middle between exits 7 and 9", i.e. straight on west along the B1
  2호선 concourse axis through (-120,-11.5) and on into the Lotte basement. The slam3b anchors (v5101 495 s -> (-120,-23),
  639 s -> (-120,-52), exit 7 passage) were WRONG. overlay.py now: exit 7 passage removed; an 8 m wide westward extension of the
  concourse (x -200..-128, y -15.5..-7.5) added as walkable B1 (brick passage, not on the diagram); anchors v5101 495 s ->
  (-120,-11.5) and 560/600/639 s on the axis west of x = -128; Lotte part must start at x < -128, |y + 11.5| <= 8.
- slam4 (full map: all 7 videos, 38 SLAM segments; the 1호선-inside cluster (v5398/v5203/v5220/v5411) links to the walks by at most
  87 3D-3D inliers, so merge now attaches a cluster by its best edge >= 50 inliers when nothing >= 100 exists: 3 WEAK links;
  4105 frames, then 283/413 photos by PnP; triangulation from E-matrix inliers + BA/re-triangulation x2 -> 4388 images (92.8 %),
  275k points; overlay with the corrected west-straight route rules, up from the fitted walks only): C5 registration 92.8 % /
  one model (but held together by weak links), C2 PASS (walk 0.77 vs height 0.94, 22 %), C1 FAIL (jumps 12.1 %, spikes 2.7 %;
  v5398 24 % jumps), C3 FAIL (47 % inside; walks 80 % / 65 %, inside-videos 14 %), C4 FAIL (walks 10-15 m apart, 3 % within 3 m),
  Lotte entry west of x = -128 on the axis: OK. The weakly attached cluster + photos + free-pose BA bent the walking routes that
  passed C4 in slam3. (slam4pre, frames only: fit collapsed to scale 0.12.)
- STOP (SLAM track): 4 iterations without passing (slam1-slam4). No candidate packaged; ~/vps/maps, the service and ~/vps/.venv untouched.
