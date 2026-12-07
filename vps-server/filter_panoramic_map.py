import argparse
import itertools
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import pycolmap


def build(source, output, radius):
    """Keep registered views supported by a strict majority at the same capture instant."""
    meta = json.loads((source / "meta.json").read_text())
    rec = pycolmap.Reconstruction(meta["sfm"])
    groups = defaultdict(list)
    with np.load(source / "global.npz") as index:
        names = index["names"]
        by_name = {im.name: im for im in rec.images.values()}
        for i, name in enumerate(names):
            prefix, sep, yaw = str(name).rpartition("_y")
            if not sep or not yaw.removesuffix(".jpg").isdigit():
                raise ValueError(f"Unexpected perspective-view name: {name}")
            pos = by_name[str(name)].projection_center() * meta["frame"]["scale"]
            groups[prefix].append((i, pos))
        keep = []
        for views in groups.values():
            if len(views) < 3:
                keep.extend(i for i, _ in views)
                continue
            positions = np.array([pos for _, pos in views])
            distances = np.linalg.norm(positions[:, None] - positions, axis=2)
            # At most eight yaw views. Only remove outliers when a unique majority agrees.
            for size in range(len(views), len(views) // 2, -1):
                clusters = [c for c in itertools.combinations(range(len(views)), size)
                            if distances[np.ix_(c, c)].max() <= radius]
                if clusters:
                    members = clusters[0] if len(clusters) == 1 else range(len(views))
                    keep.extend(views[k][0] for k in members)
                    break
            else:
                keep.extend(i for i, _ in views)
        keep.sort()
        output.mkdir(parents=True, exist_ok=False)
        np.savez(output / "global.npz", names=names[keep], desc=index["desc"][keep])
    meta.pop("group", None)
    meta.update(mapId=output.name, images=len(keep), parentMapId=meta["mapId"],
                sameFrameRadius=radius)
    (output / "meta.json").write_text(json.dumps(meta, indent=2))
    print(f"{len(names)} source views, {len(keep)} retained", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--radius", type=float, default=1.0)
    args = parser.parse_args()
    if args.radius <= 0:
        parser.error("radius must be positive")
    build(args.source, args.output, args.radius)
