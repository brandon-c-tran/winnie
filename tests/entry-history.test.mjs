import { test } from "node:test";
import assert from "node:assert/strict";
import { entryHistory, entryFrames } from "../public/entry-history.js";
const now = Date.parse("2026-12-07T11:00-08:00");
const entry = (id, hours, patch = {}) => ({
  id,
  type: "poop",
  time: now - hours * 36e5,
  time_precision: "exact",
  photos: [{ id: id + "-photo" }],
  ...patch,
});
const log = entry("here", 1, { photos: [{ id: "a" }, { id: "b" }] });
const earlier = entry("then", 6);
const recent = entry("recent", 3, { photos: [] });
const latest = entry("latest", 0);
const rows = [log, earlier, recent, latest];
test("The previous timed entry and the previous care picture may come from different logs", () => {
  const result = entryHistory(rows, log, now);
  assert.equal(result.next, latest);
  assert.equal(result.previous, recent);
  assert.equal(result.compare, "then-photo");
  assert.equal(result.day, "2026-12-07");
  const photoIds = entryFrames(rows, log.id, "poop", now).map(
    (r) => r.photo.id,
  );
  assert.deepEqual(photoIds, ["a", "b", "then-photo"]);
  assert.deepEqual(
    rows.map((r) => r.id),
    ["here", "then", "recent", "latest"],
  );
});
test("Never fill a comparison with an unrelated, deleted, future or untimed log", () => {
  const invalid = [
    entry("other", 2, { type: "meal" }),
    entry("gone", 4, { deletedAt: now }),
    entry("future", -2),
    entry("unclocked", 2, { time_precision: "date" }),
    entry("test", 2, { analysisExcluded: true }),
    entry("ambiguous", 2, { provenance: { uncertainType: true } }),
  ];
  const list = rows.concat(invalid);
  const result = entryHistory(list, log, now);
  assert.equal(result.compare, "then-photo");
  assert.equal(result.previous, recent);
  assert.deepEqual(entryFrames(list, log.id, "meal", now), []);
  for (const row of invalid.slice(1)) {
    assert.equal(entryHistory(list, row, now), null);
    assert.deepEqual(entryFrames(list, row.id, "poop", now), []);
  }
  const corrected = list.map((e) =>
    e === earlier ? { ...earlier, time: now } : e,
  );
  assert.equal(entryHistory(corrected, log, now).compare, undefined);
  assert.deepEqual(
    entryFrames(corrected, log.id, "poop", now).map((r) => r.photo.id),
    ["a", "b"],
  );
});
test("A different local calendar date cannot open the wrong day's replay", () => {
  const trip = entry("trip", 0, { timezone: "Asia/Tokyo" });
  assert.equal(entryHistory([trip], trip, now).day, "");
});
