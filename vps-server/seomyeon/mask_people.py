"""Drop SuperPoint keypoints on people (photographer and companions move with the 360 camera, so their
features say 'the camera did not move'). python mask_people.py [video ...]   (default: all)
Reads out/feats.h5, writes out/feats_masked.h5 (same layout, keypoints on people removed)."""
import sys, h5py, numpy as np, torch, cv2
from pathlib import Path
from torchvision.models.segmentation import deeplabv3_resnet101, DeepLabV3_ResNet101_Weights
V = Path("data/seomyeon/views"); OUT = V / "out"
w = DeepLabV3_ResNet101_Weights.DEFAULT; net = deeplabv3_resnet101(weights=w).eval().cuda(); tf = w.transforms()
PERSON = w.meta["categories"].index("person")
vids = sys.argv[1:]
src = h5py.File(OUT / "feats.h5", "r"); dst = h5py.File(OUT / "feats_masked.h5", "a")
names = []
src.visititems(lambda n, o: names.append(n.rsplit("/", 1)[0]) if isinstance(o, h5py.Dataset) and n.endswith("keypoints") else None)
names = [n for n in names if not vids or n.split("/")[0] in vids]
kept = total = 0
with torch.inference_mode():
    for i in range(0, len(names), 32):
        batch = names[i:i + 32]
        imgs = [cv2.cvtColor(cv2.imread(str(V / "images" / n)), cv2.COLOR_BGR2RGB) for n in batch]
        x = torch.stack([tf(torch.from_numpy(im).permute(2, 0, 1)) for im in imgs]).cuda()
        out = net(x)["out"]; out = torch.nn.functional.interpolate(out, size=imgs[0].shape[:2], mode="bilinear")
        masks = (out.argmax(1) == PERSON).cpu().numpy().astype(np.uint8)
        for n, mk in zip(batch, masks):
            mk = cv2.dilate(mk, np.ones((15, 15), np.uint8))
            g = src[n]; kp = g["keypoints"][()]
            xi = np.clip(np.round(kp[:, 0]).astype(int), 0, mk.shape[1] - 1); yi = np.clip(np.round(kp[:, 1]).astype(int), 0, mk.shape[0] - 1)
            keep = mk[yi, xi] == 0; kept += keep.sum(); total += len(keep)
            if n in dst: del dst[n]
            o = dst.create_group(n)
            for k in g:
                a = g[k][()]
                o.create_dataset(k, data=a[..., keep] if k == "descriptors" else a[keep] if k in ("keypoints", "scores") else a)
            for k, v in g.attrs.items(): o.attrs[k] = v
print(f"{len(names)} images, kept {kept}/{total} keypoints ({kept / total:.1%})")
