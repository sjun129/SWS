/** The 3D content of the AR screen. Everything here is already in AR-frame coordinates. */
import { ViroARScene, ViroMaterials, ViroPolyline, ViroText, type ViroAnchor, type ViroCameraTransform } from "@reactvision/react-viro";
import type { Pose, Vec3 } from "../core/types.ts";
import { poseFromForwardUp } from "./camera.ts";

export interface ArSceneProps {
  /** Route polyline at floor level, empty until aligned. */
  path: Vec3[];
  /** Chevrons at action nodes (FR-AR-02), 3 points each. */
  arrows: Vec3[][];
  /** Step sentences and landmark labels (FR-AR-02/03). */
  labels: { pos: Vec3; text: string; landmark: boolean }[];
  /** AR_from_cam on every camera update (display-oriented camera). */
  onPlane: (anchor: ViroAnchor) => void;
  onRemoved: (anchor?: ViroAnchor) => void;
  onCamera: (pose: Pose) => void;
}

ViroMaterials.createMaterials({
  route: { diffuseColor: "#00A3FF", lightingModel: "Constant" },
  arrow: { diffuseColor: "#FFD400", lightingModel: "Constant" },
});

const TEXT = { fontSize: 22, color: "#FFFFFF", textAlign: "center", textAlignVertical: "center" } as const;
const LANDMARK = { ...TEXT, color: "#FFD400" } as const;

/** Viro passes viroAppProps through `sceneNavigator`; it re-renders when the screen's props change. */
export function ArScene(props?: { sceneNavigator?: { viroAppProps?: ArSceneProps } }) {
  const p = props?.sceneNavigator?.viroAppProps;
  if (!p) return <ViroARScene />;
  const onCam = (c: ViroCameraTransform) => p.onCamera(poseFromForwardUp(c.position, c.forward, c.up));
  return (
    <ViroARScene onCameraTransformUpdate={onCam} anchorDetectionTypes={["PlanesHorizontal"]}
      onAnchorFound={p.onPlane} onAnchorUpdated={p.onPlane} onAnchorRemoved={p.onRemoved}>
      {p.path.length >= 2 && <ViroPolyline points={p.path} thickness={0.3} materials={["route"]} />}
      {p.arrows.map((pts, i) => (
        <ViroPolyline key={`a${i}`} points={pts} thickness={0.2} materials={["arrow"]} />
      ))}
      {p.labels.map((l, i) => (
        <ViroText
          key={`l${i}`}
          text={l.text}
          position={l.pos}
          width={2.5}
          height={0.6}
          scale={[0.5, 0.5, 0.5]}
          style={l.landmark ? LANDMARK : TEXT}
          outerStroke={{ type: "Outline", width: 2, color: "#000000" }}
          transformBehaviors={["billboard"]}
        />
      ))}
    </ViroARScene>
  );
}
