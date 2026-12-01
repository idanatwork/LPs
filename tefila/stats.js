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

  function initPanel() {
    var panel = document.getElementById("device-panel");
  if (panel) {
    var shortEl = document.getElementById("device-id-short");
    if (shortEl) shortEl.textContent = deviceId().slice(0, 8);
    var input = document.getElementById("device-nick");
    if (input) input.value = nickname();
    var save = document.getElementById("device-save");
    var msg = document.getElementById("device-msg");
    if (save && input) {
      save.addEventListener("click", function () {
        var v = (input.value || "").trim().slice(0, 40);
        try {
          if (v) { localStorage.setItem(NICK_KEY, v); } else { localStorage.removeItem(NICK_KEY); }
        } catch (e) {}
        ping();
        if (msg) {
          msg.textContent = "נשמר";
          setTimeout(function () { msg.textContent = ""; }, 2500);
        }
      });
    }
  }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPanel);
  } else {
    initPanel();
  }
})();
