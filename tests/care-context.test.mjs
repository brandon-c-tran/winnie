import test from "node:test";
import assert from "node:assert/strict";
import {
  canAdjustTime,
  canUndoLog,
  careStamp,
  careTime,
  foodAge,
  mealContext,
  mealMedLogs,
  nearbyMedLogs,
  recentPhotoTargets,
  samePhotoTarget,
  recentMedLogs,
  partnerLog,
  createRecapPosition,
} from "../public/care-context.js";

const now = Date.parse("2026-12-10T00:04:53-08:00");
const meal = (ago, extras = {}) => ({
  type: "meal",
  loggedBy: "kim",
  time: now - ago * 60000,
  ...extras,
});

test("meal checks look both ways around the selected time and keep a real second meal possible", () => {
  const last = meal(1, { loggedBy: "brandon" }),
    matched = meal(45);
  const history = [meal(60), matched, last, meal(120)];
  assert.deepEqual(mealContext(history, "brandon", meal(30).time, now), {
    last,
    overlap: matched,
  });
  assert.equal(
    mealContext(history, "brandon", meal(57).time, now).overlap,
    history[0],
  );
  assert.equal(mealContext(history, "brandon", now, now).overlap, null);
  assert.equal(mealContext(history, "kim", now, now).overlap, last);
  assert.equal(mealContext(history, null, now, now).overlap, null);
  assert.equal(
    mealContext([matched], "brandon", meal(29).time, now).overlap,
    null,
  );
});
test("removed, future, historical, untimed and unattributed meals don't trigger repeat checks", () => {
  const rows = [
    meal(1, { deletedAt: now }),
    meal(-1),
    meal(2, { type: "pee" }),
    meal(3, { historical: true }),
    meal(4, { time_precision: "unknown" }),
    meal(5, { loggedBy: null }),
  ];
  assert.deepEqual(mealContext(rows, "brandon", now, now), {
    last: rows[3],
    overlap: null,
  });
  assert.deepEqual(mealContext(rows.slice(0, 3), "kim", now, now), {
    last: null,
    overlap: null,
  });
});
test("meal times and food rotation use SF calendar days across midnight and DST", () => {
  assert.equal(foodAge(meal(5).time, now), "yesterday");
  assert.equal(foodAge(null, now), "");
  assert.equal(foodAge(now + 60000, now), "");
  assert.equal(
    foodAge(
      Date.parse("2026-03-08T00:30:00-08:00"),
      Date.parse("2026-03-09T00:01:00-07:00"),
    ),
    "yesterday",
  );
  assert.equal(
    foodAge(
      Date.parse("2026-11-01T00:05:00-07:00"),
      Date.parse("2026-11-01T23:55:00-08:00"),
    ),
    "today",
  );
  assert.deepEqual(careTime(meal(7), now), { day: "Yesterday", time: "11:57 PM" });
  assert.equal(careStamp(meal(7), now), "Yesterday at 11:57 PM");
  const estimate = meal(7, { time_precision: "approx" });
  assert.deepEqual(careTime(estimate, now, true), { day: "Yesterday", time: "About 11:57 PM SF" });
  assert.equal(careStamp(estimate, now, true), "Yesterday at about 11:57 PM SF");
  assert.equal(
    careStamp(meal(1, { time_precision: "approx" }), now, true),
    "About 12:03 AM SF",
  );
  assert.equal(
    careStamp(meal(5, { time_precision: "date" }), now),
    "Yesterday",
  );
});

test("partner updates show only recent recorded care by the other person in occurrence order", () => {
  const row = (ago, extra = {}) =>
    meal(ago, { source: "manual", created: now - 1000, ...extra });
  const early = row(25, { created: now - 25 }),
    later = row(1, { created: now - 1200 });
  const events = [
    early,
    row(24 * 60),
    row(2, { deletedAt: now }),
    row(-2),
    row(12, { historical: true }),
    row(7, { source: "legacy" }),
    row(4, { created: undefined }),
    later,
    row(16, { loggedBy: "brandon" }),
    row(1, { loggedBy: undefined }),
  ];
  assert.deepEqual(partnerLog(events, "brandon", now), [later, early]);
  assert.deepEqual(partnerLog(events, "kim", now), [events[8]]);
  assert.deepEqual(partnerLog(events, null, now), []);
  assert.deepEqual(partnerLog(events, "brandon", now + 25 * 3600000), []);
  assert.equal(events[0], early);
});
test("reading a recap reconciles stale tabs and never consumes a later entry, another home or another reader", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k),
    setItem: (k, v) => map.set(k, v),
  };
  const session = { person: "brandon", home: "one" };
  const a = createRecapPosition(storage, session),
    b = createRecapPosition(storage, session);
  assert.equal(a.read(), 0);
  a.open([{ created: 300, note: "private" }, { created: 210 }]);
  assert.equal(b.read(), 300);
  b.open([{ created: 410 }]);
  a.open([{ created: 310 }]);
  assert.equal(createRecapPosition(storage, session).read(), 410);
  assert.deepEqual([...map.values()], ["410"]);
  for (const changed of [{ home: "two" }, { person: "kim" }]) {
    assert.equal(
      createRecapPosition(storage, { ...session, ...changed }).read(),
      0,
    );
  }
  const local = createRecapPosition(
    {
      getItem() {
        throw Error("blocked");
      },
      setItem() {
        throw Error("blocked");
      },
    },
    session,
  );
  local.open([{ created: 99 }]);
  assert.equal(local.read(), 99);
});

test("quick fixes are for my recent timed manual logs, even when still offline", () => {
  const e = meal(15, { source: "manual", time_precision: "approx" });
  assert.equal(canAdjustTime(e, "kim", now), true);
  assert.equal(
    canAdjustTime({ ...e, pending: true, source: undefined }, "kim", now),
    true,
  );
  assert.equal(canAdjustTime(e, "brandon", now), false);
  for (const change of [
    { source: "import" },
    { time_precision: "date" },
    { time: now + 1 },
    { type: "walk" },
    { deletedAt: now },
    { time: now - 86400000 },
    { historical: true },
  ]) {
    assert.equal(canAdjustTime({ ...e, ...change }, "kim", now), false);
  }
});
test("quick Undo will not discard edits, new attachments or someone else's work", () => {
  const original = meal(0, { id: "a", foods: ["Beef"] });
  const row = { ...original, placePin: {}, revision: 2, editedBy: "kim" };
  assert.equal(canUndoLog(row, original, "kim"), true);
  assert.equal(canUndoLog(row, original, "brandon"), false);
  for (const change of [
    { id: "b" },
    { editedBy: "brandon" },
    { time: now - 5 },
    { note: "Saved" },
    { location: "Park" },
    { foods: ["Chicken"] },
    { photos: [{}] },
    { reactions: { brandon: {} } },
    { recollections: { kim: {} } },
    { tags: ["new"] },
    { deletedAt: now },
  ]) {
    assert.equal(canUndoLog({ ...row, ...change }, original, "kim"), false);
  }
  const poop = { ...original, type: "poop", foods: [] };
  assert.equal(canUndoLog({ ...poop, tags: ["firm"] }, poop, "kim"), true);
});

test("medication history earns a place inside Meal only for repeated recent pairs", () => {
  const pair = (i) => [
    meal(120 + i * 1440, { source: "manual" }),
    meal(118 + i * 1440, { source: "manual", type: "medication" }),
  ];
  const events = [...pair(0), ...pair(1), ...pair(2)];
  const show = (rows) => mealMedLogs(rows, now);
  assert.deepEqual(show(events), [events[1], events[3]]);
  assert.deepEqual(show([...events.slice(0, 4), ...pair(0)]), []);
  assert.deepEqual(mealMedLogs(events, now + 48 * 3600000), []);
  for (const override of [
    { loggedBy: "brandon" },
    { time_precision: "approx" },
    { time_precision: "unknown" },
    { pending: true },
    { deletedAt: now },
    { source: "import" },
    { historical: true },
    { time: events[4].time + 301000 },
  ]) {
    assert.deepEqual(
      show(events.map((e, i) => (i === 5 ? { ...e, ...override } : e))),
      [],
    );
  }
  assert.deepEqual(show([...events.slice(0, 4), ...pair(14)]), []);
  const acrossMidnight = [
    meal(6, { source: "manual" }),
    meal(2, { source: "manual", type: "medication" }),
  ];
  assert.deepEqual(show([...events.slice(2), ...acrossMidnight]), []);
});
test("medication review includes pending records and checks the selected time in either direction", () => {
  const med = (ago, overrides = {}) =>
    meal(ago, { type: "medication", ...overrides });
  const first = med(135),
    pending = med(105, { pending: true }),
    dateOnly = med(125, { time_precision: "day" });
  const list = [
    first,
    pending,
    med(136),
    med(-1),
    med(120, { deletedAt: now }),
    med(120, { historical: true }),
    dateOnly,
    med(3000),
    meal(120),
  ];
  assert.deepEqual(nearbyMedLogs(list, meal(120).time, now), [pending, first]);
  assert.deepEqual(recentMedLogs(list, now), [
    pending,
    dateOnly,
    first,
    list[2],
  ]);
});

test("the quick photo route is limited to my two recent unfilled poop logs", () => {
  const original = {
    id: "a",
    type: "poop",
    time: now - 5 * 60000,
    loggedBy: "brandon",
    source: "manual",
  };
  const pending = {
    ...original,
    id: "b",
    time: now - 60000,
    source: undefined,
    pending: true,
  };
  const older = { ...original, id: "c", time: now - 15 * 60000 };
  const history = [older, original, pending];
  assert.deepEqual(recentPhotoTargets(history, "brandon", now), [
    pending,
    original,
  ]);
  assert.deepEqual(recentPhotoTargets(history, "kim", now), []);
  assert.deepEqual(
    recentPhotoTargets(history, "brandon", now + 12 * 3600000),
    [],
  );
  assert.deepEqual(
    recentPhotoTargets(
      [
        { time: now + 500 },
        { deletedAt: now },
        { historical: true },
        { time_precision: "unknown" },
        { source: "notes" },
        { type: "pee" },
        { photos: [{ id: "ink" }] },
      ].map((change) => ({ ...original, ...change })),
      "brandon",
      now,
    ),
    [],
  );
  assert.ok(
    samePhotoTarget(
      original,
      { ...original, revision: 5, photos: [{ id: "attached" }] },
      ["attached"],
    ),
  );
  for (const change of [
    { deletedAt: now },
    { id: "b" },
    { type: "meal" },
    { time: now },
    { loggedBy: "kim" },
    { photos: [{ id: "other" }] },
  ]) {
    assert.equal(samePhotoTarget(original, { ...original, ...change }), false);
  }
});
