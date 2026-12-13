import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createDraftStore } from "../public/draft-store.js";

test("drafts preserve photo bytes, belong to one household, and are removed after completion", async () => {
  const storage = new IDBFactory();
  const first = createDraftStore(storage);
  await first.put({
    key: "photos:one",
    home: "one",
    data: {
      note: "Park",
      photos: [new Blob(["photo bytes"], { type: "image/jpeg" })],
    },
  });
  await first.put({
    key: "entry:two",
    home: "two",
    data: { note: "Separate household" },
  });
  const reopened = createDraftStore(storage);
  const [saved] = await reopened.list("one");
  assert.equal(saved.data.note, "Park");
  assert.equal(await saved.data.photos[0].text(), "photo bytes");
  assert.equal((await reopened.list("one")).length, 1);
  await reopened.remove(saved.key);
  assert.equal((await first.list("one")).length, 0);
  assert.equal((await first.list("two")).length, 1);
});

test("an unscoped 4.34 draft migrates exactly once, without overwriting a partner's work", async () => {
  const storage = new IDBFactory();
  const first = createDraftStore(storage);
  const other = createDraftStore(storage);
  const old = {
    home: "one",
    key: "entry:one:medication",
    data: {
      note: "From the older version",
      photos: [new Blob(["photo bytes"])],
    },
  };
  await first.put(old);
  const [one, two] = await Promise.all([
    first.list("one", "brandon"),
    other.list("one", "kim"),
  ]);
  assert.equal(one[0].key, old.key);
  assert.equal(one[0].person, "brandon");
  assert.equal(two.length, 0);
  await other.put({
    ...old,
    person: "kim",
    data: { note: "Kim's separate draft" },
  });
  const saved = (await first.list("one", "brandon"))[0];
  assert.equal(saved.data.note, old.data.note);
  assert.equal(await saved.data.photos[0].text(), "photo bytes");
  assert.equal(
    (await other.list("one", "kim"))[0].data.note,
    "Kim's separate draft",
  );
  await first.remove(saved.key, "brandon");
  assert.equal((await first.list("one", "brandon")).length, 0);
  assert.equal((await first.list("one", "kim")).length, 1);
  assert.equal((await first.list("one")).length, 0);
});
