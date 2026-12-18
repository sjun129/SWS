"""Step 4: map from the ARCore poses.  python build.py map|ref [--iters 3 --sigma 1.0]
map = images_map.txt (holdout excluded), ref = images_all.txt (holdout included; its BA poses are the loc_eval ground truth).
1 cameras fixed at the ARCore poses (COLMAP convention), intrinsics = ARCore (constant)
2 triangulate from the verified matches (pycolmap.triangulate_points, poses fixed)
3 pose-prior BA: every image gets its ARCore centre as a position prior (sigma, Cauchy loss so that drifted / re-localised
  stretches give way instead of bending the map); rotations free. The priors carry the metric scale and gravity.
  The 1286.24 s re-localisation jump splits the priors into two segments: no prior couples frames across it (there are
  only absolute priors), the visual matches across it decide where the boundary frames go.
4 loop closure by annealing (pt2): the ARCore drift between passes (revisits ~30 px off under the ARCore poses) keeps the
  cross-pass matches out of the tracks, so BA never sees them. Re-triangulate with merge/complete thresholds ANNEAL px, BA
  (soft-L1 loss, 4 px), filter at the same threshold, down to 4 px. Then a final BA and filter at 4 px.
--yaw-pw (pt4): piecewise-constant yaw per section (orchestrator 12/10: B3 axis E-W, offsets at the floor changes).
--yaw-drift W (deg / 1000 s): the ARCore track is first corrected for a linear yaw drift (s3.undrift, reference time
--yaw-ref) before it becomes initial poses and priors; W comes from the diagnostic overlay fit (overlay.py --drift).
--loopcorr (pt3): add the loop-closure position correction delta(t) of out/loopcorr.json (loops.py) to the ARCore centres.
--tag: output out/sfm-<model><tag>.
Writes out/sfm-<model><tag>/ and out/sfm-<model><tag>/build.json"""
import argparse, json, shutil, numpy as np, pycolmap
from s3 import D, IMAGES, OUT, JUMP_T, lines, name_t, progress, track, undrift, arcore_cam_from_world, parse_pw

ap = argparse.ArgumentParser(); ap.add_argument("model", choices=["map", "ref"])
ap.add_argument("--anneal", default="80,30,12,4"); ap.add_argument("--sigma", type=float, default=1.0)
ap.add_argument("--yaw-pw", default="", help="piecewise yaw, e.g. 525:-13.5,825:-4.6 (s3.parse_pw)"); ap.add_argument("--yaw-drift", type=float, default=0.0); ap.add_argument("--yaw-ref", type=float, default=1514.0); ap.add_argument("--tag", default="")
ap.add_argument("--loopcorr", default="", help="out/<file> from loops.py, added to the ARCore positions")
a = ap.parse_args()
names = lines("images_map.txt" if a.model == "map" else "images_all.txt"); keep = set(names)
F = undrift(track()[1], a.yaw_drift, a.yaw_ref, parse_pw(a.yaw_pw)) if a.yaw_drift or a.yaw_pw else None
pose = {}
for l in (D / "frames.tsv").read_text().splitlines():
    if not l.strip(): continue
    n, j, _, _, q = l.split("\t"); v = [float(x) for x in q.split()]
    if n not in keep: continue
    if F is None: pose[n] = (pycolmap.Rotation3d(np.array(v[1:4] + v[:1])), np.array(v[4:]))  # xyzw
    else: Rm, tv = arcore_cam_from_world(F[int(j)]); pose[n] = (pycolmap.Rotation3d(Rm), tv)
if a.loopcorr:  # position correction delta(t) from loops.py, interpolated separately before / after the jump
    L = json.loads((OUT / a.loopcorr).read_text()); kn = np.array(L["knots"]); dl = np.array(L["delta"])
    for n in names:
        t = name_t(n); sg = kn < JUMP_T + 1e-4 if t < JUMP_T else kn > JUMP_T
        d = np.array([np.interp(t, kn[sg], dl[sg, c]) for c in range(3)]); Rm = pose[n][0].matrix()
        pose[n] = (pose[n][0], -Rm @ (-(Rm.T @ pose[n][1]) + d))
db = OUT / "database.db"; dst = OUT / f"sfm-{a.model}{a.tag}"; tmp = OUT / f"_tri-{a.model}{a.tag}"
for p in (dst, tmp): shutil.rmtree(p, ignore_errors=True); p.mkdir(parents=True)
with pycolmap.Database.open(db) as dbh:
    cams = dbh.read_all_cameras(); cam = cams[0] if isinstance(cams, list) else next(iter(cams.values()))
    ids = {im.name: im.image_id for im in dbh.read_all_images()}
rec = pycolmap.Reconstruction(); rec.add_camera_with_trivial_rig(cam)
for n in names:
    rec.add_image_with_trivial_frame(pycolmap.Image(name=n, camera_id=cam.camera_id, image_id=ids[n]), pycolmap.Rigid3d(*pose[n]))
centre = lambda im: im.projection_center()
prior_c = {n: -(pose[n][0].matrix().T @ pose[n][1]) for n in names}

topts = pycolmap.IncrementalPipelineOptions()
topts.triangulation.min_angle = 1.5
def triangulate(r, clear):
    return pycolmap.triangulate_points(r, db, IMAGES, tmp, clear_points=clear, options=topts, refine_intrinsics=False)


def ba(r):
    o = pycolmap.BundleAdjustmentOptions(); o.refine_focal_length = o.refine_principal_point = o.refine_extra_params = False; o.print_summary = False
    o.ceres.loss_function_type = pycolmap.LossFunctionType.SOFT_L1; o.ceres.loss_function_scale = 4.0; o.ceres.solver_options.max_num_iterations = 300
    cfg = pycolmap.BundleAdjustmentConfig()
    for iid in r.reg_image_ids(): cfg.add_image(iid)
    cfg.set_constant_cam_intrinsics(cam.camera_id)
    po = pycolmap.PosePriorBundleAdjustmentOptions(); po.ceres.prior_position_loss_function_type = pycolmap.LossFunctionType.CAUCHY
    cov = np.eye(3) * a.sigma ** 2; pri = []
    for iid in r.reg_image_ids():
        im = r.images[iid]
        pri.append(pycolmap.PosePrior(corr_data_id=im.data_id, position=prior_c[im.name], position_covariance=cov,
                                      coordinate_system=pycolmap.PosePriorCoordinateSystem.CARTESIAN))
    s = pycolmap.create_pose_prior_bundle_adjuster(o, po, cfg, pri, r).solve()
    return s


def stats(r, tag):
    dv = np.array([np.linalg.norm(centre(r.images[i]) - prior_c[r.images[i].name]) for i in r.reg_image_ids()])
    st = {"tag": tag, "images": r.num_reg_images(), "points3D": r.num_points3D(), "mean_reproj_px": round(r.compute_mean_reprojection_error(), 3),
          "mean_track": round(r.compute_mean_track_length(), 2), "obs_per_image": round(r.compute_mean_observations_per_reg_image(), 1),
          "shift_from_arcore_m": {k: round(float(np.percentile(dv, p)), 3) for k, p in (("median", 50), ("p90", 90), ("max", 100))}}
    print(json.dumps(st), flush=True); return st


log = []
rec = triangulate(rec, True); log.append(stats(rec, "triangulated"))
for thr in [float(v) for v in a.anneal.split(",")]:
    s = ba(rec); log.append(stats(rec, f"ba ({s.termination_type if hasattr(s, 'termination_type') else ''})"))
    nf = pycolmap.ObservationManager(rec).filter_all_points3D(max(thr, 4.0), 1.5)
    topts.triangulation.merge_max_reproj_error = topts.triangulation.complete_max_reproj_error = thr
    rec = triangulate(rec, False); log.append(stats(rec, f"filtered {nf} obs at {max(thr, 4.0)} px, retriangulated (merge/complete {thr} px)"))
s = ba(rec); nf = pycolmap.ObservationManager(rec).filter_all_points3D(4.0, 1.5); log.append(stats(rec, f"final ba, filtered {nf}"))
# shift around the re-localisation jump, per side
sh = {}
for i in rec.reg_image_ids():
    im = rec.images[i]; tt = name_t(im.name)
    if abs(tt - JUMP_T) < 60: sh.setdefault("before" if tt < JUMP_T else "after", []).append((tt, (centre(im) - prior_c[im.name]).round(2).tolist()))
rec.write(dst)
out = {"model": a.model, "loopcorr": a.loopcorr, "yaw_pw": a.yaw_pw, "yaw_drift": a.yaw_drift, "yaw_ref": a.yaw_ref, "sigma": a.sigma, "anneal": a.anneal, "log": log,
       "jump_shift": {k: v[::4] for k, v in sh.items()}}
(dst / "build.json").write_text(json.dumps(out, indent=1))
progress(f"build {a.model}{a.tag} (loopcorr {a.loopcorr}, yaw pw {a.yaw_pw}, yaw drift {a.yaw_drift}): {log[-1]}")
