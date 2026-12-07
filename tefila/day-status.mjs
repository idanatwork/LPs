import { HDate, HebrewCalendar, Location, Zmanim, flags, months } from "@hebcal/core";

export function oranit() {
  return new Location(32.13, 34.99, true, "Asia/Jerusalem", "Oranit", "IL");
}

const PUBLIC_FASTS = new Set([
  "Tzom Gedaliah",
  "Asara B'Tevet",
  "Ta'anit Esther",
  "Tzom Tammuz",
  "Tish'a B'Av",
]);

/** hebcal names a Tisha B'Av that falls on Shabbat and is pushed to Sunday "Tish'a B'Av (observed)". */
const TISHA_RE = /^Tish'a B'Av( \(observed\))?$/;
function baseDesc(d) {
  return String(d).replace(/ \(observed\)$/, "");
}

const DEBATE_NOTE =
  "לדעת הרב אליעזר מלמד אין אומרים תחנון ביום העצמאות וביום ירושלים ובמנחה שלפניהם. הרב עובדיה יוסף הורה שאין לומר תחנון בשני הימים, ויש מקומות שאומרים; ינהג כמנהג מקומו.";

export function eventsOn(hd) {
  return HebrewCalendar.calendar({
    start: hd,
    end: hd,
    il: true,
    sedrot: false,
    omer: false,
  });
}

const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const OCCASIONS = ["ראש חודש", "חנוכה", "פורים", "שושן פורים", "פורים קטן", "שושן פורים קטן", "יום העצמאות", "יום ירושלים", "תענית ציבור", "עשרת ימי תשובה", "חול המועד"];

export function formatHebrewDate(hd) {
  const parts = hd.renderGematriya(true).split(" ");
  if (parts.length < 3) return hd.renderGematriya(true);
  const day = parts[0];
  const year = parts[parts.length - 1];
  const month = parts.slice(1, -1).join(" ").replace("חשון", "חשוון");
  return `${day} ב${month} ${year}`;
}

function isChanukah(events) {
  return events.some((e) => e.getDesc().startsWith("Chanukah") && !(e.getFlags() & flags.EREV));
}

function isErevYomTov(events) {
  return events.some((e) => (e.getFlags() & flags.EREV) && /^Erev (Rosh Hashana|Yom Kippur|Pesach|Shavuot|Sukkot)/.test(e.getDesc()));
}

function isMashiv(hd, service) {
  const m = hd.getMonth();
  const d = hd.getDate();
  const winter = m >= months.CHESHVAN;
  if (service === "mincha") {
    if (m === months.TISHREI && d >= 22) return true;
    if (winter) return true;
    if (m === months.NISAN && d <= 14) return true;
    return false;
  }
  if (m === months.TISHREI && d >= 23) return true;
  if (winter) return true;
  if (m === months.NISAN && d <= 15) return true;
  return false;
}

function isBarech(hd, _service) {
  const m = hd.getMonth();
  const d = hd.getDate();
  if (m >= months.KISLEV) return true;
  // SA OC 117:1 — in Israel from the night of 7 Cheshvan, and so in every prayer of that day.
  if (m === months.CHESHVAN && d >= 7) return true;
  if (m === months.NISAN && d <= 14) return true;
  return false;
}

function isBarechenu(hd, _service) {
  const m = hd.getMonth();
  const d = hd.getDate();
  if (m === months.NISAN && d >= 16) return true;
  if (m >= months.IYYAR && m <= months.TISHREI) return true;
  if (m === months.CHESHVAN && d <= 6) return true;
  return false;
}

function tachanunDecision(hd, events, service, weekday) {
  const m = hd.getMonth();
  const d = hd.getDate();
  const desc = events.map((e) => e.getDesc());
  const has = (re) => desc.some((x) => re.test(x));
  const mask = events.reduce((acc, e) => acc | e.getFlags(), 0);
  if (service === "arvit") return { say: false, debate: false };
  if (weekday === 6) return { say: false, debate: false };
  if (mask & flags.ROSH_CHODESH) return { say: false, debate: false };
  if (m === months.NISAN) return { say: false, debate: false };
  if (has(/^Pesach Sheni/)) return { say: false, debate: false };
  if (has(/^Lag BaOmer/)) return { say: false, debate: false };
  if (m === months.SIVAN && d <= 12) return { say: false, debate: false };
  if (has(TISHA_RE)) return { say: false, debate: false };
  if (has(/^Tu B'Av$/)) return { say: false, debate: false };
  if (m === months.TISHREI && d >= 9) return { say: false, debate: false };
  if (mask & flags.CHAG) return { say: false, debate: false };
  if (isChanukah(events)) return { say: false, debate: false };
  if (has(/^Tu BiShvat$/)) return { say: false, debate: false };
  if (has(/^(Purim|Shushan Purim|Purim Katan|Shushan Purim Katan)$/)) return { say: false, debate: false };
  if (has(/^Yom HaAtzma/) || has(/^Yom Yerushalayim/)) return { say: false, debate: true };
  // Yalkut Yosef and Chazon Ovadia: no vidui or nefilat apayim on Erev Rosh Hashana, including Shacharit.
  if (has(/^Erev Rosh Hashana/)) return { say: false, debate: false };
  if (service === "mincha" && weekday === 5) return { say: false, debate: false };
  if (service === "mincha" && isErevYomTov(events)) return { say: false, debate: false };
  if (service === "mincha") {
    const next = hd.next();
    const nextEvents = eventsOn(next);
    const nextDesc = nextEvents.map((e) => e.getDesc());
    // SA OC 552:12 — no tachanun at Mincha of Erev Tisha B'Av (it is called a mo'ed).
    if (nextDesc.some((x) => TISHA_RE.test(x))) return { say: false, debate: false };
    // Kitzur Shulchan Aruch Yalkut Yosef 131:38 — no vidui at the Mincha before any day without vidui
    // (Erev Rosh Chodesh, Erev Chanukah, Erev Lag BaOmer and the like), except Erev Rosh Hashana and Erev Yom Kippur.
    // Erev Pesach Sheni is referred there to a separate note, and Yom HaAtzmaut / Yom Yerushalayim are a dispute; both stay as they were.
    const skipNext = nextDesc.some((x) => /^Erev (Rosh Hashana|Yom Kippur)/.test(x) || /^Pesach Sheni/.test(x));
    if (!skipNext) {
      const nextDecision = tachanunDecision(next, nextEvents, "shacharit", civilWeekday(next));
      if (!nextDecision.say && !nextDecision.debate) return { say: false, debate: false };
    }
  }
  return { say: true, debate: false };
}

/** Weekday of the civil date. hebcal's greg() is local midnight, so getUTCDay() is the previous day in Israel. */
export function civilWeekday(hd) {
  return hd.greg().getDay();
}

export function statusForHDate(hd, service) {
  const events = eventsOn(hd);
  const weekday = civilWeekday(hd);
  const desc = events.map((e) => e.getDesc());
  const mask = events.reduce((acc, e) => acc | e.getFlags(), 0);
  const chanukah = isChanukah(events);
  const purim = desc.includes("Purim");
  const shushan = desc.includes("Shushan Purim");
  const rc = (mask & flags.ROSH_CHODESH) !== 0;
  const chm = (mask & flags.CHOL_HAMOED) !== 0;
  const pesachChm = chm && hd.getMonth() === months.NISAN;
  const sukkotChm = chm && hd.getMonth() === months.TISHREI;
  const fast = desc.some((d) => PUBLIC_FASTS.has(baseDesc(d)));
  const tisha = desc.some((d) => TISHA_RE.test(d));
  const aseret = hd.getMonth() === months.TISHREI && hd.getDate() >= 1 && hd.getDate() <= 10;
  const mashiv = isMashiv(hd, service);
  const barech = isBarech(hd, service);
  const barechenu = isBarechenu(hd, service);
  const tachanun = tachanunDecision(hd, events, service, weekday);
  const debate = tachanun.debate;

  let note = "";
  if (debate) note = DEBATE_NOTE;
  else if (shushan) note = "בירושלים אומרים היום ועל הנסים. מחוץ לערים המוקפות אמרו אתמול.";

  const chips = [];
  if (weekday === 6) chips.push("שבת");
  if (rc) chips.push("ראש חודש");
  if (chanukah) chips.push("חנוכה");
  if (purim) chips.push("פורים");
  if (shushan) chips.push("שושן פורים");
  if (desc.includes("Purim Katan")) chips.push("פורים קטן");
  if (desc.includes("Shushan Purim Katan")) chips.push("שושן פורים קטן");
  if (desc.some((d) => d.startsWith("Yom HaAtzma"))) chips.push("יום העצמאות");
  if (desc.some((d) => d.startsWith("Yom Yerushalayim"))) chips.push("יום ירושלים");
  if (fast) chips.push("תענית ציבור");
  if (aseret) chips.push("עשרת ימי תשובה");
  if (chm) chips.push("חול המועד");
  if (service !== "arvit") chips.push(tachanun.say ? "אומרים תחנון" : "לא אומרים תחנון");
  chips.push(mashiv ? "משיב הרוח" : "מוריד הטל");
  if (barech) chips.push("ברך עלינו");
  else if (barechenu) chips.push("ברכנו");

  // SA OC 565:3 (Mechaber) and Kitzur Yalkut Yosef (laws of fasts): one who fasts says Anenu at Shacharit and Mincha;
  // on Tisha B'Av also at Arvit. Arvit before the other fasts is still a night of eating.
  const openAnenu = tisha || (fast && service !== "arvit");
  const monThu = weekday === 1 || weekday === 4;
  const hallel = service === "shacharit" && (rc || chanukah || (hd.getMonth() === months.NISAN && hd.getDate() >= 15 && hd.getDate() <= 21) || (hd.getMonth() === months.SIVAN && hd.getDate() === 6) || (hd.getMonth() === months.TISHREI && hd.getDate() >= 15 && hd.getDate() <= 22));
  const flagsOut = {
    aseret,
    tal: !mashiv,
    geshem: mashiv,
    barechenu,
    barech,
    "yaaleh-rc": rc,
    "yaaleh-pesach": pesachChm,
    "yaaleh-sukkot": sukkotChm,
    yaaleh: rc || pesachChm || sukkotChm,
    chanukah,
    purim,
    anenu: openAnenu,
    // SA OC 557:1 (Mechaber) and Rav Ovadia Yosef: Nachem in every prayer of Tisha B'Av.
    nachem: tisha,
    "twice-elohim": service === "shacharit" && (aseret || (hd.getMonth() === months.TISHREI && hd.getDate() === 21)),
    hallel,
    "hallel-full": service === "shacharit" && (chanukah || (hd.getMonth() === months.NISAN && hd.getDate() === 15) || (hd.getMonth() === months.SIVAN && hd.getDate() === 6) || (hd.getMonth() === months.TISHREI && hd.getDate() >= 15 && hd.getDate() <= 22)),
    "musaf-rc": service === "shacharit" && rc && weekday !== 6,
    "musaf-shabbat-note": service === "shacharit" && rc && weekday === 6,
    "barchi-nafshi": service === "shacharit" && rc,
    tachanun: service !== "arvit" && tachanun.say,
    "tachanun-mw": service === "shacharit" && tachanun.say && (weekday === 1 || weekday === 4),
    shabbat: weekday === 6,
    "rosh-hashana": hd.getMonth() === months.TISHREI && (hd.getDate() === 1 || hd.getDate() === 2),
    pesach: hd.getMonth() === months.NISAN && hd.getDate() >= 15 && hd.getDate() <= 21,
    shavuot: hd.getMonth() === months.SIVAN && hd.getDate() === 6,
    sukkot: hd.getMonth() === months.TISHREI && hd.getDate() >= 15 && hd.getDate() <= 21,
    "shemini-atzeret": hd.getMonth() === months.TISHREI && hd.getDate() === 22,
    yomtov: (mask & flags.CHAG) !== 0 || chm,
    fast,
    // Birkat kohanim at Mincha only on a fast day (SA OC 129:1).
    "bk-mincha": service === "mincha" && fast,
    // Weekday Shacharit in a minyan: half kaddish after the Amida / vidui, except Monday and Thursday,
    // when the Torah reading follows directly and ends with its own half kaddish (Siddur Edot HaMizrach).
    "half-kaddish": service === "shacharit" && weekday !== 6 && !hallel && !monThu,
    // Kaddish titkabal closes the prayer after Uva LeTzion on a day without Hallel.
    "titkabal-uva": service === "shacharit" && weekday !== 6 && !hallel,
    torah:
      (service === "shacharit" && weekday !== 6 && (monThu || rc || fast || chanukah || purim || chm))
      || (service === "mincha" && fast && weekday !== 6),
  };
  if (service === "shacharit" && weekday <= 5) flagsOut["weekday-" + weekday] = true;
  if (service === "arvit") {
    /* v81: the night after Shabbat or Yom Tov. For Arvit, hd is already the coming day. */
    const prev = hd.prev();
    const prevMask = eventsOn(prev).reduce((acc, e) => acc | e.getFlags(), 0);
    const prevShabbat = civilWeekday(prev) === 6;
    const prevChag = (prevMask & flags.CHAG) !== 0;
    const todayHoly = weekday === 6 || (mask & flags.CHAG) !== 0;
    // Ata chonantanu after Shabbat or Yom Tov into a weekday (SA OC 294:1; Yalkut Yosef 294).
    flagsOut.chonantanu = !todayHoly && (prevShabbat || prevChag);
    // Motzei Shabbat additions after the Amidah, also when Yom Tov fell midweek (Yalkut Yosef 294:7).
    flagsOut.motzash = !todayHoly && prevShabbat;
  }

  return {
    hebrewDate: formatHebrewDate(hd),
    chips,
    note,
    flags: flagsOut,
    hd,
  };
}

export function resolveHDate(now, service) {
  const loc = Location.lookup("Jerusalem");
  const zman = new Zmanim(loc, now, false);
  const hd = new HDate(now);
  if (service === "mincha") return hd;
  if (service === "arvit") {
    if (now < zman.sunrise()) return hd;
    return hd.next();
  }
  if (now >= zman.sunset()) return hd.next();
  return hd;
}

export function statusFor(now, service) {
  return statusForHDate(resolveHDate(now, service), service);
}

export function activeService(now) {
  const z = new Zmanim(oranit(), now, false);
  const alot = z.alotHaShachar();
  const mid = z.chatzot();
  const sunset = z.sunset();
  if (!alot || !mid || !sunset || now < alot || now >= sunset) return "arvit";
  if (now < mid) return "shacharit";
  return "mincha";
}

/** Evening indication when this page's Hebrew day is the night, not the daytime date. */
export function isNightService(now, service) {
  if (service === "mincha") return false;
  if (service === "arvit") return true;
  const sunset = new Zmanim(oranit(), now, false).sunset();
  return !!(sunset && now >= sunset);
}

export function formatHeaderDate(status, night, now) {
  const civil = now instanceof Date ? now : new Date();
  const greg = `${civil.getDate()}.${civil.getMonth() + 1}.${civil.getFullYear()}`;
  const weekday = "יום " + WEEKDAYS[civil.getDay()];
  const heb = (night ? "ליל " : "") + status.hebrewDate;
  const occasions = OCCASIONS.filter((name) => status.chips.includes(name));
  const line1 = [heb, ...occasions].join(" · ");
  const line2 = weekday + " · " + greg;
  return line1 + "\n" + line2;
}

export function mountHeaderDate(text) {
  if (typeof document === "undefined") return;
  let el = document.getElementById("header-date");
  if (!el) {
    const header = document.querySelector("header.bar");
    if (!header) return;
    el = document.createElement("p");
    el.id = "header-date";
    el.className = "header-date";
    header.appendChild(el);
  }
  const parts = String(text || "").split("\n");
  el.replaceChildren();
  parts.forEach(function (part, index) {
    if (index) el.appendChild(document.createElement("br"));
    el.appendChild(document.createTextNode(part));
  });
  if (text) el.removeAttribute("hidden");
}

export function hebrewNow(now) {
  const z = new Zmanim(oranit(), now, false);
  const hd = new HDate(now);
  const sunset = z.sunset();
  if (sunset && now >= sunset) return hd.next();
  return hd;
}
