import assert from "node:assert/strict";
import { HDate, months } from "@hebcal/core";
import { chanukahCard, halachaForHDate } from "../tefila/halacha-yomit.mjs";
for (let year = 5786; year <= 5806; year++) {
  const start = new HDate(24, months.KISLEV, year).abs();
  for (let offset = -1; offset <= 9; offset++) {
    const hd = new HDate(start + offset);
    const card = chanukahCard(hd);
    assert.equal(Boolean(card), offset >= 0 && offset <= 8);
    if (!card) continue;
    assert.equal(halachaForHDate(hd).id, "chanukah");
    assert.ok(card.body.startsWith("לפי הרב עובדיה יוסף:") || card.body.startsWith("לפי השולחן ערוך:"));
    assert.ok(card.source.includes("ילקוט יוסף"));
    if (hd.getDay() === 5) assert.equal(card.title, "חנוכה בערב שבת");
    if (hd.getDay() === 6 && offset < 8) assert.equal(card.title, "חנוכה במוצאי שבת");
    if (offset === 8) assert.ok(!card.title.includes("מוצאי שבת"), "No ninth-night lighting advice");
  }
}
const friday = new HDate(24, months.KISLEV, 5787);
assert.equal(friday.getDay(), 5);
assert.equal(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(friday.greg()), "2026-12-04");
console.log("Chanukah cards: 21 Hebrew years, short/long Kislev, Friday/Saturday overrides and holiday boundaries passed.");
