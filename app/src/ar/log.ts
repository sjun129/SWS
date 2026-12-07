/** FR-VPS-09: one row per localize attempt, kept in memory for this app session, exportable as CSV. */
import type { LocalizeResult } from "../core/vps/localizer.ts";

export interface LocalizeLogEntry {
  timestamp: string; // ISO 8601, local offset kept out on purpose: UTC sorts and compares cleanly
  success: boolean;
  accepted: boolean; // passed the confidence threshold and updated the alignment
  reason: string;
  confidence: number | null;
  inliers: number | null;
  elapsedMs: number | null;
  roundTripMs: number | null;
}

export const localizeLog: LocalizeLogEntry[] = [];

export function logEntry(result: LocalizeResult, accepted: boolean, now = new Date()): LocalizeLogEntry {
  return {
    timestamp: now.toISOString(),
    success: result.success,
    accepted,
    reason: result.reason ?? "",
    confidence: result.confidence ?? null,
    inliers: result.inliers ?? null,
    elapsedMs: result.elapsedMs ?? null,
    roundTripMs: result.roundTripMs ?? null,
  };
}

const COLUMNS: (keyof LocalizeLogEntry)[] = [
  "timestamp",
  "success",
  "accepted",
  "reason",
  "confidence",
  "inliers",
  "elapsedMs",
  "roundTripMs",
];

const cell = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** RFC 4180 CSV with a header row; empty cells for missing values. */
export function toCsv(rows: readonly LocalizeLogEntry[]): string {
  return [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
