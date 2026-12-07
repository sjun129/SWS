import { logEntry, toCsv } from "../log";

test("CSV export: header, values, empty cells, quoting", () => {
  const now = new Date("2026-11-23T03:04:05.000Z");
  const csv = toCsv([
    logEntry({ success: true, confidence: 0.86, inliers: 412, elapsedMs: 640, roundTripMs: 910 }, true, now),
    logEntry({ success: false, reason: 'capture: "x", y', roundTripMs: 5000 }, false, now),
  ]);
  expect(csv).toBe(
    "timestamp,success,accepted,reason,confidence,inliers,elapsedMs,roundTripMs\n" +
      "2026-11-23T03:04:05.000Z,true,true,,0.86,412,640,910\n" +
      '2026-11-23T03:04:05.000Z,false,false,"capture: ""x"", y",,,,5000\n',
  );
});
