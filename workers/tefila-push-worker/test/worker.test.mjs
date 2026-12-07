// v81: monitoring and KV hygiene in the cron (runs locally; nothing is deployed).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import worker, { runSchedule, recordLastRun, isSubscriptionKeyName, LAST_RUN_KEY } from "../worker.js";
import { subKey, ORANIT } from "../schedule.mjs";

function memoryKv(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const reads = [];
  return {
    map,
    reads,
    async list() { return { keys: [...map.keys()].map((name) => ({ name })), list_complete: true }; },
    async get(name, opts) {
      reads.push(name);
      const raw = map.get(name);
      if (raw == null) return null;
      return opts && opts.type === "json" ? JSON.parse(raw) : raw;
    },
    async put(name, value) { map.set(name, value); },
    async delete(name) { map.delete(name); },
  };
}

function subRecord(endpoint, alerts = {}) {
  return {
    subscription: { endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } },
    lat: ORANIT.lat, lng: ORANIT.lon, tz: ORANIT.tz,
    alerts: { shacharit: true, mincha: false, arvit: false, candles: false, ...alerts },
    lastSent: {},
  };
}

// Tuesday 8 Dec 2026, 10:00 in Israel (a weekday, outside any Shabbat / Yom Tov lock).
const TUESDAY = new Date("2026-12-08T08:00:00Z");

describe("KV key names", () => {
  it("only subscription keys are processed", () => {
    assert.equal(isSubscriptionKeyName("a".repeat(64)), true);
    assert.equal(isSubscriptionKeyName("device:123"), false);
    assert.equal(isSubscriptionKeyName(LAST_RUN_KEY), false);
    assert.equal(isSubscriptionKeyName("ratelimit:test:x"), false);
  });
});

describe("runSchedule", () => {
  it("skips device:* and meta:* keys without reading them", async () => {
    const kv = memoryKv({ "device:aaa": { visits: 3 }, [LAST_RUN_KEY]: { ts: "x" }, ["b".repeat(64)]: subRecord("https://push.example/b") });
    const calls = [];
    await runSchedule({ SUBSCRIPTIONS_KV: kv }, TUESDAY, { forceKind: "shacharit", force: true, send: async (...a) => { calls.push(a); return { ok: true, status: 201 }; } });
    assert.deepEqual(kv.reads, ["b".repeat(64)]);
    assert.equal(calls.length, 1);
  });

  for (const status of [404, 410]) {
    it(`prunes a subscription the push service reports as ${status}`, async () => {
      const key = "c".repeat(64);
      const kv = memoryKv({ [key]: subRecord("https://push.example/c") });
      const r = await runSchedule({ SUBSCRIPTIONS_KV: kv }, TUESDAY, { forceKind: "shacharit", force: true, send: async () => ({ ok: false, status }) });
      assert.equal(kv.map.has(key), false);
      assert.equal(r.pruned, 1);
      assert.equal(r.errors.length, 0);
    });
  }

  it("keeps the subscription and reports an error on 500", async () => {
    const key = "d".repeat(64);
    const kv = memoryKv({ [key]: subRecord("https://push.example/d") });
    const r = await runSchedule({ SUBSCRIPTIONS_KV: kv }, TUESDAY, { forceKind: "shacharit", force: true, send: async () => ({ ok: false, status: 500 }) });
    assert.equal(kv.map.has(key), true);
    assert.equal(r.pruned, 0);
    assert.equal(r.errors.length, 1);
    assert.equal(r.errors[0].status, 500);
  });

  it("never sends inside Shabbat, even forced", async () => {
    const kv = memoryKv({ ["e".repeat(64)]: subRecord("https://push.example/e") });
    let n = 0;
    await runSchedule({ SUBSCRIPTIONS_KV: kv }, new Date("2026-12-12T09:00:00Z"), { forceKind: "shacharit", force: true, send: async () => { n++; return { ok: true, status: 201 }; } });
    assert.equal(n, 0);
  });
});

describe("recordLastRun", () => {
  it("writes {ts, sent, failed, pruned, errors} after a run that did something", async () => {
    const kv = memoryKv();
    const now = new Date("2026-12-08T08:17:00Z");
    const s = await recordLastRun({ SUBSCRIPTIONS_KV: kv }, { sent: [{ key: "k", status: 201 }, { key: "x", status: 410, deleted: true }], errors: [{ key: "y", kind: "mincha", status: 500 }], pruned: 1 }, now);
    const saved = JSON.parse(kv.map.get(LAST_RUN_KEY));
    assert.deepEqual(saved, s);
    assert.equal(saved.ts, now.toISOString());
    assert.equal(saved.sent, 1);
    assert.equal(saved.failed, 1);
    assert.equal(saved.pruned, 1);
    assert.equal(saved.errors[0].status, 500);
    assert.equal("key" in saved.errors[0], false, "no subscription keys in the summary");
  });
  it("idle runs write only an hourly heartbeat", async () => {
    const kv = memoryKv();
    assert.equal(await recordLastRun({ SUBSCRIPTIONS_KV: kv }, { sent: [], errors: [], pruned: 0 }, new Date("2026-12-08T08:17:00Z")), null);
    assert.equal(kv.map.has(LAST_RUN_KEY), false);
    await recordLastRun({ SUBSCRIPTIONS_KV: kv }, { sent: [], errors: [], pruned: 0 }, new Date("2026-12-08T09:00:00Z"));
    assert.equal(JSON.parse(kv.map.get(LAST_RUN_KEY)).sent, 0);
  });
  it("the cron handler records the run", async () => {
    const kv = memoryKv();
    await worker.scheduled({}, { SUBSCRIPTIONS_KV: kv });
    // Either a heartbeat or nothing; never throws, never writes subscriber data.
    if (kv.map.has(LAST_RUN_KEY)) assert.ok(JSON.parse(kv.map.get(LAST_RUN_KEY)).ts);
  });
});

describe("/subscribe after pushsubscriptionchange", () => {
  it("moves the settings from the old endpoint to the new one", async () => {
    const oldEp = "https://push.example/old";
    const newEp = "https://push.example/new";
    const oldKey = await subKey(oldEp);
    const kv = memoryKv({ [oldKey]: subRecord(oldEp, { mincha: true, minchaOffset: 25, arvit: true }) });
    const req = new Request("https://w.example/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://idanatwork.github.io" },
      body: JSON.stringify({ subscription: { endpoint: newEp, keys: subRecord(newEp).subscription.keys }, previousEndpoint: oldEp }),
    });
    const res = await worker.fetch(req, { SUBSCRIPTIONS_KV: kv });
    assert.equal(res.status, 200);
    const newKey = await subKey(newEp);
    assert.equal(kv.map.has(oldKey), false);
    const rec = JSON.parse(kv.map.get(newKey));
    assert.equal(rec.subscription.endpoint, newEp);
    assert.equal(rec.alerts.mincha, true);
    assert.equal(rec.alerts.minchaOffset, 25);
    assert.equal(rec.alerts.arvit, true);
  });
});

describe("GET / (vapid key) CORS", () => {
  it("answers the page origin with CORS and others without", async () => {
    const env = { VAPID_PUBLIC_KEY: "KEY" };
    const ok = await worker.fetch(new Request("https://w.example/", { headers: { Origin: "https://idanatwork.github.io" } }), env);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "https://idanatwork.github.io");
    assert.equal((await ok.json()).vapidPublicKey, "KEY");
    const other = await worker.fetch(new Request("https://w.example/", { headers: { Origin: "https://evil.example" } }), env);
    assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
  });
});
