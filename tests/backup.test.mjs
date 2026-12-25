import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MemoryStore } from "./store.mjs";
import { hash, migrate, applyCommand, snapshot } from "../netlify/lib/core.mjs";
import { createHandler } from "../netlify/lib/api.mjs";
import {
  checkpoint,
  restoreIntoEmpty,
  backupStatus,
  protectPhoto,
  verifiedJSON,
} from "../netlify/lib/backup.mjs";
import { largeLog } from "../scripts/dev-seed.mjs";

const home = hash("recovery-rehearsal"),
  key = "home/" + home;
const source = await readFile(
  new URL("../public/photos/brandon-pixel.png", import.meta.url),
);
const photo = { metadata: { type: "image/png", sha256: hash(source) } };
const target = () => ({ main: new MemoryStore(), photos: new MemoryStore() });

async function setup(n = 2, large = false) {
  const storage = { ...target(), backup: new MemoryStore() };
  const doc = migrate(large ? largeLog() : { events: [] });
  const a = (doc.devices.a = {
    id: "a",
    person: "brandon",
    tokenHash: hash("a".repeat(64)),
  });
  doc.calendarConnection = { url: "private-feed" };
  for (let i = 0; i < n; i++) {
    const id = "photo" + i;
    const e = {
      id: "event" + i,
      type: "moment",
      time: Date.now() - i * 10000,
      photos: [{ id }],
      revision: 1,
    };
    doc.events.push(e);
    await storage.photos.set(home + "/" + id, source, photo);
  }
  applyCommand(
    doc,
    {
      kind: "delete",
      eventId: "event0",
      expectedRevision: 1,
      operationId: "deletion",
      protocol: 4,
      payload: {},
    },
    a,
  );
  await storage.main.setJSON(key, doc);
  return { storage, doc };
}

test("a full rehearsal preserves original fields, tombstones, receipts and all photo bytes", async () => {
  const { storage, doc } = await setup(3, true);
  const recovery = target();
  const status = await checkpoint(storage, key);
  assert.ok(status.manifest);
  const report = await restoreIntoEmpty(
    storage.backup,
    home,
    status.manifest,
    recovery,
  );
  assert.deepEqual(report, {
    revision: doc.revision,
    records: doc.events.length,
    photos: 3,
  });
  assert.deepEqual(await recovery.main.get(key), await storage.main.get(key));
  for (let i = 0; i < 3; i++)
    assert.deepEqual(
      Buffer.from(
        await recovery.photos.get(home + "/photo" + i, { type: "arrayBuffer" }),
      ),
      source,
    );
  await assert.rejects(
    restoreIntoEmpty(storage.backup, home, status.manifest, recovery),
  );
  assert.deepEqual(await recovery.main.get(key), await storage.main.get(key));
  const again = await checkpoint(storage, key);
  assert.equal(again.manifest, status.manifest);
  assert.equal(
    (await storage.backup.list({ prefix: "media/" })).blobs.length,
    3,
  );
  assert.equal(
    (await storage.backup.list({ prefix: "daily/" })).blobs.length,
    1,
  );
});

test("requests interrupted between copying and verification can safely retry", async () => {
  const { storage } = await setup(2);
  const { backup } = storage;
  const actual = backup.getWithMetadata.bind(backup);
  backup.getWithMetadata = async (k, opts) => {
    if (k.startsWith("media/")) throw Error("response lost");
    return actual(k, opts);
  };
  const initial = await checkpoint(storage, key);
  assert.equal(initial.failures, 2);
  assert.equal(initial.manifest, null);
  assert.equal(initial.protectedCount, 0);
  assert.ok(await backup.get(initial.record));
  backup.getWithMetadata = actual;
  const final = await checkpoint(storage, key);
  assert.equal(final.protectedCount, 2);
  assert.ok(final.manifest);
  assert.equal((await backup.list({ prefix: "media/" })).blobs.length, 2);
});

test("a missing older photo cannot block later backups and cannot produce a false complete report", async () => {
  const { storage } = await setup(6);
  storage.photos.rows.delete(home + "/photo0");
  let result;
  for (let i = 0; i < 3; i++)
    result = await checkpoint(storage, key, { limit: 2 });
  assert.equal(result.protectedCount, 5);
  assert.equal(result.manifest, null);
  const status = await backupStatus(storage.backup, home);
  assert.equal(status.complete, false);
  assert.equal(status.photos, 6);
  assert.ok(await storage.backup.get(result.record));
  await storage.photos.set(home + "/photo0", source, photo);
  result = await checkpoint(storage, key);
  assert.ok(result.manifest);
  assert.equal(result.protectedCount, 6);
});

test("a changed photo or altered manifest prevents activation of the recovery log", async () => {
  const { storage } = await setup();
  const { backup } = storage,
    dest = target();
  const report = await checkpoint(storage, key);
  const media = "media/" + home + "/photo0";
  await backup.set(media, Buffer.from("incorrect bytes"), photo);
  await assert.rejects(restoreIntoEmpty(backup, home, report.manifest, dest));
  assert.equal(await dest.main.get(key), null);
  const recheck = await checkpoint(storage, key);
  assert.equal(recheck.failures, 1);
  assert.equal(recheck.manifest, null);
  await backup.setJSON("manifest/" + home + "/" + report.manifest, {
    home,
    photos: [],
  });
  await assert.rejects(restoreIntoEmpty(backup, home, report.manifest, dest));
  assert.equal(await dest.main.get(key), null);
});

test("a corrupted archive or lost write cannot be reported as a successful backup", async () => {
  const { storage } = await setup(1);
  const { backup } = storage;
  await backup.setJSON("archive", { name: "different" });
  await assert.rejects(verifiedJSON(backup, "archive", { name: "expected" }));
  await storage.photos.set(
    home + "/photo0",
    Buffer.from("wrong contents"),
    photo,
  );
  await assert.rejects(protectPhoto(storage, home, "photo0"));
  backup.fail = "network";
  await assert.rejects(checkpoint(storage, key));
  assert.equal(await backupStatus(backup, home), null);
});

test("the household status API discloses counts only after device authentication", async () => {
  const { storage, doc } = await setup(2);
  const handler = createHandler(() => storage);
  const call = async (value) =>
    handler(
      new Request("http://local/api?action=status", {
        headers: {
          "X-Winnie-Home": home,
          Authorization: "Bearer a." + value.repeat(64),
        },
      }),
    );
  assert.equal((await call("b")).status, 401);
  assert.equal((await (await call("a")).json()).recovery, null);
  await checkpoint(storage, key);
  const response = await call("a"),
    data = await response.json();
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(data.recovery.complete, true);
  assert.equal(data.entries, 1);
  assert.equal(data.recovery.protectedCount, 2);
  assert.equal(data.revision, snapshot(doc).revision);
  assert.doesNotMatch(
    JSON.stringify(data),
    /daily|photos?0|event0|secret|tokenHash|calendar|private-feed|[a-f0-9]{64}/,
  );
  storage.backup.get = async () => {
    throw Error("private-storage-info");
  };
  assert.deepEqual((await (await call("a")).json()).recovery, {
    unavailable: true,
  });
});

function requestPhoto(storage, id = "photo1", upload) {
  const handler = createHandler(() => storage);
  return handler(
    new Request("http://local/api?action=photo&id=" + id, {
      ...(upload ? { method: "PUT", body: upload } : {}),
      headers: {
        "X-Winnie-Home": home,
        Authorization: "Bearer a." + "a".repeat(64),
      },
    }),
  );
}

test("a lost or damaged original can be viewed from a verified copy while it is still attached", async () => {
  const { storage, doc } = await setup(2);
  await checkpoint(storage, key);
  const path = home + "/photo1";
  storage.photos.rows.clear();
  const response = await requestPhoto(storage);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), source);
  assert.equal(storage.photos.rows.size, 0);
  assert.equal((await requestPhoto(storage, "photo0")).status, 404);
  await storage.photos.set(path, Buffer.from("damaged primary"), photo);
  assert.equal((await requestPhoto(storage)).status, 200);
  await storage.photos.set(path, Buffer.from("damaged primary"), {
    metadata: { ...photo.metadata, sha256: hash("different file") },
  });
  assert.equal((await requestPhoto(storage)).status, 503);
  storage.photos.rows.clear();
  doc.devices.a.revoked = Date.now();
  await storage.main.setJSON(key, doc);
  assert.equal((await requestPhoto(storage)).status, 401);
});

test("missing primary photos cannot be replaced, even for a deleted log", async () => {
  const { storage } = await setup(2);
  await protectPhoto(storage, home, "photo1");
  storage.photos.rows.clear();
  const other = Buffer.concat([source, Buffer.from("not the same")]);
  assert.equal((await requestPhoto(storage, "photo0", other)).status, 409);
  assert.equal((await requestPhoto(storage, "photo1", other)).status, 409);
  assert.equal(storage.photos.rows.size, 0);
  assert.equal((await requestPhoto(storage, "photo1", source)).status, 200);
  assert.equal(storage.photos.rows.size, 1);
  assert.deepEqual(
    Buffer.from(await (await requestPhoto(storage)).arrayBuffer()),
    source,
  );
});

test("a lost attachment response and missing original still recover one receipt and the exact photo", async () => {
  const { storage } = await setup(2);
  const handler = createHandler(() => storage);
  const send = (photoId) =>
    handler(
      new Request("http://local/api?action=command", {
        method: "POST",
        headers: {
          "X-Winnie-Home": home,
          Authorization: "Bearer a." + "a".repeat(64),
        },
        body: JSON.stringify({
          kind: "attach",
          eventId: "event1",
          expectedRevision: 1,
          operationId: "add-photo",
          protocol: 4,
          payload: { photoId },
        }),
      }),
    );
  await storage.photos.set(home + "/extra", source, photo);
  const initial = await send("extra");
  assert.equal(initial.status, 200);
  storage.photos.rows.delete(home + "/extra");
  const retry = await send("extra");
  assert.equal(retry.status, 200);
  assert.deepEqual(
    (await retry.json()).receipt,
    (await initial.json()).receipt,
  );
  assert.equal((await send("photo1")).status, 409);
  const result = await checkpoint(storage, key);
  assert.equal(result.protectedCount, 3);
  const recovered = target();
  await restoreIntoEmpty(storage.backup, home, result.manifest, recovered);
  const photos = (await recovered.main.get(key)).events.find(
    (e) => e.id === "event1",
  ).photos;
  assert.deepEqual(
    photos.map((p) => p.id),
    ["photo1", "extra"],
  );
  assert.deepEqual(
    Buffer.from(
      await recovered.photos.get(home + "/extra", { type: "arrayBuffer" }),
    ),
    source,
  );
});

test("unknown storage failures are retryable and bad recovery data is never returned", async () => {
  const { storage } = await setup();
  await checkpoint(storage, key);
  storage.photos.getWithMetadata = async () => {
    throw Error("connection lost");
  };
  assert.equal((await requestPhoto(storage)).status, 200);
  const media = "media/" + home + "/photo1";
  await storage.backup.set(media, Buffer.from("damaged copy"), photo);
  assert.equal((await requestPhoto(storage)).status, 503);
  storage.backup.rows.clear();
  assert.equal((await requestPhoto(storage)).status, 503);
  storage.photos.getWithMetadata = async () => null;
  assert.equal((await requestPhoto(storage)).status, 404);
});
