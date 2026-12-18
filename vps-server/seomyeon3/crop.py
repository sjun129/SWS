"""Cut a time window out of a model (images with t in [t0, t1), their observations, points seen >= 2 times there).
python crop.py <src model> <dst model> <t0> [t1]   e.g. crop.py sfm-map-pt3 sfm-b1 1320  (B1: 1호선 대합실 -> 2호선 대합실 -> 벽돌 통로 -> 롯데)"""
import sys, numpy as np, pycolmap
from s3 import OUT, name_t

src, dst, t0 = sys.argv[1], sys.argv[2], float(sys.argv[3]); t1 = float(sys.argv[4]) if len(sys.argv) > 4 else 1e9
S = pycolmap.Reconstruction(OUT / src); keep = {i for i in S.reg_image_ids() if t0 <= name_t(S.images[i].name) < t1}
cam = S.images[next(iter(keep))].camera; R = pycolmap.Reconstruction(); R.add_camera_with_trivial_rig(cam)
for i in sorted(keep):
    im = S.images[i]
    R.add_image_with_trivial_frame(pycolmap.Image(name=im.name, camera_id=cam.camera_id, image_id=i,
                                                  points2D=[pycolmap.Point2D(p.xy) for p in im.points2D]), im.cam_from_world())
n = 0
for p in S.points3D.values():
    els = [e for e in p.track.elements if e.image_id in keep]
    if len(els) < 2: continue
    tr = pycolmap.Track()
    for e in els: tr.add_element(e.image_id, e.point2D_idx)
    R.add_point3D(p.xyz, tr, p.color); n += 1
(OUT / dst).mkdir(exist_ok=True); R.write(OUT / dst)
print(f"{dst}: {R.num_reg_images()} images (t {t0}-{min(t1, max(name_t(S.images[i].name) for i in keep)):.0f} s), {n} points, reproj {R.compute_mean_reprojection_error():.3f} px")
