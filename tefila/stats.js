(function () {
  "use strict";
  var WORKER = "https://tefila-push-worker.idanatwork.workers.dev";
  var ID_KEY = "tefila-device-id";
  var NICK_KEY = "tefila-device-nick";

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem(ID_KEY); } catch (e) {}
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      id = crypto.randomUUID();
      try { localStorage.setItem(ID_KEY, id); } catch (e) {}
    }
    return id;
  }

  function nickname() {
    try { return localStorage.getItem(NICK_KEY) || ""; } catch (e) { return ""; }
  }

  // One-time nickname setup via private link (no settings UI): ?nick=NAME saves, ?nick= clears.
  (function () {
    try {
      var url = new URL(location.href);
      if (!url.searchParams.has("nick")) return;
      var v = (url.searchParams.get("nick") || "").trim().slice(0, 40);
      if (v) { localStorage.setItem(NICK_KEY, v); } else { localStorage.removeItem(NICK_KEY); }
      url.searchParams.delete("nick");
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch (e) {}
  })();

  function ping() {
    var payload = { id: deviceId(), p: location.pathname, n: nickname() };
    var body = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(WORKER + "/ping", new Blob([body], { type: "text/plain" }));
      } else {
        fetch(WORKER + "/ping", { method: "POST", body: body, keepalive: true }).catch(function () {});
      }
    } catch (e) {}
  }

  ping();
})();
