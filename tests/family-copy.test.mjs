import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hash } from "../netlify/lib/core.mjs";
import { planCopy, makePart } from "../public/family-copy.js";
import { saveZip } from "../public/zip.js";
import { unzip } from "./zip-reader.mjs";

const image = await readFile(
  new URL("../public/photos/winnie-room-v3.png", import.meta.url),
);
const source = { bytes: image, sha256: hash(image), type: "image/png" };
const stamp = Date.parse("2026-11-01T01:22-06:00");
const sample = (count = 1) => ({
  schemaVersion: 4,
  revision: 12,
  home: "private-home",
  token: "private-token",
  jobs: { a: "private-job" },
  calendarConnection: { url: "private-feed" },
  devices: [{ name: "private-phone" }],
  profile: { roomOutfit: "stripes" },
  events: [
    {
      time: stamp,
      id: "e0",
      deviceId: "private-device",
      type: "meal",
      timezone: "America/Chicago",
      foods: ["Beef & rice"],
      note: 'A little detour. 🐾 <script>alert("unsafe")</script>',
      recollections: { kim: { text: "She said <yes>." } },
      photos: Array.from({ length: count }, (_, i) => ({ id: "pic-" + i })),
    },
    {
      id: "e1",
      time: stamp + 10000,
      type: "pee",
      note: "deleted-entry",
      deletedAt: stamp + 20000,
      photos: [{ id: "deleted-photo" }],
    },
  ],
});

test("a private family copy is readable offline, verified, escaped and contains no removed or administrative data", async () => {
  const input = sample(),
    plan = planCopy(input, stamp);
  const calls = [];
  const archive = await makePart(plan, 1, async (id) => {
    calls.push(id);
    return source;
  });
  assert.equal(archive.type, "application/zip");
  const files = unzip(await archive.arrayBuffer());
  assert.deepEqual(calls, ["pic-0"]);
  assert.deepEqual(
    [...files.keys()],
    ["photos/000001.png", "Winnie.html", "history.json", "contents.json"],
  );
  assert.deepEqual(files.get("photos/000001.png"), image);
  const manifest = JSON.parse(files.get("contents.json"));
  assert.equal(manifest.photos[0].sha256, hash(image));
  for (const name of ["Winnie.html", "history.json"]) {
    const data = files.get(name);
    assert.equal(manifest.sha256[name], hash(data));
    assert.doesNotMatch(data.toString(), /private-|deleted-/);
  }
  const reader = files.get("Winnie.html").toString();
  assert.match(reader, /1:22 AM CT/);
  assert.match(reader, /🐾 &lt;script&gt;/);
  assert.match(reader, /Beef &amp; rice/);
  assert.match(reader, /She said &lt;yes&gt;/);
  assert.doesNotMatch(reader, /<script|<iframe|https?:\/\//);
  assert.equal(
    JSON.parse(files.get("history.json")).shared.events[0].note,
    input.events[0].note,
  );
  assert.equal(input.events[0].deviceId, "private-device");
});

test("multiple parts include each photo once and retain the shared log even with zero photos", async () => {
  const input = sample(25);
  input.events.push({
    id: "both",
    time: stamp,
    type: "moment",
    photos: [{ id: "pic-0" }],
  });
  const plan = planCopy(input, stamp);
  assert.equal(plan.parts, 2);
  assert.equal(plan.photos.size, 25);
  const second = await makePart(plan, 2, async (id) => {
    assert.equal(id, "pic-24");
    return source;
  });
  const files = unzip(await second.arrayBuffer());
  assert.ok(files.has("photos/000025.png"));
  assert.match(files.get("Winnie.html").toString(), /Photo 1 in part 1/);
  assert.equal(JSON.parse(files.get("contents.json")).photos.length, 1);
  const plain = await makePart(planCopy(sample(0)), 1, () =>
    assert.fail("No photos"),
  );
  assert.equal(unzip(await plain.arrayBuffer()).size, 3);
});

test("a missing or altered photo, bad part or unsafe name cannot yield a misleading archive", async () => {
  const plan = planCopy(sample(2));
  await assert.rejects(
    makePart(plan, 1, async () => ({ ...source, sha256: "wrong" })),
  );
  await assert.rejects(
    makePart(plan, 1, async (id) => {
      if (id === "pic-1") throw Error("lost");
      return source;
    }),
  );
  await assert.rejects(makePart(plan, 0, async () => source));
  assert.throws(() => saveZip([["../name.png", image]], stamp));
  assert.throws(() =>
    saveZip(
      [
        ["hi.json", "a"],
        ["hi.json", "b"],
      ],
      stamp,
    ),
  );
});
