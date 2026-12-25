import test from "node:test";
import assert from "node:assert/strict";
import { indexedDB } from "fake-indexeddb";
import { WinnieSync } from "../public/sync.js";
import { createHandler } from "../netlify/lib/api.mjs";
import { MemoryStore } from "./store.mjs";
Object.defineProperty(globalThis, "navigator", {
  value: { onLine: false },
  configurable: true,
});
const stores = {
  main: new MemoryStore(),
  legacy: new MemoryStore(),
  photos: new MemoryStore(),
  backup: new MemoryStore(),
};
const api = createHandler(() => stores, { runDispatch: async () => {} }),
  time = Date.now() - 50000;
let n = 0;
async function client(person = "brandon", reuse) {
  const code = `offline-test-${++n}`;
  if (!reuse)
    await stores.legacy.setJSON(code, {
      schemaVersion: 3,
      events: [{ id: "old", type: "pee", time, note: "original" }],
    });
  const result =
    reuse?.session ||
    (await (
      await api(
        new Request("http://local/.netlify/functions/api?action=pair", {
          method: "POST",
          body: JSON.stringify({
            code,
            person,
            deviceId: `d${n}`,
            secret: "s".repeat(64),
          }),
        }),
      )
    ).json());
  const s = new WinnieSync();
  s.session = result;
  s.db =
    reuse?.db ||
    (await new Promise((resolve, reject) => {
      const r = indexedDB.open(`test${n}`);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("homes");
        r.result.createObjectStore("photos");
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
  s.request = async (
    action,
    { method = "GET", value, raw, extra = "" } = {},
  ) => {
    const res = await api(
      new Request(
        `http://local/.netlify/functions/api?action=${action}${extra}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${s.session.token}`,
            "X-Winnie-Home": s.session.home,
          },
          body: raw || (value ? JSON.stringify(value) : undefined),
        },
      ),
    );
    if (action === "photo" && method === "GET" && res.ok) return res.blob();
    const data = await res.json();
    if (!res.ok)
      throw Object.assign(new Error(data.error), {
        status: res.status,
        current: data.current,
      });
    return data;
  };
  if (reuse) s.data = await s.read();
  else
    await s.change((d) => {
      d.snapshot = result;
    });
  return s;
}
async function settled(s) {
  while (s.busy) await new Promise((r) => setTimeout(r, 5));
}

test("activity separates an offline save, a sync outage across retries and a single confirmation", async () => {
  navigator.onLine = false;
  const s = await client();
  const metrics = [];
  s.measure = (...names) => metrics.push(...names);
  await s.enqueue("create", "private-event", {
    type: "pee",
    time,
    note: "private note",
  });
  await settled(s);
  const count = (name) => metrics.filter((m) => m === name).length;
  for (const name of ["created", "pee", "offline_save"])
    assert.equal(count(name), 1);
  assert.equal(
    metrics.some((m) => m.startsWith("sync_")),
    false,
  );
  navigator.onLine = true;
  const request = s.request;
  s.request = async () => {
    throw new Error("private network detail");
  };
  await s.flush();
  await s.flush();
  assert.equal(count("sync_failure"), 1);
  s.request = request;
  await s.flush();
  await s.flush();
  assert.equal(count("sync_recovery"), 1);
  assert.equal(count("sync_fast") + count("sync_wait") + count("sync_slow"), 1);
  assert.equal(count("created"), 1);
  assert.doesNotMatch(JSON.stringify(metrics), /private/);
  s.db.close();
});

test("chosen care photo survives offline reload and commits after its attachment", async () => {
  navigator.onLine = false;
  const first = await client();
  await first.enqueue("create", "care", {type: "poop", time});
  const photoId = await first.addPhoto("care", new Blob([new Uint8Array([255,216,255,...Array(40).fill(5)])], {type: "image/jpeg"}));
  await first.enqueue("keepPhoto", "care", {photoId, keep: true});
  const reopened = await client("brandon", {session: first.session, db: first.db});
  assert.equal(reopened.view().events.find(e => e.id === "care").photos[0].keepsake, true);
  navigator.onLine = true;
  await reopened.flush();
  assert.equal(reopened.data.queue.length, 0);
  assert.equal(reopened.data.snapshot.events.find(e => e.id === "care").photos[0].keepsake, true);
  first.db.close();
});

test("photos keep their bytes across reload and still read older Blob records", async () => {
  navigator.onLine = false;
  const first = await client();
  const bytes = new Uint8Array([255, 216, 255, 224, 7, 8, 9]);
  const original = new Blob([bytes], { type: "image/jpeg" });
  const id = await first.addPhoto("old", original);
  await new Promise((resolve, reject) => {
    const tx = first.db.transaction("photos", "readwrite");
    tx.objectStore("photos").put(
      original,
      `${first.session.home}/legacy-photo`,
    );
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  const reopened = await client("brandon", {
    session: first.session,
    db: first.db,
  });
  for (const photoId of [id, "legacy-photo"]) {
    const photo = await reopened.photo(photoId);
    assert.equal(photo.type, "image/jpeg");
    assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), bytes);
  }
  assert.deepEqual(
    reopened
      .view()
      .events.find((e) => e.id === "old")
      .photos.map((p) => p.id),
    [id],
  );
  first.db.close();
});
test("durable offline create, edit, and Undo survive a new client instance", async () => {
  navigator.onLine = false;
  const first = await client();
  await first.enqueue("create", "new", { type: "poop", time });
  await first.enqueue("edit", "new", { note: "offline note" });
  await first.enqueue("delete", "new");
  const reopened = await client("brandon", {
    session: first.session,
    db: first.db,
  });
  assert.equal(reopened.data.queue.length, 3);
  assert.equal(
    reopened.view().events.find((e) => e.id === "new").note,
    "offline note",
  );
  navigator.onLine = true;
  await reopened.flush();
  assert.equal(reopened.data.queue.length, 0);
  assert.ok(
    reopened.data.snapshot.events.find((e) => e.id === "new").deletedAt,
  );
  first.db.close();
});
test("uncertain committed request keeps its original ID and resolves once after reload", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("create", "new", { type: "meal", time });
  const op = s.data.queue[0].command.operationId,
    request = s.request;
  s.request = async (action, options) => {
    const value = await request(action, options);
    if (action === "command") throw new Error("response lost");
    return value;
  };
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.queue[0].command.operationId, op);
  const restored = await client("brandon", { session: s.session, db: s.db });
  await restored.flush();
  assert.equal(restored.data.queue.length, 0);
  assert.equal(
    restored.data.snapshot.events.filter((e) => e.id === "new").length,
    1,
  );
  s.db.close();
});
test("offline photo survives reload and attaches after the parent entry commits", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("create", "new", { type: "poop", time });
  const blob = new Blob(
    [new Uint8Array([255, 216, 255, ...Array(40).fill(5)])],
    { type: "image/jpeg" },
  );
  const photo = await s.addPhoto("new", blob);
  const restored = await client("brandon", { session: s.session, db: s.db });
  assert.equal((await restored.photo(photo)).size, blob.size);
  navigator.onLine = true;
  await restored.flush();
  assert.equal(restored.data.queue.length, 0);
  const event = restored.data.snapshot.events.find((e) => e.id === "new");
  assert.equal(event.photos.length, 1);
  assert.equal(restored.data.snapshot.events.length, 2);
  s.db.close();
});
test("conflicting event does not block an unrelated queued action", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("edit", "old", { note: "mine" });
  await s.enqueue("create", "independent", { type: "meal", time });
  await s.request("command", {
    method: "POST",
    value: {
      protocol: 4,
      operationId: "remote-change",
      kind: "edit",
      eventId: "old",
      expectedRevision: 1,
      payload: { note: "remote" },
    },
  });
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.queue.length, 1);
  assert.match(s.data.queue[0].error, /another device/);
  assert.equal(
    s.data.snapshot.events.find((e) => e.id === "old").note,
    "remote",
  );
  assert.ok(s.data.snapshot.events.some((e) => e.id === "independent"));
  await s.resolve(s.data.queue[0].command.operationId, true);
  await settled(s);
  assert.equal(s.data.queue.length, 0);
  assert.equal(s.data.snapshot.events.find((e) => e.id === "old").note, "mine");
  s.db.close();
});
test("a form opened before refresh retains its original expected revision", async () => {
  navigator.onLine = false;
  const s = await client(),
    openedRevision = s.view().events[0].revision;
  await s.request("command", {
    method: "POST",
    value: {
      protocol: 4,
      operationId: "changed-while-typing",
      kind: "edit",
      eventId: "old",
      expectedRevision: 1,
      payload: { note: "partner change" },
    },
  });
  await s.refresh();
  await s.enqueue("edit", "old", { note: "my older form" }, openedRevision);
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.snapshot.events[0].note, "partner change");
  assert.equal(s.data.queue.length, 1);
  assert.ok(s.data.queue[0].error);
  s.db.close();
});

test("choosing keep mine resolves a same-person recollection conflict", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("recollect", "old", { text: "My offline words", previous: "" });
  await s.request("command", { method: "POST", value: {
    protocol: 4, operationId: "remote-recollection", kind: "recollect", eventId: "old",
    expectedRevision: 1, payload: { text: "Words from my other phone", previous: "" },
  } });
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.queue.length, 1);
  assert.match(s.data.queue[0].error, /another device/);
  await s.resolve(s.data.queue[0].command.operationId, true);
  await settled(s);
  assert.equal(s.data.queue.length, 0);
  assert.equal(s.data.snapshot.events.find(e => e.id === "old").recollections.brandon.text, "My offline words");
  s.db.close();
});

test("one reconnection drains more than 40 changes and skips blocked dependents",async()=>{
  navigator.onLine=false;
  const s=await client();
  await s.enqueue("edit","old",{note:"stale"},99);
  await s.enqueue("edit","old",{note:"after the conflict"});
  for(let i=0;i<43;i++)await s.enqueue("create","queue-"+i,{type:"pee",time:time+i});
  navigator.onLine=true;
  await s.flush();
  assert.equal(s.data.queue.length,2);
  assert.ok(s.data.queue[0].error);
  assert.equal(s.data.queue[1].command.eventId,"old");
  assert.equal(s.data.snapshot.events.filter(e=>e.id.startsWith("queue-")).length,43);
  assert.equal(s.data.snapshot.events.find(e=>e.id==="old").note,"original");
  s.db.close();
});

test("unchanged background polls keep the same view and report progress separately",async()=>{
  navigator.onLine=true;
  const s=await client();
  s.channel={postMessage(){}};
  const view=s.view();
  let changes=0,progress=0;
  s.addEventListener("change",()=>changes++);
  s.addEventListener("status",()=>progress++);
  await s.flush();
  await s.flush();
  assert.equal(s.view(),view);
  assert.equal(changes,0);
  assert.ok(progress>=2);
  navigator.onLine=false;
  await s.enqueue("create","quick",{type:"meal",time});
  assert.equal(changes,1);
  assert.equal(s.view().events.at(-1).pending,true);
  s.db.close();
});

test("a poll sent before switching household cannot replace the new log",async()=>{
  navigator.onLine=false;
  const a=await client(),b=await client("kim");
  const after=b.data;
  let release;
  a.request=()=>new Promise(resolve=>{release=resolve});
  const pending=a.refresh();
  a.session=b.session;
  a.data=after;
  release({revision:9999,events:[],profile:{}});
  await pending;
  assert.equal(a.data,after);
  assert.equal(await a.read(),undefined);
  a.db.close();
  b.db.close();
});

test("stale quick deletion fails before it can hide a locally corrected record",async()=>{
  navigator.onLine=false;
  const a=await client();
  const b=await client("brandon",a);
  await b.enqueue("edit","old",{note:"corrected in another tab"});
  await assert.rejects(a.enqueue("delete","old",{},1),/changed/);
  const reopened=await client("brandon",a);
  assert.equal(reopened.view().events[0].note,"corrected in another tab");
  assert.equal(reopened.view().events[0].deletedAt,undefined);
  assert.equal(reopened.data.queue.length,1);
  a.db.close();
});

test("changing profile during an IndexedDB read cannot copy an old log into another home", async () => {
  navigator.onLine = false;
  const a = await client(), b = await client("kim");
  const write = a.enqueue("edit", "old", { note: "unsent" });
  a.session = b.session;
  a.data = b.data;
  await assert.rejects(write, /profile changed/);
  assert.equal(a.data, b.data);
  assert.equal(await a.read(), undefined);
  a.db.close();
  b.db.close();
});

test("photo bytes are bound to the active profile across storage and download", async () => {
  navigator.onLine = false;
  const a = await client(), b = await client("kim");
  const first = a.session;
  let release;
  const wait = () => new Promise(resolve => { release = resolve; });
  const write = a.addPhoto("old", { arrayBuffer: wait, type: "image/jpeg" }, null, "picked");
  a.session = b.session;
  release(new ArrayBuffer(100));
  await assert.rejects(write, /profile changed/);
  a.request = async () => "no local copy";
  assert.equal(await a.photo("picked"), "no local copy");
  a.session = first;
  const started = new Promise(resolve => {
    a.request = () => { resolve(); return wait(); };
  });
  const read = a.photo("remote");
  await started;
  a.session = b.session;
  release(new Blob(["other household"]));
  await assert.rejects(read, /profile changed/);
  a.db.close();
  b.db.close();
});


async function offlineConflict(kind = "delete") {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("edit", "old", { note: "offline note" });
  await s.enqueue(kind, "old", kind === "edit" ? { tags: ["outdoors"] } : {});
  await s.request("command", {
    method: "POST",
    value: {
      protocol: 4,
      operationId: "partner-note",
      kind: "edit",
      eventId: "old",
      expectedRevision: 1,
      payload: { note: "new note" },
    },
  });
  navigator.onLine = true;
  await s.flush();
  return s;
}

test("keeping a shared note cannot authorize a later offline deletion", async () => {
  const s = await offlineConflict();
  const [note, removal] = s.data.queue.map((q) => q.command.operationId);
  assert.equal(s.view().events[0].note, "new note");
  assert.equal(s.view().events[0].deletedAt, undefined);
  await s.resolve(note, false, 2);
  await settled(s);
  assert.equal(s.data.queue.length, 1);
  assert.ok(s.data.queue[0].error);
  assert.equal(s.data.queue[0].command.operationId, removal);
  assert.equal(s.data.queue[0].command.expectedRevision, 2);
  assert.equal(s.view().events[0].deletedAt, undefined);
  const restored = await client("brandon", s);
  await restored.flush();
  await restored.resolve(removal, false, 2);
  await settled(restored);
  assert.equal(restored.data.queue.length, 0);
  assert.equal(restored.data.snapshot.events[0].deletedAt, undefined);
  assert.equal(restored.data.snapshot.events[0].note, "new note");
  s.db.close();
});

test("two pending edits are compared and confirmed one at a time", async () => {
  const s = await offlineConflict("edit");
  const [note, tags] = s.data.queue.map((q) => q.command.operationId);
  navigator.onLine = false;
  await s.resolve(note, true, 2);
  await assert.rejects(s.resolve(tags, true, 2), /previous choice/);
  assert.equal(s.view().events[0].note, "offline note");
  assert.ok(!s.view().events[0].tags?.length);
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.queue.length, 1);
  assert.equal(s.data.snapshot.events[0].revision, 3);
  await assert.rejects(s.resolve(tags, true, 2), /changed again/);
  assert.ok(s.data.queue[0].error);
  await s.resolve(tags, true, 3);
  await settled(s);
  assert.equal(s.data.queue.length, 0);
  assert.deepEqual(s.data.snapshot.events[0].tags, ["outdoors"]);
  assert.equal(s.data.snapshot.events[0].note, "offline note");
  s.db.close();
});

test("losing a photo receipt does not double the photo or invalidate a follow-up note", async () => {
  navigator.onLine = false;
  const s = await client();
  const photo = await s.addPhoto(
    "old",
    new Blob([new Uint8Array([255, 216, 255, ...Array(40).fill(4)])], {
      type: "image/jpeg",
    }),
  );
  const request = s.request;
  s.request = async (action, options) => {
    const data = await request(action, options);
    if (action === "command") throw Error("lost confirmation");
    return data;
  };
  navigator.onLine = true;
  await s.flush();
  s.request = request;
  await s.refresh();
  assert.equal(s.data.queue.length, 1);
  assert.deepEqual(
    s.view().events[0].photos.map((p) => p.id),
    [photo],
  );
  assert.equal(s.view().events[0].revision, 2);
  navigator.onLine = false;
  await s.enqueue("edit", "old", { note: "after attachment" });
  navigator.onLine = true;
  await s.flush();
  assert.equal(s.data.queue.length, 0);
  assert.equal(s.data.snapshot.events[0].note, "after attachment");
  assert.equal(s.data.snapshot.events[0].photos.length, 1);
  s.db.close();
});

test("photo bytes and the pending attachment commit together even if another tab changed the target", async () => {
  navigator.onLine = false;
  const a = await client();
  const b = await client("brandon", a);
  const file = new Blob(["synthetic photo"], { type: "image/jpeg" });
  const has = async (id) =>
    new Promise((resolve, reject) => {
      const req = a.db
        .transaction("photos")
        .objectStore("photos")
        .get(a.session.home + "/" + id);
      req.onsuccess = () => resolve(!!req.result);
      req.onerror = () => reject(req.error);
    });
  await b.enqueue("edit", "old", { time: time - 1000 });
  await assert.rejects(
    a.addPhoto("old", file, null, "stale", (e) => e.time === time),
    /care entry changed/,
  );
  assert.equal(await has("stale"), false);
  await assert.rejects(
    a.addPhoto("old", file, { cannotSave: () => {} }, "uncloneable"),
  );
  assert.equal(await has("uncloneable"), false);
  assert.equal((await a.read()).queue.length, 1);
  await a.addPhoto(
    "old",
    file,
    null,
    "accepted",
    (e) => e.time === time - 1000,
  );
  assert.equal(await has("accepted"), true);
  const copy = await client("brandon", a);
  assert.equal(copy.view().events[0].photos[0].id, "accepted");
  assert.equal((await copy.photo("accepted")).size, file.size);
  await copy.enqueue("delete", "old", {});
  await assert.rejects(
    a.addPhoto("old", file, null, "deleted"),
    /entry was removed/,
  );
  assert.equal(await has("deleted"), false);
  a.db.close();
});

test("recover unsent work left by another profile without uploading or displaying it as mine", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.change((d) => {
    d.queue.push({
      person: "kim",
      queuedAt: Date.now(),
      command: {
        protocol: 4,
        operationId: "pending-kim",
        kind: "create",
        eventId: "foreign-pee",
        payload: { type: "pee", time, note: "Her entry" },
      },
    });
  });
  assert.equal(s.data.heldBy, "kim");
  assert.equal(s.data.queue.length, 0);
  assert.ok(!s.view().events.some((e) => e.id === "foreign-pee"));
  await assert.rejects(
    s.enqueue("edit", "foreign-pee", { note: "Mine" }),
    /Switch to the person/,
  );
  await s.enqueue("create", "active-meal", {
    type: "meal",
    time,
    foods: ["Chicken"],
  });
  const sent = [];
  const request = s.request;
  s.request = async (action, opts) => {
    if (action === "command") sent.push(opts.value.operationId);
    return request(action, opts);
  };
  navigator.onLine = true;
  await s.flush();
  await settled(s);
  assert.equal(sent.length, 1);
  assert.notEqual(sent[0], "pending-kim");
  assert.equal(s.data.heldBy, "kim");
  assert.equal(s.data.queue.length, 0);
  assert.equal(
    s.view().events.find((e) => e.id === "active-meal").loggedBy,
    "brandon",
  );
  // Simulate the owner reopening this phone offline after the switch.
  navigator.onLine = false;
  s.session = { ...s.session, person: "kim" };
  s.data = await s.read();
  assert.equal(s.data.heldBy, undefined);
  assert.equal(s.data.queue[0].command.operationId, "pending-kim");
  assert.equal(
    s.view().events.find((e) => e.id === "foreign-pee").loggedBy,
    "kim",
  );
});

test("quick Undo retracts only a matching never-sent offline creation and its own care edits", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("create", "mine", { type: "poop", time });
  await s.enqueue("edit", "mine", { tags: ["firm"] }, 1);
  await s.enqueue("create", "keep", { type: "meal", time });
  const other = await client("brandon", s);
  await other.enqueue(
    "edit",
    "mine",
    { time: time - 60000, time_precision: "approx", retroactive: true },
    2,
  );
  await assert.rejects(
    s.enqueue("delete", "mine", {}, 2, { quickUndo: true }),
    /changed/,
  );
  await other.enqueue("delete", "mine", {}, 3, { quickUndo: true });
  const reopened = await client("brandon", s);
  assert.deepEqual(
    reopened.data.queue.map((q) => q.command.eventId),
    ["keep"],
  );
  // A normal removal of an offline log can itself be undone.
  await reopened.enqueue("delete", "keep", {}, 1);
  assert.equal(reopened.data.queue.length, 2);
  await reopened.enqueue("restore", "keep", {}, 2);
  navigator.onLine = true;
  await reopened.flush();
  assert.equal(reopened.data.queue.length, 0);
  assert.equal(
    reopened.view().events.find((e) => e.id === "keep").deletedAt,
    undefined,
  );
  assert.equal(
    reopened.view().events.find((e) => e.id === "mine"),
    undefined,
  );
  s.db.close();
});
test("offline Undo cannot retract a log after a lost receipt, even after reopening the app", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("create", "mine", { type: "pee", time });
  const request = s.request;
  let sent;
  s.request = async (action, options) => {
    const value = await request(action, options);
    if (action === "command") {
      sent = options.value.operationId;
      throw Error("lost receipt");
    }
    return value;
  };
  navigator.onLine = true;
  await s.flush();
  assert.ok(sent);
  navigator.onLine = false;
  const reopened = await client("brandon", s);
  assert.equal(reopened.data.queue[0].neverSent, undefined);
  await reopened.enqueue("delete", "mine", {}, 1, { quickUndo: true });
  assert.equal(reopened.data.queue[0].command.operationId, sent);
  assert.deepEqual(
    reopened.data.queue.map((q) => q.command.kind),
    ["create", "delete"],
  );
  navigator.onLine = true;
  await reopened.flush();
  assert.equal(reopened.data.queue.length, 0);
  const matches = reopened.data.snapshot.events.filter((e) => e.id === "mine");
  assert.equal(matches.length, 1);
  assert.ok(matches[0].deletedAt);
  s.db.close();
});
test("a second window can cancel a new log just as the first window reconnects", async () => {
  navigator.onLine = false;
  const s = await client();
  await s.enqueue("create", "mine", { type: "meal", time });
  const peer = await client("brandon", s);
  const change = s.change.bind(s);
  let raced = false;
  s.change = async (...args) => {
    if (!raced) {
      raced = true;
      await peer.enqueue("delete", "mine", {}, 1, { quickUndo: true });
    }
    return change(...args);
  };
  const send = s.request;
  let commands = 0;
  s.request = async (action, options) => {
    if (action === "command") commands++;
    return send(action, options);
  };
  navigator.onLine = true;
  await s.flush();
  await settled(peer);
  assert.equal(raced, true);
  assert.equal(s.data.queue.length, 0);
  assert.equal(commands, 0);
  assert.ok(!s.view().events.some((e) => e.id === "mine"));
  s.db.close();
});

test("a server revision older than the requested one cannot turn sync green or release a queued entry",async()=>{
  navigator.onLine=false;
  const s=await client();
  await s.enqueue("create","saved-offline",{type:"pee",time});
  await settled(s);
  const previous=s.request,revision=s.data.snapshot.revision;
  const sent=[];
  s.request=async action=>{
    sent.push(action);
    return {...s.data.snapshot,revision:revision-1,events:[]};
  };
  navigator.onLine=true;
  await s.flush();
  assert.match(s.lastError,/confirm the version/);
  assert.deepEqual(sent,["snapshot"]);
  assert.equal(s.data.snapshot.revision,revision);
  assert.equal(s.data.queue.length,1);
  s.request=previous;
  await s.flush();
  assert.equal(s.data.queue.length,0);
  assert.equal(s.data.snapshot.events.filter(e=>e.id==="saved-offline").length,1);
  assert.equal(s.lastError,"");
});
