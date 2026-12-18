"""MASt3R-SLAM on one folder of jpg frames named <ms>.jpg (slam_frames.py), calibrated, no viz.
Same loop as MASt3R-SLAM/main.py, plus: every tracked frame's pose relative to the keyframe it was tracked
against is stored and recomposed with the final (backend-optimised) keyframe poses, so ALL frames get a pose,
not only keyframes.  Run in ~/slam/env from ~/slam/MASt3R-SLAM:
python run_slam.py <frames_dir> <out.txt> [--start 0 --patience 12 --f 645 --cx 270 --cy 480 --buffer 640 --window 200]
Tracking loss: MASt3R-SLAM only relocalises against keyframes it already has, so walking on into a new area never
recovers. After --patience frames in RELOC the run stops, writes what it has and prints "LOST <frame index>";
slam_video.sh then starts a new segment there (segments are tied together later by slam2map.py like separate videos).
out.txt: t_seconds tx ty tz qx qy qz qw kf(0/1)   (T_WC, camera-to-world, OpenCV axes, SLAM units)"""
import argparse, pathlib, sys, time
import numpy as np, torch, lietorch, cv2
import torch.multiprocessing as mp

sys.path.insert(0, str(pathlib.Path.home() / "slam/MASt3R-SLAM"))
import types  # noqa: E402
_viz = types.ModuleType("mast3r_slam.visualization"); _viz.WindowMsg = _viz.run_visualization = None
sys.modules["mast3r_slam.visualization"] = _viz  # main.py imports the viewer (in3d/imgui, not installed); headless here
from mast3r_slam.config import load_config, config  # noqa: E402
from mast3r_slam.dataloader import Intrinsics, MonocularDataset  # noqa: E402
from mast3r_slam.frame import Mode, SharedKeyframes, SharedStates, create_frame  # noqa: E402
from mast3r_slam.mast3r_utils import load_mast3r, mast3r_inference_mono  # noqa: E402
from mast3r_slam.lietorch_utils import as_SE3  # noqa: E402
from mast3r_slam.tracker import FrameTracker  # noqa: E402
from main import run_backend  # noqa: E402


class Folder(MonocularDataset):
    def __init__(self, d):
        super().__init__()
        self.rgb_files = sorted(pathlib.Path(d).glob("*.jpg"))
        self.timestamps = np.array([int(p.stem) / 1000 for p in self.rgb_files])


if __name__ == "__main__":
    mp.set_start_method("spawn"); torch.backends.cuda.matmul.allow_tf32 = True; torch.set_grad_enabled(False)
    ap = argparse.ArgumentParser(); ap.add_argument("frames"); ap.add_argument("out")
    ap.add_argument("--f", type=float, default=645); ap.add_argument("--cx", type=float, default=270); ap.add_argument("--cy", type=float, default=480)
    ap.add_argument("--start", type=int, default=0); ap.add_argument("--patience", type=int, default=12)
    ap.add_argument("--buffer", type=int, default=640)  # ~7 MB GPU per keyframe slot, preallocated
    ap.add_argument("--window", type=int, default=200)
    a = ap.parse_args()
    load_config(str(pathlib.Path.home() / "slam/MASt3R-SLAM/config/calib.yaml"))
    config["dataset"]["subsample"] = 1; config["local_opt"]["window_size"] = a.window; config["use_calib"] = True
    ds = Folder(a.frames); h0, w0 = cv2.imread(str(ds.rgb_files[0])).shape[:2]
    ds.use_calibration = True
    ds.camera_intrinsics = Intrinsics.from_calib(ds.img_size, w0, h0, [a.f, a.f, a.cx, a.cy])
    h, w = ds.get_img_shape()[0]
    device = "cuda:0"; manager = mp.Manager()
    keyframes = SharedKeyframes(manager, h, w, buffer=a.buffer); states = SharedStates(manager, h, w)
    model = load_mast3r(device=device); model.share_memory()
    K = torch.from_numpy(ds.camera_intrinsics.K_frame).to(device, dtype=torch.float32); keyframes.set_intrinsics(K)
    tracker = FrameTracker(model, keyframes, device)
    backend = mp.Process(target=run_backend, args=(config, model, states, keyframes, K)); backend.start()
    rel = {}  # frame index -> (keyframe slot, T_kf^-1 * T_frame as Sim3 data)
    kf_of_frame = {}
    t0 = time.time(); in_reloc = 0; lost = None
    for i in range(a.start, len(ds)):
        mode = states.get_mode()
        _, img = ds[i]
        T_WC = lietorch.Sim3.Identity(1, device=device) if i == a.start else states.get_frame().T_WC
        frame = create_frame(i, img, T_WC, img_size=ds.img_size, device=device)
        if mode == Mode.INIT:
            X, C = mast3r_inference_mono(model, frame); frame.update_pointmap(X, C)
            keyframes.append(frame); kf_of_frame[i] = len(keyframes) - 1
            states.queue_global_optimization(len(keyframes) - 1); states.set_mode(Mode.TRACKING); states.set_frame(frame)
            continue
        add_kf = False
        if mode == Mode.TRACKING:
            kslot = len(keyframes) - 1; kT = keyframes[kslot].T_WC
            add_kf, _, try_reloc = tracker.track(frame); in_reloc = 0
            if try_reloc: states.set_mode(Mode.RELOC)
            else: rel[i] = (kslot, (kT.inv() * frame.T_WC).data.cpu().clone())
            states.set_frame(frame)
        elif mode == Mode.RELOC:
            in_reloc += 1
            if in_reloc > a.patience: lost = i; break
            X, C = mast3r_inference_mono(model, frame); frame.update_pointmap(X, C); states.set_frame(frame); states.queue_reloc()
        if add_kf:
            keyframes.append(frame); kf_of_frame[i] = len(keyframes) - 1; states.queue_global_optimization(len(keyframes) - 1)
            if len(keyframes) >= a.buffer - 1: print("BUFFER FULL", flush=True); break
        if i % 30 == 0: pathlib.Path(a.out + ".progress").write_text(str(i))  # slam_video.sh resumes here after a timeout
        if i % 300 == 0:
            print(f"frame {i}/{len(ds)} kf {len(keyframes)} fps {i / (time.time() - t0):.1f} gpu {torch.cuda.max_memory_allocated() / 2**30:.1f} GB", flush=True)
    t_wait = time.time()
    while time.time() - t_wait < 180:  # let the backend finish queued optimisations (bounded: v5398_s22 hung here for 10 h)
        with states.lock:
            if len(states.global_optimizer_tasks) == 0: break
        time.sleep(0.1)
    states.set_mode(Mode.TERMINATED); backend.join(60)
    if backend.is_alive(): backend.terminate(); print("backend terminated after timeout", flush=True)
    # slot -> dataset frame index: a reloc keyframe can be popped, so read dataset_idx from the buffer
    slot_frame = {s: int(keyframes.dataset_idx[s]) for s in range(len(keyframes))}
    rows = []
    for s in range(len(keyframes)):
        T = as_SE3(keyframes[s].T_WC).data.cpu().numpy().reshape(-1); rows.append((slot_frame[s], T, 1))
    kf_frames = set(slot_frame.values())
    for i, (s, r) in rel.items():
        if i in kf_frames or s >= len(keyframes): continue
        T = as_SE3(keyframes[s].T_WC * lietorch.Sim3(r.to(device))).data.cpu().numpy().reshape(-1); rows.append((i, T, 0))
    rows.sort(key=lambda r: r[0])
    with open(a.out, "w") as f:
        for i, T, k in rows: f.write(f"{ds.timestamps[i]:.3f} " + " ".join(f"{v:.6f}" for v in T[:7]) + f" {k}\n")
    if lost is not None: print(f"LOST {lost}", flush=True)
    print(f"DONE {len(ds)} frames, {len(keyframes)} keyframes, {len(rows)} poses, {time.time() - t0:.0f} s", flush=True)
