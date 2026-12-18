// Fills destination coordinates (`geo`) in station data from Kakao Local keyword search. Build-time only:
// reads KAKAO_REST_KEY from .env.local (never bundled, never printed). Run: npm run geocode
// Only destinations without `geo` are looked up, within 1 km of the station; "… 방면" (direction) entries are skipped.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Station } from "../src/core/types.ts";

const root = join(import.meta.dirname, "..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const key = env.KAKAO_REST_KEY;
if (!key) throw new Error("KAKAO_REST_KEY missing in .env.local");

const dataDir = join(root, "src", "data");
for (const file of readdirSync(dataDir).filter((f) => f.endsWith(".json"))) {
  const path = join(dataDir, file);
  let text = readFileSync(path, "utf8");
  const st = JSON.parse(text) as Partial<Station>;
  if (!st.geo || !st.destinations) continue;
  for (const d of st.destinations) {
    const ko = d.name.ko ?? d.name.en ?? "";
    if (d.geo || ko.endsWith("방면")) continue;
    const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
    url.search = new URLSearchParams({ query: `${st.name?.ko ?? ""} ${ko.split("·")[0]}`, x: String(st.geo.lon), y: String(st.geo.lat), radius: "1000", sort: "accuracy", size: "1" }).toString();
    const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
    if (!res.ok) throw new Error(`Kakao ${res.status} for ${ko}`);
    const doc = ((await res.json()) as { documents: { place_name: string; x: string; y: string }[] }).documents[0];
    if (!doc) {
      console.log(`${file}: ${ko}: no result within 1 km, keeps its exit`);
      continue;
    }
    const geo = `"geo": { "lat": ${Number(doc.y).toFixed(6)}, "lon": ${Number(doc.x).toFixed(6)} }`;
    // Insert next to the destination's exitNodeId (one destination per exit) to keep the file's formatting.
    const re = new RegExp(`(\\r?\\n([ \\t]*)"exitNodeId": "${d.exitNodeId}",?)`);
    const m = text.match(re);
    if (!m) throw new Error(`exitNodeId ${d.exitNodeId} not found in ${file}`);
    const nl = m[1].startsWith("\r") ? "\r\n" : "\n";
    text = text.replace(re, m[1].endsWith(",") ? `${m[1]}${nl}${m[2]}${geo},` : `${m[1]},${nl}${m[2]}${geo}`);
    console.log(`${file}: ${ko} -> ${doc.place_name}`);
  }
  writeFileSync(path, text);
}
