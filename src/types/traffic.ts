export type TrafficStatus = 'clear' | 'slow' | 'jammed';

export type Direction = 'inbound' | 'outbound';

export type CauseTag =
  | 'Flooding'
  | 'Roadworks'
  | 'Accident'
  | 'VIP Convoy'
  | 'Checkpoint'
  | 'Rush Hour';

export interface BypassOption {
  corridorId: string;
  name: string;
  hint: string;
}

export interface Corridor {
  id: string;
  name: string;
  segment: string;
  direction: Direction;
  status: TrafficStatus;
  baselineStatus: TrafficStatus;
  cause: CauseTag | null;
  causeReason?: string | null;
  delayMinutes?: number | null;
  updatedAt: string; // ISO 8601
  center: [number, number];
  coordinates: [number, number][];
  bypasses: BypassOption[];
}

export interface CorridorReportPayload {
  status: TrafficStatus;
  cause: CauseTag | null;
}

export const CAUSE_TAGS: CauseTag[] = [
  'Flooding',
  'Roadworks',
  'Accident',
  'VIP Convoy',
  'Checkpoint',
  'Rush Hour',
];

export const REPORT_EXPIRY_MINUTES = 45;

export interface RoutePoint {
  name: string;
  lat: number | null;
  lng: number | null;
}

export interface SavedRushHourRoute {
  id: string;
  label: string;
  origin: RoutePoint;
  destination: RoutePoint;
  createdAt: string;
  // Optional legacy fields for backward compatibility with older saved corridor routes
  name?: string;
  corridorId?: string;
  corridorName?: string;
}
