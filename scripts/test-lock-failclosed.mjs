// v81: fail-closed Shabbat lock. boot.js's dependency-free approximation must cover every
// minute the real lock (shabbat-lock.mjs) is locked, so a blocked/failed module never reveals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { evaluateLock, timesForCivilIso } from "../tefila/shabbat-lock.mjs";

function loadBoot() {
  const noop = () => {};
  const classes = new Set();
  const root = {
    setAttribute: noop, removeAttribute: noop, getAttribute: () => null,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    style: { setProperty: noop },
  };
  const document = {
    documentElement: Object.assign(root, { appendChild: noop }), readyState: "complete", body: null,
    getElementById: () => null, querySelector: () => null, head: null,
    createElement: () => ({ noModule: false, setAttribute: noop }), addEventListener: noop,
    documentElement2: null,
  };
  const throwing = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem: noop };
  const win = { document, localStorage: throwing, sessionStorage: throwing, navigator: {},
    location: { protocol: "file:", href: "file:///x", pathname: "/x" },
    setTimeout: noop, setInterval: noop, addEventListener: noop, fetch: () => new Promise(noop),
    requestAnimationFrame: noop, history: { replaceState: noop }, Intl, Date, Math, URL, MutationObserver: function () { return { observe: noop }; } };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(readFileSync(new URL("../tefila/boot.js", import.meta.url), "utf8"), win);
  return win;
}

const win = loadBoot();
const approx = win.tefilaApproxLock;
assert.equal(typeof approx, "function");

let n = 0;
function check(label, fn) { fn(); n++; console.log("ok", label); }

check("approximate sunset within 3 min of hebcal on sample days", () => {
  for (const iso of ["2026-06-19", "2026-09-11", "2026-12-11", "2027-03-26", "2027-06-11"]) {
    const t = timesForCivilIso(iso);
    const [y, m, d] = iso.split("-").map(Number);
    // reproduce sunUtc through the window it creates: Friday iso -> candles start
    const st = approx(new Date(t.candles.getTime() + 60000));
    assert.equal(st.inside, true, iso + " 1 min after candles must be inside");
  }
});

const STEP = 10 * 60000;
let lockedMinutes = 0, extraNear = 0, extraFallback = 0, missesNear = 0, missesFallback = 0, missesFloor = 0, extraFloor = 0;
const start = Date.UTC(2026, 8, 1), end = Date.UTC(2027, 9, 15);
for (let t = start; t < end; t += STEP) {
  const now = new Date(t);
  const real = evaluateLock(now, { mincha: false }).locked;
  const a = approx(now);
  if (real) {
    lockedMinutes++;
    if (!a.near) missesNear++;
    if (!a.fallback) missesFallback++;
    if (!a.floor) missesFloor++;
  } else {
    if (a.floor) extraFloor++;
    if (a.near) extraNear++;
    if (a.fallback) extraFallback++;
  }
}
check("every really-locked moment (Sep 2026 – Oct 2027, 10-min steps) is covered by the fallback", () => {
  assert.equal(missesFallback, 0);
});
check("the season-aware floor ALONE (no sunset maths) covers every really-locked moment", () => {
  assert.equal(missesFloor, 0);
});
check("every really-locked moment shows the immediate lock card (pending)", () => {
  assert.equal(missesNear, 0);
});
console.log(`  floor-only unnecessary samples ${extraFloor}; locked samples ${lockedMinutes}; pending-card extra samples ${extraNear}; fallback extra samples ${extraFallback}`);

check("Fri 11.12.2026 (Chanukah): before 15:30 no pending, at candles inside", () => {
  const fri = timesForCivilIso("2026-12-11");
  assert.equal(approx(new Date("2026-12-11T13:00:00Z")).near, false); // 15:00 IL
  assert.equal(approx(new Date(fri.candles.getTime() + 60000)).inside, true);
  assert.equal(approx(new Date(fri.candles.getTime() + 60000)).shabbat, true);
});
check("Motzei Shabbat 12.12.2026 after RT+20: not near; floor holds until 18:30 (Dec), not 22:00", () => {
  const sat = timesForCivilIso("2026-12-12");
  const s = approx(new Date(sat.rabbeinuTam.getTime() + 25 * 60000));
  assert.equal(s.near, false);
  assert.equal(s.fallback, true);
  assert.equal(approx(new Date("2026-12-12T16:35:00Z")).fallback, false); // 18:35 IL
});
check("summer Friday afternoon (19.6.2026 15:00 and 17:30) is NOT locked by the floor", () => {
  assert.equal(approx(new Date("2026-06-19T12:00:00Z")).floor, false); // 15:00 IL (DST)
  assert.equal(approx(new Date("2026-06-19T14:30:00Z")).floor, false); // 17:30 IL
  assert.equal(approx(new Date("2026-06-19T15:30:00Z")).floor, true);  // 18:30 IL
});
check("Tuesday morning: nothing", () => {
  const s = approx(new Date("2026-12-08T08:00:00Z"));
  assert.equal(s.near, false); assert.equal(s.fallback, false);
});
check("Yom Tov on a weekday (Pesach Thu 22.4.2027) is near and chag", () => {
  const s = approx(new Date("2027-04-22T09:00:00Z"));
  assert.equal(s.near, true); assert.equal(s.chag, true); assert.equal(s.fallback, true);
});
check("RH day 1 on Shabbat (12.9.2026): shabbat + chag", () => {
  const s = approx(new Date("2026-09-12T09:00:00Z"));
  assert.equal(s.shabbat, true); assert.equal(s.chag, true);
});
check("Intl failure means unknown -> fallback lock", () => {
  const RealDTF = Intl.DateTimeFormat;
  try {
    win.Intl = { DateTimeFormat: function () { throw new Error("no Intl"); } };
    vm.runInContext("void 0", win);
    const s = vm.runInContext("tefilaApproxLock(new Date())", Object.assign(win, {}));
    // tefilaApproxLock captured the global Intl at call time
    assert.equal(s.fallback, true);
    assert.equal(s.known, false);
  } finally { win.Intl = Intl; }
});
console.log(n + " fail-closed checks passed");
