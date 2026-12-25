import { test } from "node:test";
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { createHandler } from "../netlify/lib/api.mjs";
import {
  applyCommand,
  hash,
  migrate,
  snapshot,
  transact,
} from "../netlify/lib/core.mjs";
import { PAGE_UNITS } from "../netlify/lib/sync-response.mjs";
import { MemoryStore } from "./store.mjs";
import { WinnieSync } from "../public/sync.js";
import { collectSnapshot, SnapshotMismatch } from "../public/snapshot.js";
import { largeLog } from "../scripts/dev-seed.mjs";

const code = "long-family-history",
  home = hash(code),
  key = "home/" + home;
const time = Date.now() - 60000;
const command = {
  kind: "create",
  protocol: 4,
  operationId: "next",
  eventId: "next",
  payload: { type: "pee", time },
};
const wire = (data) => JSON.parse(JSON.stringify(data));
let i = 0;
async function fixture(t) {
  const stores = {
    main: new MemoryStore(),
    legacy: new MemoryStore(),
    backup: new MemoryStore(),
  };
  const doc = migrate(largeLog(time, 365 * 3));
  doc.calendarConnection = { url: "do-not-return" };
  doc.events[0].note = '👋🏽你好, Winnie!🧸\\"'.repeat(1000);
  await stores.main.setJSON(key, doc);
  const api = createHandler(() => stores);
  const storage = new Map(),
    requests = [];
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: false },
    configurable: true,
  });
  const previous = globalThis.fetch;
  const phone = new WinnieSync();
  phone.db = await new Promise((resolve, reject) => {
    const r = indexedDB.open("pages-" + ++i);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("homes");
      r.result.createObjectStore("photos");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  t.after(() => {
    globalThis.fetch = previous;
    delete globalThis.localStorage;
    phone.db.close();
  });
  const simulation = {
    stores,
    api,
    phone,
    storage,
    requests,
    read: () => stores.main.get(key),
  };
  globalThis.fetch = async (url, options) => {
    const req = new Request("http://local" + url, options);
    const action = new URL(req.url).searchParams.get("action");
    requests.push(action);
    if (simulation.before) await simulation.before(action, req);
    const response = await api(req);
    const raw = await response.text();
    assert.ok(Buffer.byteLength(raw) < 2 * PAGE_UNITS);
    assert.doesNotMatch(
      raw,
      /tokenHash|do-not-return|calendarConnection|receipts/,
    );
    if (action === "snapshot-page") assert.doesNotMatch(raw, /"token":/);
    return new Response(raw, {
      status: response.status,
      headers: response.headers,
    });
  };
  return simulation;
}

test("three years of multilingual records arrive intact, then switches to small changes", async (t) => {
  const { phone, requests, read, api } = await fixture(t);
  await phone.pair(code, "brandon", "Phone");
  assert.ok(requests.filter((a) => a === "snapshot-page").length >= 2);
  assert.deepEqual(phone.data.snapshot, wire(snapshot(await read())));
  assert.ok(phone.data.snapshot.events.length > 9000);
  assert.equal(phone.data.snapshot.token, undefined);
  const backwards = await api(
    new Request("http://local/api?action=snapshot", {
      headers: {
        "X-Winnie-Home": home,
        Authorization: "Bearer " + phone.session.token,
      },
    }),
  );
  assert.deepEqual(await backwards.json(), phone.data.snapshot);
  requests.length = 0;
  await phone.enqueue("create", "fresh", { type: "poop", time });
  navigator.onLine = true;
  await phone.flush();
  assert.deepEqual(requests, ["snapshot", "command"]);
  assert.equal(phone.data.queue.length, 0);
  assert.deepEqual(phone.data.snapshot, wire(snapshot(await read())));
});

test("a simultaneous edit restarts the stream without double registration or joining versions", async (t) => {
  const f = await fixture(t);
  let once = true;
  f.before = async (action) => {
    if (action === "snapshot-page" && once) {
      once = false;
      await transact(f.stores.main, key, (d) =>
        applyCommand(d, command, Object.values(d.devices)[0]),
      );
    }
  };
  await f.phone.pair(code, "brandon", "Phone");
  assert.deepEqual(f.phone.data.snapshot, wire(snapshot(await f.read())));
  assert.equal(f.phone.data.snapshot.events.at(-1).id, "next");
  assert.equal(f.requests.filter((a) => a === "pair").length, 1);
  assert.equal(f.phone.data.snapshot.devices.length, 1);
});

test("a failed page or disk write leaves no activated device or partial history, and can retry", async (t) => {
  const f = await fixture(t);
  f.before = async (action) => {
    if (action === "snapshot-page") throw Error("connection lost");
  };
  await assert.rejects(f.phone.pair(code, "brandon"), /connection lost/);
  const pending = f.storage.get("winnie:v4:pair");
  assert.ok(pending);
  assert.equal(f.storage.has("winnie:v4:session"), false);
  assert.equal(f.phone.session, null);
  f.before = null;
  const write = f.phone.writeHome.bind(f.phone);
  f.phone.writeHome = async () => {
    throw Error("disk full");
  };
  await assert.rejects(f.phone.pair(code, "brandon"), /disk full/);
  assert.equal(f.storage.get("winnie:v4:pair"), pending);
  assert.equal(f.phone.session, null);
  f.phone.writeHome = write;
  await f.phone.pair(code, "brandon");
  assert.equal(f.phone.data.snapshot.devices.length, 1);
  assert.equal(f.storage.has("winnie:v4:pair"), false);
  assert.deepEqual(f.phone.data.snapshot, wire(snapshot(await f.read())));
});

test("page requests require the current device, even during setup", async (t) => {
  const f = await fixture(t);
  f.before = async (action) => {
    if (action === "snapshot-page")
      await transact(f.stores.main, key, (d) => {
        Object.values(d.devices)[0].revoked = Date.now();
        d.revision++;
      });
  };
  await assert.rejects(f.phone.pair(code, "kim"), { status: 401 });
  assert.equal(f.phone.session, null);
  assert.equal(f.storage.has("winnie:v4:session"), false);
});

test("an interrupted command response is safe to replay even outside the journal", async (t) => {
  const f = await fixture(t);
  await f.phone.pair(code, "brandon");
  const req = () =>
    f.phone.request("command", { method: "POST", value: command });
  f.before = async (action) => {
    if (action === "snapshot-page") throw Error("interrupted");
  };
  await assert.rejects(req(), /interrupted/);
  const saved = await f.read();
  assert.equal(saved.events.at(-1).id, "next");
  f.before = null;
  const retry = await req();
  assert.equal(retry.receipt.operationId, "next");
  assert.equal(retry.revision, saved.revision);
  assert.deepEqual(retry.events, saved.events);
});

test("missing, mixed or altered pages fail closed, including a split surrogate pair", async () => {
  const data = {
    revision: 2,
    schemaVersion: 4,
    profile: {},
    devices: [],
    events: [{ id: "x", revision: 1, note: "abc🧸" }],
  };
  const text = JSON.stringify(data),
    i = text.indexOf("🧸") + 1;
  const first = {
    revision: 2,
    receipt: { operationId: "ok" },
    page: {
      offset: 0,
      chunk: text.slice(0, i),
      version: hash(text),
      total: text.length,
    },
  };
  const second = { ...first.page, offset: i, chunk: text.slice(i) };
  assert.deepEqual(
    await collectSnapshot(wire(first), async () => wire({ page: second })),
    { ...data, stream: null, receipt: first.receipt },
  );
  for (const change of [
    { chunk: "" },
    { offset: i + 1 },
    { total: text.length + 2 },
    { chunk: "lost" },
    { version: hash("different") },
  ])
    await assert.rejects(
      collectSnapshot(first, async () => ({ page: { ...second, ...change } })),
      SnapshotMismatch,
    );
  await assert.rejects(
    collectSnapshot(first, async () => ({
      page: { ...first.page, version: hash(String(Math.random())) },
    })),
    SnapshotMismatch,
  );
});
