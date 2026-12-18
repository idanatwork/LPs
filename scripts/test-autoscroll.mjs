import { chromium } from "playwright-core";

const base = process.env.BASE_URL || "http://127.0.0.1:8765";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok });
  console.log(`${ok ? "OK " : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--disable-gpu"],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent: iphone,
});
const page = await context.newPage();
await page.addInitScript(() => sessionStorage.setItem("tefila-splash", "1"));
await page.goto(base + "/tefila/shacharit.html", { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  localStorage.removeItem("tefila-scroll-lpm:shacharit");
  localStorage.removeItem("tefila-font");
  document.documentElement.style.scrollBehavior = "auto";
  window.scrollTo(0, Math.min(4000, document.documentElement.scrollHeight * 0.45));
});
await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function scrollY() {
  return page.evaluate(() => window.scrollY);
}
async function panelInView(id) {
  const box = await page.locator(id).boundingBox();
  return !!box && box.y >= 0 && box.y < 844 && box.y + box.height <= 900;
}
const deep = await scrollY();
check("scrolled into the prayer", deep > 1500, String(Math.round(deep)));

for (let i = 0; i < 3; i++) {
  const before = await scrollY();
  await page.locator("#font-slider-toggle").evaluate((el) => el.click());
  const opened = await scrollY();
  check("font panel " + (i + 1) + " stays put", Math.abs(opened - before) <= 2 && await panelInView("#font-panel"), "dy " + (opened - before).toFixed(1));
  await page.locator("#font-panel-close").evaluate((el) => el.click());
  const closed = await scrollY();
  check("font panel " + (i + 1) + " close stays put", Math.abs(closed - before) <= 2 && await page.locator("#font-panel").isHidden(), "dy " + (closed - before).toFixed(1));
}
for (let i = 0; i < 3; i++) {
  const before = await scrollY();
  await page.locator("#scroll-toggle").evaluate((el) => el.click());
  const opened = await scrollY();
  check("scroll panel " + (i + 1) + " stays put", Math.abs(opened - before) <= 2 && await panelInView("#scroll-panel"), "dy " + (opened - before).toFixed(1));
  await page.keyboard.press("Escape");
  const closed = await scrollY();
  check("scroll panel " + (i + 1) + " close stays put", Math.abs(closed - before) <= 2 && await page.locator("#scroll-panel").isHidden(), "dy " + (closed - before).toFixed(1));
}

await page.locator("#scroll-toggle").evaluate((el) => el.click());
check("speed unit is words per minute", (await page.locator("#scroll-value").innerText()).includes("מילים לדקה"));

async function measure(ms) {
  const y0 = await scrollY();
  await page.waitForTimeout(ms);
  const y1 = await scrollY();
  return y1 - y0;
}
async function setSpeed(n) {
  await page.locator("#scroll-speed").evaluate((el, value) => {
    var min = 20;
    var max = 500;
    var u = Math.log(value / min) / Math.log(max / min);
    el.value = String(Math.round(Math.max(0, Math.min(100, u * 100))));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, n);
}
async function openSpeed() {
  if (await page.locator("#scroll-pace").isVisible()) await page.locator("#scroll-pace").evaluate((el) => el.click());
  else if (await page.locator("#scroll-panel").isHidden()) await page.locator("#scroll-toggle").evaluate((el) => el.click());
}

async function paceSample() {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll("p.t")].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.height >= 8 && rect.bottom > 0 && rect.top < window.innerHeight;
    }).slice(0, 6);
    let words = 0;
    let lines = 0;
    let lh = 0;
    nodes.forEach((node) => {
      const text = node.innerText.replace(/\s+/g, " ").trim();
      const count = text ? text.split(" ").length : 0;
      const height = parseFloat(getComputedStyle(node).lineHeight) || 1;
      words += count;
      lines += Math.max(1, node.getBoundingClientRect().height / height);
      lh = height;
    });
    return { wpl: words / lines, lh };
  });
}
const pace = await paceSample();
await setSpeed(80);
await page.locator("#scroll-play").click();
const slow = await measure(1200);
const slowExpected = (80 / pace.wpl) * pace.lh / 60 * 1.2;
check("steady scroll at 80 words/minute", slow > 4 && Math.abs(slow - slowExpected) / slowExpected < 0.4, slow.toFixed(1) + " vs " + slowExpected.toFixed(1));
check("playing collapses to the pause button", await page.locator("#scroll-panel").isHidden() && await page.locator("#scroll-float").isVisible());

await openSpeed();
await setSpeed(160);
await page.locator("#scroll-panel-close").evaluate((el) => el.click());
const fast = await measure(1200);
const fastExpected = (160 / pace.wpl) * pace.lh / 60 * 1.2;
check("faster setting scrolls about twice as fast", fast > slow * 1.6 && Math.abs(fast - fastExpected) / fastExpected < 0.4, fast.toFixed(1) + " vs " + fastExpected.toFixed(1));

const yPause = await scrollY();
await page.evaluate(() => document.body.dispatchEvent(new Event("touchstart", { bubbles: true })));
const afterTouch = await measure(500);
check("touch pauses auto-scroll", afterTouch < 4, afterTouch.toFixed(1) + " after " + Math.round(yPause));
check("touch pause leaves the floating play button", await page.locator("#scroll-float").isVisible() && await page.locator("#scroll-panel").isHidden() && (await page.locator("#scroll-float").getAttribute("aria-label")) === "המשך");

await page.locator("#scroll-float").evaluate((el) => el.click());
const resumed = await measure(700);
check("play resumes auto-scroll", resumed > 4 && (await page.locator("#scroll-float").getAttribute("aria-label")) === "עצור", resumed.toFixed(1));

await page.locator("#scroll-float").evaluate((el) => el.click());
const paused = await measure(400);
check("floating button pauses without opening the panel", paused < 3 && await page.locator("#scroll-panel").isHidden() && (await page.locator("#scroll-float").getAttribute("aria-label")) === "המשך", paused.toFixed(1));
await page.locator("#scroll-float").evaluate((el) => el.click());
const anchor = await page.evaluate(() => {
  const mark = window.innerHeight * 0.3;
  const el = [...document.querySelectorAll("p.t")].find((node) => {
    const rect = node.getBoundingClientRect();
    return rect.height > 8 && rect.top <= mark && rect.bottom >= mark;
  });
  el.dataset.fontAnchor = "1";
  return el.getBoundingClientRect().top;
});
await page.locator("#font-slider-toggle").evaluate((el) => el.click());
await page.locator("#font-inc").evaluate((el) => el.click());
await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const drift = await page.evaluate((top) => Math.abs(document.querySelector("[data-font-anchor]").getBoundingClientRect().top - top), anchor);
check("text size mid-scroll does not jump", drift <= 8, "drift " + drift.toFixed(1));

const stored = await page.evaluate(() => localStorage.getItem("tefila-scroll-wpm:shacharit"));
await page.reload({ waitUntil: "domcontentloaded" });
await page.locator("#scroll-toggle").evaluate((el) => el.click());
const again = await page.locator("#scroll-value").innerText();
const idle = await measure(400);
check("speed is remembered and playback is not", again.startsWith(stored + " ") && idle < 3, again + " idle " + idle.toFixed(1));

// Compare font sizes on identical, continuous content, not the same pixel offset
// into the real page (which exposes different words and notes after reflow).
const fontParity = await context.newPage();
await fontParity.goto(base + "/tefila/shacharit.html", { waitUntil: "domcontentloaded" });
await fontParity.locator("#scroll-play").waitFor({ state: "attached" });
await fontParity.evaluate(() => {
  const p = document.createElement("p");
  p.className = "t";
  p.textContent = "תפילה לפניך היום בקול נעים ".repeat(1000);
  document.querySelector("main").replaceChildren(p);
  document.documentElement.style.scrollBehavior = "auto";
});
async function continuousWpm(size) {
  const density = await fontParity.evaluate((value) => {
    document.documentElement.style.setProperty("--fs", value + "px");
    window.scrollTo(0, 1500);
    return 5000 / document.querySelector("main p.t").getBoundingClientRect().height;
  }, size);
  await fontParity.locator("#scroll-play").evaluate((el) => el.click());
  const start = await fontParity.evaluate(() => window.scrollY);
  await fontParity.waitForTimeout(1400);
  const end = await fontParity.evaluate(() => window.scrollY);
  await fontParity.locator("#scroll-float").evaluate((el) => el.click());
  return (end - start) * density * 60 / 1.4;
}
const smallFont = await continuousWpm(18);
const largeFont = await continuousWpm(40);
check("same setting keeps words per minute across font sizes on continuous prayer", Math.abs(smallFont - largeFont) / Math.max(smallFont, largeFont) < 0.13, smallFont.toFixed(0) + " vs " + largeFont.toFixed(0));
await fontParity.close();
await page.evaluate(() => document.documentElement.style.setProperty("--fs", "18px"));
await openSpeed();
await setSpeed(500);
await page.locator("#scroll-play").evaluate((el) => el.click());
const fastestPx = await measure(1000);
const fastestPace = await page.evaluate((moved) => {
  const nodes = [...document.querySelectorAll("p.t")].filter((node) => node.getBoundingClientRect().height >= 8).slice(0, 6);
  let words = 0;
  let lines = 0;
  let lh = 0;
  nodes.forEach((node) => {
    const text = node.innerText.replace(/\s+/g, " ").trim();
    const count = text ? text.split(" ").length : 0;
    const height = parseFloat(getComputedStyle(node).lineHeight) || 1;
    words += count;
    lines += Math.max(1, node.getBoundingClientRect().height / height);
    lh = height;
  });
  return (moved / lh) * (words / lines) * 60;
}, fastestPx);
check("fastest setting at small text is genuinely fast", fastestPace > 350, fastestPace.toFixed(0) + " wpm, " + fastestPx.toFixed(0) + "px");

await page.evaluate(() => document.body.dispatchEvent(new Event("touchstart", { bubbles: true })));
await openSpeed();
check("continue option starts unchecked", await page.locator("#scroll-keep").isChecked() === false);
const keepLabel = (await page.locator(".scroll-keep-text").innerText()).trim();
const panelText = await page.locator("#scroll-panel").innerText();
check("continue option is Hebrew", keepLabel === "המשך גלילה גם בזמן גלילה ידנית" && !/[A-Za-z]/.test(panelText), keepLabel);
const keepSize = await page.evaluate(() => {
  const panel = document.querySelector("#scroll-panel");
  const row = panel.querySelector(".font-panel-row");
  const keep = panel.querySelector(".scroll-keep");
  return {
    keepH: keep.getBoundingClientRect().height,
    keepW: Math.round(keep.getBoundingClientRect().width),
    rowW: Math.round(row.getBoundingClientRect().width),
    panelW: Math.round(panel.getBoundingClientRect().width),
  };
});
check("continue option spans the panel and is easy to tap", keepSize.keepH >= 44 && keepSize.keepW >= keepSize.rowW - 2 && keepSize.panelW > 300, JSON.stringify(keepSize));
await page.locator("#scroll-keep").evaluate((el) => {
  el.checked = true;
  el.dispatchEvent(new Event("change", { bubbles: true }));
});
await setSpeed(80);
await page.locator("#scroll-play").evaluate((el) => el.click());
await page.waitForTimeout(300);
await page.evaluate(() => window.scrollTo(0, 1600));
await page.waitForTimeout(200);
const marked = await scrollY();
await page.evaluate((y) => window.scrollTo(0, Math.max(0, y - 800)), marked);
await page.waitForTimeout(180);
const held = await scrollY();
await page.waitForTimeout(600);
const continued = await scrollY();
check("manual scroll does not stop auto-scroll", (await page.locator("#scroll-float").getAttribute("aria-label")) === "עצור" && continued > held + 1 && continued < marked - 300, "from " + Math.round(held) + " to " + Math.round(continued) + " was " + Math.round(marked));
await page.evaluate(() => document.body.dispatchEvent(new Event("touchstart", { bubbles: true })));
const dragged = await measure(250);
await page.evaluate(() => document.body.dispatchEvent(new Event("touchend", { bubbles: true })));
check("a finger hold does not fight or stop", dragged < 6 && (await page.locator("#scroll-float").getAttribute("aria-label")) === "עצור", dragged.toFixed(1));
const lifted = await measure(1000);
check("auto-scroll resumes after the finger lifts", lifted > 2, lifted.toFixed(1));
await openSpeed();
await page.locator("#scroll-keep").evaluate((el) => {
  el.checked = false;
  el.dispatchEvent(new Event("change", { bubbles: true }));
});
const storedKeep = await page.evaluate(() => localStorage.getItem("tefila-scroll-continue"));
await page.locator("#scroll-panel-close").evaluate((el) => el.click());
await page.evaluate(() => document.body.dispatchEvent(new Event("touchstart", { bubbles: true })));
const turnedOff = await measure(350);
check("unchecked touch still pauses", turnedOff < 4 && (await page.locator("#scroll-float").getAttribute("aria-label")) === "המשך" && storedKeep === "0", turnedOff.toFixed(1));
await page.reload({ waitUntil: "domcontentloaded" });
await page.evaluate(() => localStorage.setItem("tefila-scroll-continue", "1"));
await page.reload({ waitUntil: "domcontentloaded" });
await page.locator("#scroll-toggle").evaluate((el) => el.click());
check("continue choice is remembered", await page.locator("#scroll-keep").isChecked());

await browser.close();
const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exit(1);
