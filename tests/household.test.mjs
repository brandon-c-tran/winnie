import { admitConnection } from "../netlify/lib/connections.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../netlify/lib/api.mjs";
import { applyCommand, hash, migrate, transact } from "../netlify/lib/core.mjs";
import { visitHomes, shouldRun } from "../netlify/lib/household.mjs";
import { dispatch } from "../netlify/lib/push.mjs";
import { MemoryStore } from "./store.mjs";

const home = hash("test-household");
const key = "home/" + home;
const token = "a." + "s".repeat(64);

async function fixture() {
  const store = new MemoryStore();
  const doc = migrate({ events: [] });
  doc.devices.a = {
    id: "a",
    person: "brandon",
    tokenHash: hash("s".repeat(64)),
  };
  doc.devices.b = {
    id: "b",
    person: "kim",
    tokenHash: hash("b".repeat(64)),
    subscription: { endpoint: "test" },
  };
  await store.setJSON(key, doc);
  const change = (
    id,
    kind = "create",
    eid = id,
    payload = { type: "pee", time: Date.now() },
    expectedRevision = 1,
  ) =>
    transact(store, key, (d) =>
      applyCommand(
        d,
        {
          protocol: 4,
          operationId: id,
          eventId: eid,
          kind,
          payload,
          expectedRevision,
        },
        d.devices.a,
      ),
    );
  await change("one");
  return {
    store,
    change,
    read: () => store.get(key),
    head: () => store.getMetadata(key),
  };
}

test("a warm phone polls the version only, while revocation and another token force authentication", async () => {
  const { store, read } = await fixture();
  const api = createHandler(() => ({ main: store }));
  const { revision, changes } = await read();
  const params = new URLSearchParams({
    action: "snapshot",
    revision,
    stream: changes.stream,
  });
  const poll = async (secret = token) =>
    api(
      new Request("http://local/api?" + params, {
        headers: { "X-Winnie-Home": home, Authorization: "Bearer " + secret },
      }),
    );
  let reads = 0,
    checks = 0;
  const get = store.getWithMetadata.bind(store),
    head = store.getMetadata.bind(store);
  store.getWithMetadata = (...args) => {
    reads++;
    return get(...args);
  };
  store.getMetadata = (...args) => {
    checks++;
    return head(...args);
  };
  assert.equal((await (await poll()).json()).unchanged, true);
  assert.equal((await (await poll()).json()).unchanged, true);
  assert.deepEqual([reads, checks], [1, 1]);
  assert.equal((await poll("a." + "p".repeat(64))).status, 401);
  await transact(store, key, (d) => {
    d.devices.a.revoked = Date.now();
    d.revision++;
  });
  assert.equal((await poll()).status, 401);
});

test("the notification worker skips unneeded work and continues past a revoked or retracted action", async () => {
  const { store, change, read, head } = await fixture();
  const meta = (await head()).metadata;
  assert.equal(shouldRun(meta, "notifications"), true);
  assert.equal(shouldRun(meta, "calendar"), false);
  assert.equal(shouldRun(meta, "scan"), false);
  assert.equal(shouldRun({}, "notifications"), true);
  assert.doesNotMatch(
    JSON.stringify(meta),
    /brandon|endpoint|test|secret|a\\./,
  );
  await change("undo", "delete", "one", {});
  await change("next");
  const sent = [];
  await dispatch(store, key, {
    send: async (_, text) => sent.push(JSON.parse(text)),
  });
  assert.deepEqual(
    sent.map((n) => n.eventId),
    ["one", "next"],
  );
  assert.match(sent[0].title, /removed/);
  assert.equal((await read()).jobs.one_b.status, "cancelled");
  assert.equal(shouldRun((await head()).metadata, "notifications"), false);
  const revision = (await read()).revision;
  await change("after");
  await transact(store, key, (d) => {
    d.devices.b.revoked = Date.now();
    d.revision++;
  });
  await dispatch(store, key, { send: async () => sent.push("wrong") });
  assert.equal(sent.length, 2);
  assert.equal((await read()).jobs.after_b.status, "cancelled");
  assert.equal((await read()).revision, revision + 2);
});

test("two workers sharing the same store never send the same leased action in parallel", async () => {
  const { store, read } = await fixture();
  let enter,
    finish,
    calls = 0;
  const started = new Promise((r) => {
    enter = r;
  });
  const blocker = new Promise((r) => {
    finish = r;
  });
  const send = async () => {
    calls++;
    enter();
    await blocker;
  };
  const first = dispatch(store, key, { send, limit: 1 });
  await started;
  await dispatch(store, key, { send, limit: 1 });
  assert.equal(calls, 1);
  finish();
  await first;
  assert.equal((await read()).jobs.one_b.status, "sent");
});

test("an expired subscription changes the public revision but cannot erase a replacement", async () => {
  const { store, read, change } = await fixture();
  const before = (await read()).revision;
  const expired = () => {
    throw Object.assign(new Error("expired"), { statusCode: 410 });
  };
  await dispatch(store, key, { send: expired });
  assert.equal((await read()).revision, before + 1);
  assert.equal((await read()).devices.b.subscription, undefined);
  await transact(store, key, (d) => {
    d.devices.b.subscription = { endpoint: "v2" };
    d.revision++;
  });
  await change("new");
  await dispatch(store, key, {
    send: async () => {
      await transact(store, key, (d) => {
        d.devices.b.subscription = { endpoint: "v3" };
        d.revision++;
      });
      expired();
    },
  });
  assert.equal((await read()).devices.b.subscription.endpoint, "v3");
});

test("past delivery limits retire a job without expiring its command receipt", async () => {
  const { store, read, change } = await fixture();
  let sends = 0;
  await transact(store, key, (d) => {
    d.jobs.one_b.attempts = 10;
  });
  await dispatch(store, key, {
    send: async () => {
      sends++;
    },
  });
  assert.equal(sends, 0);
  assert.equal((await read()).jobs.one_b.status, "failed");
  await transact(store, key, (d) => {
    d.jobs.one_b.completedAt = Date.now() - 16 * 86400000;
  });
  await change("two");
  assert.ok(!(await read()).jobs.one_b);
  assert.ok((await read()).receipts.one);
});

test("scheduled sweeps isolate failures, skip idle households, and honor their budget", async () => {
  const { store } = await fixture();
  await store.setJSON(
    "home/idle",
    {},
    { metadata: { indexVersion: 1, nextPush: null } },
  );
  await store.setJSON(
    "home/late",
    {},
    { metadata: { indexVersion: 1, nextPush: Date.now() + 86400000 } },
  );
  await store.setJSON("home/old", {});
  await store.setJSON("invite/not-a-home", {});
  const touched = [];
  const stats = await visitHomes(store, "notifications", async (k) => {
    touched.push(k);
    if (k === key) throw new Error("private");
  });
  assert.deepEqual(touched, [key, "home/old"]);
  assert.deepEqual(stats, {
    checked: 4,
    failed: 1,
    processed: 1,
    stopped: false,
  });
  let time = 0;
  const stop = await visitHomes(
    store,
    "backup",
    async () => {
      time += 30;
    },
    { now: () => time, budget: 25 },
  );
  assert.equal(stop.processed, 1);
  assert.equal(stop.stopped, true);
});

test("the public connection limit survives cold starts, ignores client headers and cannot stall a paired phone", async (t) => {
  const now = Date.UTC(2026, 11, 23, 20, 42, 36);
  t.mock.method(Date, "now", () => now);
  const { store } = await fixture();
  const context = { ip: "192.0.2.81" };
  const attempt = async (i) =>
    createHandler(() => ({ main: store }))(
      new Request("http://local/api?action=join", {
        method: "POST",
        headers: { "X-Forwarded-For": "test-" + i },
        body: JSON.stringify({ code: "bad", name: "phone-label" }),
      }),
      context,
    );
  const slot = Math.floor(now / 300000);
  const bucket = hash(["enroll", slot, context.ip]).slice(0, 3);
  await store.setJSON("limits/enroll/" + bucket, { slot, count: 19 });
  const first = await attempt(1);
  assert.equal(first.status, 400);
  const blocked = await attempt(2);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  const trusted = await createHandler(() => ({ main: store }))(
    new Request("http://local/api?action=snapshot", {
      headers: { "X-Winnie-Home": home, Authorization: "Bearer " + token },
    }),
    context,
  );
  assert.equal(trusted.status, 200);
  await admitConnection(store, context, "legacy", now);
  await admitConnection(store, context, "enroll", now + 600000);
  for (const { key: k } of (await store.list({ prefix: "limits/" })).blobs) {
    assert.match(k, /^limits\/(enroll|legacy)\/[0-9a-f]{3}$/);
    assert.deepEqual(Object.keys(await store.get(k)).sort(), ["count", "slot"]);
  }
});
test("concurrent connection checks cannot increment a counter past its cap", async () => {
  const store = new MemoryStore(),
    now = 123456789,
    context = { ip: "192.0.2.12" };
  for (let i = 0; i < 18; i++)
    await admitConnection(store, context, "enroll", now);
  const attempts = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      admitConnection(store, context, "enroll", now),
    ),
  );
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 2);
  for (const a of attempts)
    if (a.status === "rejected") assert.equal(a.reason.status, 429);
  const key = (await store.list()).blobs[0].key;
  assert.equal((await store.get(key)).count, 20);
});
