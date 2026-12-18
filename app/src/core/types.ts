// Data model. Station/Node/Edge/Destination follow 요구사항명세서 §6.1 exactly.

export type Lang = "en" | "zh-Hant" | "zh-Hans" | "ja" | "ko";
/** Localized string. Missing languages fall back to en (see i18n). */
export type Text = Partial<Record<Lang, string>>;

/** [x, y, z] in meters, map frame (see geo/align.ts for frame conventions). */
export type Vec3 = [number, number, number];
/** Unit quaternion [x, y, z, w]. */
export type Quat = [number, number, number, number];

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Pose {
  position: Vec3;
  rotation: Quat;
}

export interface Station {
  id: string; // "seomyeon"
  name: Text;
  lines: string[]; // ["1", "2"]
  vpsMapId?: string; // only stations with a VPS map
  /** WGS84 of the station-local frame origin (node pos [0,0,0]; x east, z south) for place search; VPS stations omit it. */
  geo?: LatLon;
  /** Geographic north as a VPS-map floor vector [x, z] (unit), for the AR compass once aligned. Estimate; see _note. */
  mapNorth?: [number, number];
  nodes: Node[];
  edges: Edge[];
  destinations: Destination[];
}

export type NodeType =
  | "platform"
  | "gate"
  | "junction"
  | "elevator"
  | "escalator"
  | "exit"
  | "transfer"
  | "ticket_machine";

export interface Node {
  id: string;
  type: NodeType;
  name: Text;
  pos?: Vec3; // map frame (m), VPS route nodes only
  floor: number; // B1 = -1
  relocalize?: boolean; // relocalize on arrival (junctions etc.)
  signImageId?: string;
}

export type EdgeAction =
  | "straight"
  | "turn_left"
  | "turn_right"
  | "up_escalator"
  | "down_escalator"
  | "up_stairs"
  | "down_stairs"
  | "elevator"
  | "pass_gate"
  | "exit_gate";

export interface Edge {
  from: string;
  to: string; // directed
  action: EdgeAction;
  stairs: boolean;
  seconds: number;
  photo: string;
  enabled: boolean; // false while closed / under construction
  /** Map-frame waypoints between `from` and `to` along the walkable path (from the capture walk), in walking order. */
  via?: Vec3[];
}

export interface Destination {
  name: Text;
  aliases: string[];
  /** Fallback exit, used only when `geo` is missing; otherwise the exit nearest `geo` is used (see features/places). */
  exitNodeId: string;
  /** Where the place is (WGS84), from scripts/kakao-geocode.ts. */
  geo?: LatLon;
  /** Walk time from the exit; omitted until measured in the field survey. */
  walkMinutes?: number;
}

// --- Trips (FR-TRIP-*), static line data, no realtime info (FR-TRIP-06) ---

export type TripWarning = "transfer_outside_gates" | "single_ticket_no_transfer";

export type TripLeg =
  /** fromScode/toScode: Busan Metro timetable station codes (data/timetable.json) when the leg has one. */
  | { kind: "ride"; line: string; from: Text; to: Text; minutes: number; stops?: number; fromScode?: string; toScode?: string }
  | {
      kind: "transfer";
      stationId: string;
      fromNodeId: string;
      toNodeId: string;
      minutes: number;
      warnings: TripWarning[];
    }
  | { kind: "exit"; stationId: string; fromNodeId: string; exitNodeId: string; minutes: number };

export interface Trip {
  id: string;
  /** Start point id (FR-TRIP-03): "gimhae_airport" | "sasang" | "seomyeon". */
  originId: string;
  origin: Text;
  /** Approximate location of the origin station, to match searched / current locations to it. */
  originGeo?: LatLon;
  destinationStationId: string;
  legs: TripLeg[];
  /** Includes the Busan-Gimhae light rail (affects ticket advice, FR-TICKET-02). */
  usesLightRail: boolean;
}

// --- Fares / ticket options (FR-TICKET-*, §6.3). Facts unverified until OPEN-4 is closed. ---

export type TicketOptionId = "cash_machine" | "busan_metro_app" | "wechat_pay" | "visit_busan_pass" | "transit_card";

export interface TicketOption {
  id: TicketOptionId;
  name: Text;
  requirements: Text;
  howToPay: Text;
  /** Line ids, e.g. ["1","2","3","4","BGL"]. BGL = Busan-Gimhae Light Rail. */
  validLines: string[];
  /** Transfer discount/continuation between lines; null = unknown. */
  transferAllowed: boolean | null;
  /** KRW; null until verified. Never hard-code prices in UI or video (FR-GUIDE-03). */
  priceKrw: number | null;
  note?: Text;
  link?: string;
  verified: boolean;
  source: string;
  checkedAt: string | null; // ISO date
}

export interface FareData {
  version: string;
  options: TicketOption[];
}
