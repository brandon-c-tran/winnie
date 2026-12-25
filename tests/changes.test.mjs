import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../netlify/lib/api.mjs";
import {
  applyCommand,
  hash,
  migrate,
  snapshot,
  transact,
} from "../netlify/lib/core.mjs";
import {
  mergeSnapshot,
  SnapshotMismatch,
  syncQuery,
} from "../public/snapshot.js";
import { MemoryStore } from "./store.mjs";
import { largeLog } from "../scripts/dev-seed.mjs";

const home = hash("changes-only-isolated");
const key = "home/" + home;
const now = Date.parse("2026-09-01T15:00:00Z");
const actor = { id: "a", person: "brandon", tokenHash: hash("a".repeat(64)) };
const partner = { id: "k", person: "kim", tokenHash: hash("k".repeat(64)) };
const op = (operationId, kind, eventId, payload = {}, expectedRevision) => ({
  protocol: 4,
  operationId,
  kind,
  eventId,
  payload,
  expectedRevision,
});
const add = (id) => op(id, "create", id, { type: "pee", time: now });
const wire = (x) => JSON.parse(JSON.stringify(x));

async function fixture({
  large = false,
  alerts = false,
  runDispatch = async () => {},
} = {}) {
  const main = new MemoryStore();
  const stores = {
    main,
    photos: new MemoryStore(),
    legacy: new MemoryStore(),
    backup: new MemoryStore(),
  };
  const doc = migrate(large ? largeLog(now) : { events: [] });
  doc.devices = {
    a: actor,
    k: {
      ...partner,
      ...(alerts ? { subscription: { endpoint: "secret-endpoint" } } : {}),
    },
  };
  await main.setJSON(key, doc);
  const api = createHandler(() => stores, { runDispatch });
  const read = () => main.get(key);
  const write = (command, who = actor) =>
    transact(main, key, (d) => applyCommand(d, command, who));
  const request = async (
    action,
    { command, base = "", who = actor, context } = {},
  ) => {
    const response = await api(
      new Request(
        "http://local/.netlify/functions/api?action=" + action + base,
        {
          method: command ? "POST" : "GET",
          headers: {
            "X-Winnie-Home": home,
            Authorization: "Bearer " + who.id + "." + who.id.repeat(64),
          },
          body: command ? JSON.stringify(command) : undefined,
        },
      ),
      context,
    );
    const data = await response.json();
    return { status: response.status, data };
  };
  await write(add("first"));
  const first = wire(snapshot(await read()));
  return { main, first, write, read, request };
}

test("incremental replies after two concurrent writers reconstruct the complete public log", async () => {
  const { first, write, request } = await fixture({ large: true });
  await Promise.all([write(add("b1")), write(add("k1"), partner)]);
  await write(op("revise", "edit", "b1", { note: "corrected" }, 1));
  await write(op("removed", "delete", "k1", {}, 1), partner);
  const { data } = await request("snapshot", { base: syncQuery(first) });
  assert.equal(data.delta, true);
  assert.equal(data.rows.length, 2);
  assert.ok(data.rows.find((e) => e.id === "k1").deletedAt);
  assert.equal(data.rows.find((e) => e.id === "b1").note, "corrected");
  const { data: full } = await request("snapshot");
  assert.deepEqual(mergeSnapshot(first, data), full);
  assert.ok(JSON.stringify(data).length < JSON.stringify(full).length / 20);
  assert.equal(
    first.events.some((e) => e.id === "b1"),
    false,
  );
  assert.deepEqual(
    (await request("snapshot", { base: syncQuery(full) })).data,
    { unchanged: true, revision: full.revision },
  );
  assert.equal(
    (await request("snapshot", { base: "&revision=" + first.revision })).data
      .events.length,
    full.events.length,
  );
});

test("a lost save reply returns the same receipt, including changes from the other phone", async () => {
  const { first, request, write, read } = await fixture();
  const command = add("retry");
  const a = await request("command", { base: syncQuery(first), command });
  await write(add("other"), partner);
  const b = await request("command", { base: syncQuery(first), command });
  assert.deepEqual(a.data.receipt, b.data.receipt);
  assert.deepEqual(mergeSnapshot(first, b.data), wire(snapshot(await read())));
  assert.equal(b.data.rows.length, 2);
  const stale = await request("command", {
    base: syncQuery(first),
    command: op("bad", "edit", "retry", { note: "wrong version" }, 7),
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.current.id, "retry");
  assert.equal((await read()).events.filter((e) => e.id === "retry").length, 1);
});

test("changes to settings, devices, a calendar and private photo analysis use public sections only", async () => {
  const { main, first, write, read, request } = await fixture();
  await write(
    op("routine", "profile", null, { routine: "Walk before dinner" }, 1),
  );
  await transact(main, key, (d) => {
    d.calendarConnection = { url: "private-feed" };
    d.calendar = { events: [], connected: true };
    d.devices.k.subscription = {
      endpoint: "secret-endpoint",
      keys: { auth: "private-key" },
    };
    d.revision++;
  });
  const changed = (await request("snapshot", { base: syncQuery(first) })).data;
  assert.deepEqual(changed.rows, []);
  assert.equal(changed.profile.routine, "Walk before dinner");
  assert.equal(changed.calendar.connected, true);
  assert.equal(changed.devices.find((d) => d.id === "k").notifications, true);
  assert.doesNotMatch(
    JSON.stringify(changed),
    /secret-endpoint|private-key|private-feed|tokenHash|receipts|jobs/,
  );
  const withSettings = mergeSnapshot(first, changed);
  await write(op("attach", "attach", "first", { photoId: "p" }, 1));
  await write(
    op("keep", "keepPhoto", "first", { photoId: "p", keep: true }, 2),
  );
  await transact(main, key, (d) => {
    d.photoAI = {
      includeCare: true,
      results: { p: { description: "A dog" } },
      jobs: [],
      usage: { day: "" },
    };
    d.revision++;
  });
  const next = mergeSnapshot(
    withSettings,
    (await request("snapshot", { base: syncQuery(withSettings) })).data,
  );
  assert.equal(next.photoAI.results.p.description, "A dog");
  await write(op("remove", "removePhoto", "first", { photoId: "p" }, 3));
  const after = mergeSnapshot(
    next,
    (await request("snapshot", { base: syncQuery(next) })).data,
  );
  assert.deepEqual(after.photoAI.results, {});
  assert.deepEqual(after, wire(snapshot(await read())));
});

test("a phone outside the bounded journal, missing a revision or switching streams gets a full copy", async () => {
  const { first, main, request, read } = await fixture();
  for (let i = 0; i < 135; i++)
    await transact(main, key, (d) => {
      d.revision++;
      d.profile.revision++;
      d.profile.routine = "Edit " + i;
    });
  const doc = await read();
  assert.equal(doc.changes.entries.length, 128);
  const late = (await request("snapshot", { base: syncQuery(first) })).data;
  assert.deepEqual(late, wire(snapshot(doc)));
  const foreign = (
    await request("snapshot", {
      base: syncQuery({ ...late, stream: "unrelated" }),
    })
  ).data;
  assert.deepEqual(foreign, late);
  doc.changes.entries.at(-1).from--;
  await main.setJSON(key, doc);
  assert.ok(
    (
      await request("snapshot", {
        base: syncQuery({ ...late, revision: late.revision - 1 }),
      })
    ).data.events,
  );
});

test("a partial merge never erases local state on wrong base, wrong count, missing rows or an older reply", async () => {
  const { first, request, write } = await fixture();
  await write(add("b"));
  await write(add("c"));
  const delta = (await request("snapshot", { base: syncQuery(first) })).data;
  for (const bad of [
    { count: 25 },
    { base: 1 },
    { stream: "other" },
    { rows: [delta.rows[0]] },
    { rows: [delta.rows[0], delta.rows[0]] },
    { rows: null },
  ]) {
    assert.throws(
      () => mergeSnapshot(first, { ...delta, ...bad }),
      SnapshotMismatch,
    );
  }
  const current = mergeSnapshot(first, delta);
  assert.equal(mergeSnapshot(current, first), current);
  assert.equal(mergeSnapshot(current, delta), current);
  assert.equal(first.events.length, 1);
});

test("the API finishes a save before the push vendor responds, with a durable pending intent", async () => {
  let finish, work;
  const blocker = new Promise((resolve) => {
    finish = resolve;
  });
  const { request, read, first } = await fixture({
    alerts: true,
    runDispatch: () => blocker,
  });
  const saved = await request("command", {
    command: add("push"),
    base: syncQuery(first),
    context: {
      waitUntil: (promise) => {
        work = promise;
      },
    },
  });
  assert.ok(work instanceof Promise);
  assert.equal(saved.status, 200);
  assert.equal(saved.data.receipt.operationId, "push");
  const state = await read();
  assert.equal(state.jobs.push_k.status, "pending");
  assert.equal(state.events.at(-1).id, "push");
  finish();
  await work;
});
