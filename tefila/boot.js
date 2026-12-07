/* v82: motion helpers (all CSS lives in tefila.css under prefers-reduced-motion: no-preference). */
(function () {
  try {
    var root = document.documentElement;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    /* Cross-document view transitions: tell the CSS which way we are going. */
    if (!("onpagereveal" in window)) root.classList.add("vt-fallback");
    else window.addEventListener("pagereveal", function (e) {
      var vt = e.viewTransition;
      if (!vt) return;
      root.classList.add("vt-active");
      var dir = /\/tefila\/(index\.html)?$/.test(location.pathname) ? "back" : "forward";
      try {
        var act = window.navigation && window.navigation.activation;
        if (act && act.navigationType === "traverse" && act.from && act.entry && act.entry.index < act.from.index) dir = "back";
        else if (act && act.navigationType === "traverse" && act.from && act.entry && act.entry.index > act.from.index) dir = "forward";
      } catch (x) {}
      root.setAttribute("data-vt", dir);
      var clear = function () { root.removeAttribute("data-vt"); };
      if (vt.finished && vt.finished.then) vt.finished.then(clear, clear); else setTimeout(clear, 600);
    });
    /* :active needs a touch listener on iOS Safari. */
    document.addEventListener("touchstart", function () {}, { passive: true });
    /* Smooth expand only for a <details> the reader taps (never for programmatic opens). */
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      var sum = t && t.closest ? t.closest("summary") : null;
      var d = sum && sum.parentNode;
      if (!d || d.tagName !== "DETAILS") return;
      d.setAttribute("data-anim", "1");
      void d.offsetHeight; /* flush styles so the closed/open height is the transition's starting point */
      clearTimeout(d._mAnim);
      d._mAnim = setTimeout(function () { d.removeAttribute("data-anim"); }, 600);
    }, true);
  } catch (e) {}
})();
(function () {
  var theme = "";
  try { theme = localStorage.getItem("tefila-theme") || ""; } catch (e) {}
  if (theme === "light" || theme === "dark") document.documentElement.setAttribute("data-theme", theme);
  else document.documentElement.removeAttribute("data-theme");
  var meta = document.getElementById("theme-color");
  if (meta) {
    var chrome = "#DACCB2";
    if (theme === "light") chrome = "#fdfbf6";
    else if (theme === "dark") chrome = "#111111";
    meta.setAttribute("content", chrome);
  }
  try {
    var s = localStorage.getItem("tefila-font");
    if (s) document.documentElement.style.setProperty("--fs", Math.max(16, Math.min(64, parseInt(s, 10))) + "px");
  } catch (e) {}
  var mode = "yachid";
  try { if (localStorage.getItem("tefila-minyan") === "minyan") mode = "minyan"; } catch (e) {}
  document.documentElement.setAttribute("data-minyan", mode);
  var accentIds = { gold: 1, blue: 1, olive: 1, bordeaux: 1, purple: 1, turquoise: 1 };
  var accent = "";
  try { accent = localStorage.getItem("tefila-accent") || ""; } catch (e) {}
  if (accentIds[accent]) document.documentElement.setAttribute("data-accent", accent);
  else document.documentElement.removeAttribute("data-accent");

  /* v81: Shabbat / Yom Tov lock, fail-closed.
   * The real lock is shabbat-lock.mjs (hebcal + site zmanim). This block runs first,
   * with no dependencies: an approximate Oranit sunset (NOAA) and the Hebrew date from
   * Intl. Near a lock window it paints a lock card at once (no blank screen). If the
   * module does not report in time (blocked, offline, old browser), it never reveals the
   * siddur in a possible holy window: it shows a static lock card instead. */
  var LOCK_LAT = 32.1317, LOCK_LON = 34.9933, LOCK_MARGIN = 20 * 60000;
  var LOCK_MEMORIAL = "לעילוי נשמת עדי עדיאל טויטו הי״ד";
  var CHAG_DAYS = { tishri: [1, 2, 10, 15, 22], nisan: [15, 21], sivan: [6] };

  function ilNow(now) {
    var parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jerusalem", weekday: "short", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(now);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, wd: o.weekday, h: parseInt(o.hour, 10), mi: parseInt(o.minute, 10) };
  }

  function sunUtc(y, m, d, rising) {
    var rad = Math.PI / 180;
    var n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);
    var lngHour = LOCK_LON / 15;
    var t = n + ((rising ? 6 : 18) - lngHour) / 24;
    var M = 0.9856 * t - 3.289;
    var L = M + 1.916 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad) + 282.634;
    L = ((L % 360) + 360) % 360;
    var RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = ((RA % 360) + 360) % 360;
    RA = (RA + Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90) / 15;
    var sinDec = 0.39782 * Math.sin(L * rad);
    var cosDec = Math.cos(Math.asin(sinDec));
    var cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(LOCK_LAT * rad)) / (cosDec * Math.cos(LOCK_LAT * rad));
    var H = Math.acos(cosH) / rad;
    if (rising) H = 360 - H;
    var T = H / 15 + RA - 0.06571 * t - 6.622;
    var UT = (((T - lngHour) % 24) + 24) % 24;
    return Date.UTC(y, m - 1, d) + UT * 3600000;
  }

  function civilShift(il, k) {
    var dt = new Date(Date.UTC(il.y, il.m - 1, il.d + k, 10));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), noon: dt };
  }

  function holyKind(day) {
    var shabbat = day.noon.getUTCDay() === 6;
    var chag = false;
    var parts = new Intl.DateTimeFormat("en-u-ca-hebrew", { timeZone: "Asia/Jerusalem", month: "long", day: "numeric" }).formatToParts(day.noon);
    var hm = "", hd = 0;
    parts.forEach(function (p) {
      if (p.type === "month") hm = String(p.value).toLowerCase();
      if (p.type === "day") hd = parseInt(p.value, 10);
    });
    for (var key in CHAG_DAYS) {
      if (hm.indexOf(key.slice(0, 4)) === 0 && CHAG_DAYS[key].indexOf(hd) !== -1) chag = true;
    }
    return { shabbat: shabbat, chag: chag, holy: shabbat || chag };
  }

  /** Approximate lock state. Exposed for tests as window.tefilaApproxLock. */
  /* minutes after midnight, Israel time, index 0 = January */
  var FLOOR_FRI = [930, 960, 990, 1065, 1095, 1110, 1110, 1080, 1035, 945, 930, 915];
  var FLOOR_SAT = [1140, 1170, 1245, 1275, 1305, 1305, 1305, 1290, 1260, 1215, 1110, 1110];

  function approxLock(now) {
    var t = now.getTime();
    var out = { known: true, inside: false, near: false, fallback: false, shabbat: false, chag: false };
    var il;
    try { il = ilNow(now); } catch (e) { out.known = false; out.fallback = true; return out; }
    try {
      for (var k = -1; k <= 1; k++) {
        var day = civilShift(il, k);
        var kind = holyKind(day);
        if (!kind.holy) continue;
        var eve = civilShift(il, k - 1);
        var start = sunUtc(eve.y, eve.m, eve.d, false) - 20 * 60000;
        var rise = sunUtc(day.y, day.m, day.d, true);
        var set = sunUtc(day.y, day.m, day.d, false);
        var end = set + 72 * ((set - rise) / 720);
        if (t >= start - LOCK_MARGIN && t < end + LOCK_MARGIN) {
          out.near = true;
          if (kind.shabbat) out.shabbat = true;
          if (kind.chag) out.chag = true;
        }
        if (t >= start && t < end) out.inside = true;
      }
    } catch (e2) { out.known = false; }
    /* Season-aware floor, used only when the real module failed. Per Israel calendar month (DST included),
     * generated by scripts/gen-lock-floor.mjs over 2024-2033: Friday / erev chag from 45 min before the
     * month's earliest candle-lighting, Shabbat / chag until 30 min after the month's latest Rabbeinu Tam. */
    var minOfDay = il.h * 60 + (il.mi || 0);
    var friFrom = FLOOR_FRI[il.m - 1], satUntil = FLOOR_SAT[il.m - 1];
    var floor = (il.wd === "Fri" && minOfDay >= friFrom) || (il.wd === "Sat" && minOfDay < satUntil);
    try {
      if (holyKind(civilShift(il, 0)).chag && minOfDay < satUntil) { floor = true; out.chag = true; }
      if (holyKind(civilShift(il, 1)).chag && minOfDay >= friFrom) { floor = true; out.chag = true; }
    } catch (e3) { out.known = false; }
    out.floor = floor;
    if (il.wd === "Sat" || (il.wd === "Fri" && minOfDay >= friFrom)) out.shabbat = out.shabbat || floor;
    out.fallback = !out.known || out.near || floor;
    return out;
  }
  window.tefilaApproxLock = approxLock;

  function lockMessage(state) {
    if (!state.inside) return "בודקים את זמני השבת והחג…\n\n" + LOCK_MEMORIAL;
    var g = state.shabbat && state.chag ? "שבת שלום וחג שמח" : (state.chag ? "חג שמח" : "שבת שלום");
    return g + "\nהסידור אינו זמין בשבת ובחג\n\n" + LOCK_MEMORIAL;
  }

  function showFallbackLock(state) {
    var root = document.documentElement;
    if (window.tefilaLockReady || !document.body) return;
    var el = document.getElementById("siddur-shabbat-lock");
    if (!el) {
      el = document.createElement("div");
      el.id = "siddur-shabbat-lock";
      el.className = "siddur-lock";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "siddur-lock-title");
      el.setAttribute("data-fallback", "1");
      var greeting = !state.known ? "הסידור אינו זמין כרגע" :
        (state.shabbat && state.chag ? "שבת שלום וחג שמח" : (state.chag && !state.shabbat ? "חג שמח" : "שבת שלום"));
      var until = !state.known ? "לא ניתן לבדוק כעת את זמני השבת והחג. נסו שוב מאוחר יותר." :
        (state.chag && !state.shabbat ? "יחזור לפעילות במוצאי החג" : "יחזור לפעילות במוצאי שבת" + (state.chag ? " והחג" : ""));
      el.innerHTML =
        '<div class="siddur-lock-frame" aria-hidden="true"></div>' +
        '<p class="siddur-lock-bsd">בס״ד</p>' +
        '<div class="siddur-lock-card">' +
          '<p class="siddur-lock-greeting" id="siddur-lock-title"></p>' +
          '<p class="siddur-lock-body">הסידור אינו זמין בשבת ובחג</p>' +
          '<p class="siddur-lock-until"></p>' +
          '<p class="siddur-lock-memorial"></p>' +
        '</div>';
      el.querySelector(".siddur-lock-greeting").textContent = greeting;
      el.querySelector(".siddur-lock-until").textContent = until;
      el.querySelector(".siddur-lock-memorial").textContent = LOCK_MEMORIAL;
      document.body.appendChild(el);
    }
    try { var splash = document.getElementById("memorial-splash"); if (splash) splash.remove(); } catch (e) {}
    root.classList.add("siddur-locked");
    root.classList.remove("siddur-lock-pending");
  }

  function clearFallbackLock() {
    var el = document.getElementById("siddur-shabbat-lock");
    if (el && el.getAttribute("data-fallback")) {
      el.parentNode.removeChild(el);
      document.documentElement.classList.remove("siddur-locked");
    }
    document.documentElement.classList.remove("siddur-lock-pending");
  }

  var lockFallbackArmed = false;
  function lockFallback() {
    if (window.tefilaLockReady) return;
    var hasLockScript = !!document.querySelector('script[src*="shabbat-lock"]');
    var root = document.documentElement;
    if (!hasLockScript) { root.classList.remove("siddur-lock-pending"); return; }
    var state = approxLock(new Date());
    if (state.fallback) showFallbackLock(state);
    else clearFallbackLock();
    if (!lockFallbackArmed) {
      lockFallbackArmed = true;
      setInterval(function () { if (!window.tefilaLockReady) lockFallback(); }, 60000);
    }
  }
  window.tefilaLockFallback = lockFallback;

  function whenBody(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  try {
    var lockState = approxLock(new Date());
    var supportsModules = "noModule" in document.createElement("script");
    if (lockState.near || !lockState.known) {
      document.documentElement.classList.add("siddur-lock-pending");
      document.documentElement.setAttribute("data-lock-msg", lockMessage(lockState));
    }
    if (!supportsModules) {
      whenBody(lockFallback);
    } else {
      /* A failed fetch of the lock module (or of hebcal / zmanim-calc it imports)
       * fires "error" on its script element; otherwise wait for it to report in. */
      document.addEventListener("error", function (ev) {
        var t = ev && ev.target;
        if (t && t.tagName === "SCRIPT" && /shabbat-lock/.test(t.src || "")) whenBody(lockFallback);
      }, true);
      setTimeout(function () { whenBody(lockFallback); }, lockState.near ? 3000 : 6000);
    }
  } catch (e) {
    document.documentElement.classList.add("siddur-lock-pending");
    setTimeout(function () { whenBody(lockFallback); }, 3000);
  }

  var buildMeta = document.querySelector('meta[name="tefila-build"]');
  var BUILD = buildMeta ? String(buildMeta.getAttribute("content") || "") : "";

  function versionPath() {
    var script = document.querySelector('script[src*="boot.js"]');
    var src = script ? script.getAttribute("src") : "boot.js";
    return src.replace(/boot\.js.*$/, "version.json");
  }

  function busy() {
    try { return !!(window.tefilaBusy && window.tefilaBusy()); } catch (e) { return false; }
  }

  function restoreScroll() {
    var raw = "";
    try { raw = sessionStorage.getItem("tefila-scroll") || ""; } catch (e) {}
    if (!raw) return;
    try { sessionStorage.removeItem("tefila-scroll"); } catch (e) {}
    var y = parseInt(raw, 10);
    if (!y) return;
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, y);
    requestAnimationFrame(function () { window.scrollTo(0, y); });
  }

  function reloadFor(remote) {
    if (window.tefilaSplashActive) {
      var prev = window.tefilaAfterSplash;
      window.tefilaAfterSplash = function () {
        if (typeof prev === "function") prev();
        reloadFor(remote);
      };
      return;
    }
    try {
      sessionStorage.setItem("tefila-reloaded", remote);
      sessionStorage.setItem("tefila-scroll", String(window.scrollY || 0));
    } catch (e) {}
    var url = new URL(location.href);
    url.searchParams.set("_", String(Date.now()));
    location.replace(url.toString());
  }

  var pendingVersion = "";
  var pendingNotes = "";

  function isSiddurLocked() {
    var root = document.documentElement;
    return root.classList.contains("siddur-locked") || root.classList.contains("siddur-lock-pending");
  }

  function updateDismissed(version) {
    try { return localStorage.getItem("tefila-update-dismissed") === String(version); } catch (e) { return false; }
  }

  function hideUpdateBanner() {
    var el = document.getElementById("update-banner");
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function applyUpdate() {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) return;
        var worker = reg.waiting || reg.installing || reg.active;
        if (worker) worker.postMessage({ type: "tefila-ready" });
      }).catch(function () {});
    }
    reloadFor(pendingVersion || "update");
  }

  function showUpdateBanner(version, notes) {
    if (!version || version === BUILD || updateDismissed(version) || isSiddurLocked()) return;
    var existing = document.getElementById("update-banner");
    if (existing) {
      var noteEl = existing.querySelector(".update-note");
      if (noteEl && notes) noteEl.textContent = notes;
      return;
    }
    pendingVersion = version;
    pendingNotes = notes || "";
    var banner = document.createElement("div");
    banner.id = "update-banner";
    banner.setAttribute("role", "status");
    var note = document.createElement("p");
    note.className = "update-note";
    note.textContent = notes || ("גרסה " + version + " זמינה");
    var how = document.createElement("p");
    how.className = "update-how";
    how.textContent = "כדי לקבל את העדכון לחצו ‘עדכן עכשיו’ (או סגרו ופתחו את הסידור).";
    var actions = document.createElement("div");
    actions.className = "update-actions";
    var nowBtn = document.createElement("button");
    nowBtn.type = "button";
    nowBtn.className = "update-now";
    nowBtn.textContent = "עדכן עכשיו";
    nowBtn.addEventListener("click", function () { applyUpdate(); });
    var dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "update-dismiss";
    dismissBtn.textContent = "סגירה";
    dismissBtn.addEventListener("click", function () {
      try { localStorage.setItem("tefila-update-dismissed", String(version)); } catch (e) {}
      hideUpdateBanner();
    });
    actions.appendChild(nowBtn);
    actions.appendChild(dismissBtn);
    banner.appendChild(note);
    banner.appendChild(how);
    banner.appendChild(actions);
    (document.body || document.documentElement).appendChild(banner);
  }

  function watchLockForBanner() {
    if (watchLockForBanner.armed) return;
    watchLockForBanner.armed = true;
    try {
      new MutationObserver(function () {
        if (isSiddurLocked()) hideUpdateBanner();
        else if (pendingVersion && pendingVersion !== BUILD && !updateDismissed(pendingVersion)) {
          showUpdateBanner(pendingVersion, pendingNotes);
        }
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
  }

  function stripBust() {
    try {
      var url = new URL(location.href);
      if (!url.searchParams.has("_")) return;
      url.searchParams.delete("_");
      var search = url.searchParams.toString();
      history.replaceState(null, "", url.pathname + (search ? "?" + search : "") + url.hash);
    } catch (e) {}
  }

  function consider(remote, notes) {
    if (!remote || remote === BUILD) { stripBust(); return; }
    pendingVersion = remote;
    pendingNotes = notes || pendingNotes;
    watchLockForBanner();
    showUpdateBanner(remote, notes);
    stripBust();
  }

  function checkVersion() {
    if (!BUILD) return;
    fetch(versionPath() + "?t=" + Date.now(), { cache: "no-store" }).then(function (res) {
      if (!res.ok) return null;
      return res.json();
    }).then(function (data) {
      consider(data && data.v ? String(data.v) : "", data && data.notes ? String(data.notes) : "");
    }).catch(function () {});
  }

  function notifyWorker() {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) return;
      var worker = reg.waiting || reg.installing || reg.active;
      if (worker) worker.postMessage({ type: "tefila-ready" });
    }).catch(function () {});
  }
  function whenSplashDone(fn) {
    function arm() {
      if (window.tefilaSplashActive) {
        var prev = window.tefilaAfterSplash;
        window.tefilaAfterSplash = function () {
          if (typeof prev === "function") prev();
          fn();
        };
      } else fn();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm);
    else arm();
  }
  if (navigator.serviceWorker && location.protocol !== "file:") {
    var scopeBase = location.pathname.replace(/\/(tefila|brachot|watch)\/.*$/, "/");
    navigator.serviceWorker.register(scopeBase + "sw.js").then(function (reg) {
      whenSplashDone(notifyWorker);
      if (reg.waiting) checkVersion();
      reg.addEventListener("updatefound", function () {
        var worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", function () {
          if (worker.state === "installed" && navigator.serviceWorker.controller) checkVersion();
        });
      });
    }).catch(function () {});
  }

  function injectCloudflareAnalytics() {
    if (document.querySelector("script[data-cf-beacon]")) return;
    var script = document.createElement("script");
    script.defer = true;
    script.src = "https://static.cloudflareinsights.com/beacon.min.js";
    script.setAttribute("data-cf-beacon", '{"token": "592bb505d48b45abbe6d55d278ae6008"}');
    (document.body || document.documentElement).appendChild(script);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", injectCloudflareAnalytics);
  else injectCloudflareAnalytics();

  restoreScroll();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", checkVersion);
  else checkVersion();
  window.addEventListener("pageshow", function () { restoreScroll(); checkVersion(); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") checkVersion();
  });
})();
