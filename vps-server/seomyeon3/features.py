"""Step 2: SuperPoint (superpoint_aachen) on every frame (holdout included, the BA-corrected
reference model needs them), then drop keypoints on people (DeepLabV3, as ~/vps/mask_people.py).
Writes out/feats.h5, out/feats_masked.h5 (NetVLAD for the package is computed by package.py)."""
import cv2, h5py, numpy as np, torch
from hloc import extract_features
from torchvision.models.segmentation import deeplabv3_resnet101, DeepLabV3_ResNet101_Weights
from s3 import D, IMAGES, OUT, progress

OUT.mkdir(exist_ok=True)
names = (D / "images_all.txt").read_text().split()
extract_features.main(extract_features.confs["superpoint_aachen"], IMAGES, image_list=names, feature_path=OUT / "feats.h5")

w = DeepLabV3_ResNet101_Weights.DEFAULT; net = deeplabv3_resnet101(weights=w).eval().cuda(); tf = w.transforms()
PERSON = w.meta["categories"].index("person")
src = h5py.File(OUT / "feats.h5", "r"); dst = h5py.File(OUT / "feats_masked.h5", "w")
kept = total = 0; frac = []
with torch.inference_mode():
    for i in range(0, len(names), 16):
        batch = names[i:i + 16]
        full = [cv2.imread(str(IMAGES / n)) for n in batch]
        # frames 1080x1920 and photos 1980x3520 both become 576x1024, so one batch tensor works
        imgs = [cv2.cvtColor(cv2.resize(im, (576, 1024), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB) for im in full]
        x = torch.stack([tf(torch.from_numpy(im).permute(2, 0, 1)) for im in imgs]).cuda()
        out = torch.nn.functional.interpolate(net(x)["out"], size=(1024, 576), mode="bilinear")
        masks = (out.argmax(1) == PERSON).cpu().numpy().astype(np.uint8)
        for n, im, mk in zip(batch, full, masks):
            mk = cv2.dilate(mk, np.ones((9, 9), np.uint8)); frac.append(mk.mean())
            g = src[n]; kp = g["keypoints"][()]; sx, sy = 576 / im.shape[1], 1024 / im.shape[0]
            xi = np.clip(np.round(kp[:, 0] * sx).astype(int), 0, 575); yi = np.clip(np.round(kp[:, 1] * sy).astype(int), 0, 1023)
            keep = mk[yi, xi] == 0; kept += keep.sum(); total += len(keep)
            o = dst.create_group(n)
            for k in g:
                a = g[k][()]
                o.create_dataset(k, data=a[..., keep] if k == "descriptors" else a[keep] if k in ("keypoints", "scores") else a)
            for k, v in g.attrs.items(): o.attrs[k] = v
        if i % 800 == 0: print(i, "masked", flush=True)
print(f"{len(names)} images, kept {kept}/{total} keypoints ({kept / total:.1%}), person area mean {np.mean(frac):.1%}, "
      f"images with >20% person {np.mean(np.array(frac) > 0.2):.1%}")
progress(f"features: SuperPoint on {len(names)} frames, people masked: kept {kept / total:.1%} keypoints")
