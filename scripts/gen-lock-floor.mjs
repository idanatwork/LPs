// Generates the season-aware fallback-lock table used by tefila/boot.js (only when shabbat-lock.mjs fails to load).
// For each calendar month (Israel local time, DST included) over many years:
//   friStart = earliest candle-lighting (sunset - 20 min) of ANY day in the month, minus 45 min, rounded DOWN to 15 min
//   satEnd   = latest Rabbeinu Tam (sunset + 72 seasonal min) of ANY day in the month, plus 30 min, rounded UP to 15 min
import { Location, Zmanim } from "@hebcal/core";
import { ORANIT, computeFromSun } from "../tefila/zmanim-calc.mjs";
const loc = new Location(ORANIT.lat, ORANIT.lon, true, ORANIT.tz, "Oranit", "IL");
const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: ORANIT.tz, hour: "2-digit", minute: "2-digit", hour12: false });
const mins = (d) => { const [h, m] = fmt.format(d).split(":").map(Number); return h * 60 + m; };
const earliest = Array(12).fill(1e9), latest = Array(12).fill(-1);
for (let y = 2024; y <= 2033; y++) for (let m = 0; m < 12; m++) for (let d = 1; d <= 31; d++) {
  const dt = new Date(Date.UTC(y, m, d, 10, 0, 0)); if (dt.getUTCMonth() !== m) continue;
  const t = computeFromSun(new Zmanim(loc, dt, false).sunrise(), new Zmanim(loc, dt, false).sunset());
  earliest[m] = Math.min(earliest[m], mins(t.candles)); latest[m] = Math.max(latest[m], mins(t.rabbeinuTam));
}
const down = (v) => Math.floor(v / 15) * 15, up = (v) => Math.ceil(v / 15) * 15;
const fri = earliest.map((v) => down(v - 45)), sat = latest.map((v) => up(v + 30));
const hm = (v) => String(Math.floor(v / 60)).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0");
if (process.argv[2] === "json") console.log(JSON.stringify({ fri, sat }));
else for (let m = 0; m < 12; m++) console.log(`month ${String(m + 1).padStart(2)}  earliest candles ${hm(earliest[m])}  -> Friday lock from ${hm(fri[m])}   latest RT ${hm(latest[m])} -> Saturday lock until ${hm(sat[m])}`);
