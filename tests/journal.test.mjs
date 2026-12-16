import { test } from "node:test";
import assert from "node:assert/strict";
import { journalMonths, journalGrid } from "../public/journal.js";
import {
  comparisonDefault,
  monthlyTimes,
  routineTimes,
} from "../public/routine-times.js";

const now = Date.parse("2026-12-16T11:48:00-08:00");
const day = 86400000;
function log(id, time, props = {}) {
  return {
    id,
    time,
    type: "pee",
    loggedBy: "kim",
    source: "manual",
    time_precision: "exact",
    ...props,
  };
}
const t = Date.parse("2026-12-16T07:00:00-08:00");

test("day pages keep the right dates across travel, leave missing days blank and hide care photos", () => {
  const months = journalMonths(
    [
      log("travel", Date.parse("2026-12-01T21:00Z"), {
        timezone: "Asia/Tokyo",
        photos: [{ id: "private" }],
      }),
      log("moment", t - day, {
        type: "moment",
        photos: [
          {
            id: "park",
            metadata: { capturedAt: t - 16 * day, wall: "2026-11-30T13:00" },
          },
        ],
      }),
      log("deleted", t - 2 * day, { deletedAt: now }),
      log("future", now + day),
      log("unconfirmed", t - day - 5000, { time_precision: "date" }),
      log("dinner", t - day, { type: "meal" }),
    ],
    now,
  );
  assert.equal(
    months.get("2025-07").get("2025-07-25").title,
    "Winnie was born",
  );
  assert.equal(months.get("2025-10").get("2025-10-04").entries.length, 0);
  assert.deepEqual(
    [...months.get("2026-12").keys()],
    ["2026-12-02", "2026-12-15"],
  );
  const away = months.get("2026-12").get("2026-12-02");
  assert.equal(away.replay, "");
  assert.equal(away.photos.length, 0);
  assert.equal(
    months.get("2026-11").get("2026-11-30").photos[0].photo.id,
    "park",
  );
  const december = months.get("2026-12").get("2026-12-15");
  assert.equal(december.entries.at(-1).id, "unconfirmed");
  assert.equal(december.photos.length, 0);
  assert.equal(journalGrid("2028-02").at(-1), "2028-02-29");
  assert.deepEqual(journalGrid("2026-12").slice(0, 3), [
    null,
    null,
    "2026-12-01",
  ]);
});

test("routine windows exclude partial days and uncertain observations and only count one precise log per date", () => {
  const events = [];
  for (let i = 0; i < 14; i++) {
    const a = t - day * i + (i >= 7 ? 1800000 : 0);
    events.push(
      log("late" + i, a + 15 * 60000),
      log("first" + i, a),
      log("dinner" + i, a + 12 * 3600000),
      log("last" + i, a + 15 * 3600000),
    );
    for (const reason of [
      { pending: true },
      { historical: true },
      { deletedAt: now },
      { time_precision: "approx" },
      { time_precision: "date" },
      { loggedBy: "" },
      { source: "import" },
      { provenance: { uncertainType: true } },
      { tags: ["_diagnostic"] },
      { analysisExcluded: true },
    ])
      events.push(log("skip", a - 60000, reason));
  }
  const { morning, evening } = routineTimes(events, "pee", 7, now);
  assert.equal(morning.count, 6);
  assert.equal(morning.previous, 450);
  assert.equal(morning.median, 420);
  assert.equal(morning.change, -30);
  assert.equal(evening.median, 22 * 60);
  assert.equal(evening.rows.at(-2).id, "last1");
  assert.equal(routineTimes(events, "pee", 7, now + 3600000).morning.count, 7);
  const meals = events.map((e) => ({ ...e, type: "meal" }));
  assert.equal(
    routineTimes(meals, "meal", 7, now).evening.rows.at(-2).id,
    "dinner1",
  );
  assert.equal(
    monthlyTimes(events, "pee", now).get("2026-12").morning.rows.length,
    13,
  );
  assert.equal(routineTimes(events, "pee", 90, now).morning.median, null);
  assert.equal(routineTimes(events, "meal", 7, now).morning.change, null);
});

test("finished months with comparable coverage come first, and a sparse month has no invented time", () => {
  const month = (m, n) =>
    Array.from({ length: n }, (_, i) =>
      log(
        String(m) + i,
        Date.parse(`2026-${m}-${String(i + 1).padStart(2, "0")}T17:00Z`),
      ),
    );
  const rows = [...month(10, 20), ...month(11, 19), ...month(12, 4)];
  const keys = ["2026-12", "2026-11", "2026-10"];
  assert.deepEqual(comparisonDefault(rows, keys, now), {
    a: "2026-10",
    b: "2026-11",
  });
  assert.equal(
    monthlyTimes(rows, "pee", now).get("2026-12").morning.median,
    null,
  );
  assert.equal(
    monthlyTimes(rows, "pee", now).get("2026-11").morning.median,
    540,
  );
  const fall = monthlyTimes(
    [log("dst", Date.parse("2026-11-01T15:23Z"))],
    "pee",
    now,
  );
  assert.equal(fall.get("2026-11").morning.rows[0].minute, 443);
});
