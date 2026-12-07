// Fetch Busan Metro timetables (data.go.kr B551542/trainTime/getTrainTime) for the stations the
// app's trips use and write src/data/timetable.json. Build-time only: the key never ships in the app.
//   node --env-file=.env.local scripts/fetch-timetable.mjs
import { writeFileSync } from "node:fs";

const KEY = process.env.DATA_GO_KR_KEY;
if (!KEY) throw new Error("DATA_GO_KR_KEY missing (put it in .env.local)");
const ENDPOINT = "https://apis.data.go.kr/B551542/trainTime/getTrainTime";
// Legs that ride Busan Metro: [from scode, to scode]. 227 = Sasang (L2), 219 = Seomyeon (L2).
const LEGS = [["227", "219"], ["113", "119"]]; // + 113 = Busan Station (L1), 119 = Seomyeon (L1)

async function rows(scode) {
  const out = [];
  for (let page = 1; ; page++) {
    const q = new URLSearchParams({ serviceKey: KEY, scode, numOfRows: "1000", pageNo: String(page), resultType: "json" });
    const j = await (await fetch(`${ENDPOINT}?${q}`)).json();
    const items = j.body?.items?.item ?? [];
    out.push(...(Array.isArray(items) ? items : [items]));
    if (out.length >= (j.body?.totalCount ?? 0) || items.length === 0) return out;
  }
}
const sec = (t) => { const [h, m, s] = t.split(":").map(Number); return h * 3600 + m * 60 + s; };

const stations = {};
const legs = [];
for (const [from, to] of LEGS) {
  const [a, b] = [await rows(from), await rows(to)];
  // Same train number + day type at both stations -> direction and ride time.
  const atB = new Map(b.map((r) => [`${r.dayType}|${r.trainno}`, r]));
  const rides = {};
  for (const r of a) {
    const o = atB.get(`${r.dayType}|${r.trainno}`);
    if (!o) continue;
    const d = sec(o.arrtime) - sec(r.arrtime);
    if (d > 0 && d < 3600) (rides[r.updown] ??= []).push(d);
  }
  const updown = Object.entries(rides).sort((x, y) => y[1].length - x[1].length)[0]?.[0];
  if (updown === undefined) throw new Error(`no matching trains ${from}->${to}`);
  const ds = rides[updown].sort((x, y) => x - y);
  legs.push({ from, to, updown, rideSeconds: ds[Math.floor(ds.length / 2)] });
  for (const [code, list] of [[from, a], [to, b]]) {
    const s = (stations[code] ??= { name: list[0]?.sname, line: list[0]?.line, departures: {} });
    for (const r of list) if (r.updown === updown) (s.departures[r.dayType] ??= []).push(r.arrtime.slice(0, 5));
    for (const k in s.departures) s.departures[k] = [...new Set(s.departures[k])].sort();
  }
}
const data = {
  _note: "Busan Metro timetable for trip legs. dayType as in the API (see src/features/timetable). Regenerate with scripts/fetch-timetable.mjs.",
  source: ENDPOINT,
  fetchedAt: new Date().toISOString().slice(0, 10),
  legs,
  stations,
};
writeFileSync(new URL("../src/data/timetable.json", import.meta.url), JSON.stringify(data, null, 1) + "\n");
console.log(JSON.stringify({ legs, counts: Object.fromEntries(Object.entries(stations).map(([k, v]) => [k, Object.fromEntries(Object.entries(v.departures).map(([d, l]) => [d, l.length]))])) }));
