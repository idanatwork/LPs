import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.BASE_URL || "http://127.0.0.1:8765";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  await context.addInitScript(() => {
    sessionStorage.setItem("tefila-splash", "1");
    localStorage.setItem("tefila-scroll-wpm:mincha", "200");
  });
  const page = await context.newPage();
  const url = base + "/tefila/mincha.html";
  await page.goto(url);
  await page.locator("#scroll-play").waitFor({ state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  const anchors = await page.evaluate(() => {
    const start = document.querySelector("#s4");
    const dense = [...document.querySelectorAll("p.t")].find((p) => p.textContent.startsWith("אַתָּה חוֹנֵן"));
    return { notes: start.offsetTop, dense: dense.offsetTop };
  });
  async function velocity(p, y) {
    await p.evaluate((top) => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, top); }, y);
    await p.locator("#scroll-play").evaluate((el) => el.click());
    const start = await p.evaluate(() => ({ y: scrollY, t: performance.now() }));
    await p.waitForTimeout(1250);
    const end = await p.evaluate(() => ({ y: scrollY, t: performance.now() }));
    await p.locator("#scroll-float").evaluate((el) => el.click());
    return (end.y - start.y) * 1000 / (end.t - start.t);
  }
  const sparse = await velocity(page, anchors.notes);
  const dense = await velocity(page, anchors.dense);
  console.log(`Real Amidah at 200 WPM: opening instructions ${sparse.toFixed(1)} px/s; prayer-heavy section ${dense.toFixed(1)} px/s`);
  assert.ok(sparse > dense * 1.15);
  if (process.env.BASELINE_JS) {
    const old = await context.newPage();
    await old.route("**/controls.js*", (r) => r.fulfill({ contentType: "application/javascript", body: readFileSync(process.env.BASELINE_JS) }));
    await old.goto(url);
    await old.locator("#scroll-play").waitFor({ state: "attached" });
    await old.evaluate(() => document.fonts.ready);
    const oldSparse = await velocity(old, anchors.notes);
    const oldDense = await velocity(old, anchors.dense);
    console.log(`Baseline on same text and setting: ${oldSparse.toFixed(1)} vs ${oldDense.toFixed(1)} px/s`);
    assert.ok(sparse > oldSparse * 1.2);
    assert.ok(Math.abs(dense - oldDense) < oldDense * 0.12);
  }
  if (process.env.PREVIEW_PATH) {
    await page.evaluate((y) => scrollTo(0, y - 8), anchors.notes);
    await page.locator("#scroll-pace").evaluate((el) => el.click());
    await page.locator("#scroll-adaptive-note").waitFor({ state: "visible" });
    await page.screenshot({ path: process.env.PREVIEW_PATH });
  }
} finally { await browser.close(); }
