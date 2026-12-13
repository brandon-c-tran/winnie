import test from "node:test";
import assert from "node:assert/strict";
import { mealRhythm } from "../public/meal-rhythm.js";
import { migrate, applyCommand } from "../netlify/lib/core.mjs";
const hour = 3600000,
  day = 24 * hour,
  now = Date.parse("2026-12-05T17:30:00-08:00");
const meal = (time, id, food = "Chicken") => ({
  time,
  id,
  foods: [food],
  type: "meal",
  loggedBy: "kim",
  source: "manual",
  time_precision: "exact",
});
const morning = meal(now - 10 * hour, "breakfast");
const week = Array.from({ length: 7 }, (_, i) => [
  meal(now - (i + 1) * day - 10 * hour, "a" + i),
  meal(now - (i + 1) * day, "b" + i),
]).flat();
const events = [...week, morning];

test("seven complete days give one first meal per SF period, regardless of ordering", () => {
  const copy = structuredClone(events);
  const r = mealRhythm([...events, meal(week[0].time + hour, "extra")], now);
  assert.equal(r.morning.median, 450);
  assert.equal(r.later.median, 1050);
  assert.equal(r.morning.rows.length, 7);
  assert.equal(r.today.length, 1);
  assert.equal(r.repeat.id, morning.id);
  assert.equal(r.repeat.food, "Chicken");
  assert.deepEqual(
    mealRhythm([...events].reverse(), now),
    mealRhythm(events, now),
  );
  assert.deepEqual(events, copy);
  assert.equal(mealRhythm(events.slice(2), now).repeat, null);
  assert.equal(mealRhythm(events, now - 3 * hour).repeat, null);
  assert.equal(mealRhythm(events, now + hour).repeat, null);
});

test("a repeat is never offered for ambiguous, removed, pending, hidden or infrequently repeated food", () => {
  for (const update of [
    { foods: [] },
    { foods: ["Chicken", "Duck"] },
    { foods: ["A long name that cannot fit"] },
    { time_precision: "approx" },
    { time_precision: "unknown" },
    { historical: true },
    { analysisExcluded: true },
    { loggedBy: undefined },
    { pending: true },
    { source: "import" },
  ]) {
    assert.equal(
      mealRhythm([...week, { ...morning, ...update }], now).repeat,
      null,
    );
  }
  assert.equal(mealRhythm(events, now, [" CHICKEN "]).repeat, null);
  assert.equal(
    mealRhythm(
      events.map((m, i) => ({ ...m, foods: [i % 2 ? "Chicken" : "Duck"] })),
      now,
    ).repeat,
    null,
  );
  assert.equal(
    mealRhythm([...events, meal(now - hour, "recent")], now).repeat,
    null,
  );
  assert.equal(
    mealRhythm([...events, meal(now - 5 * hour, "noon")], now).repeat,
    null,
  );
  assert.equal(
    mealRhythm(
      [...events, { ...meal(now - hour, "removed"), deletedAt: now }],
      now,
    ).repeat.id,
    morning.id,
  );
  assert.equal(
    mealRhythm(
      events.map((m) => ({ ...m, historical: true })),
      now,
    ).morning,
    null,
  );
});

test("timing uses SF calendar dates on each side of the November clock change", () => {
  const today = Date.parse("2026-11-05T07:30:00-08:00");
  const rows = [];
  for (const d of [
    "10-28",
    "10-29",
    "10-30",
    "10-31",
    "11-01",
    "11-02",
    "11-03",
    "11-04",
  ]) {
    const offset = d.startsWith("10") ? "-07:00" : "-08:00";
    for (const t of ["07:30", "17:30"])
      rows.push(
        meal(Date.parse("2026-" + d + "T" + t + ":00" + offset), d + t),
      );
  }
  const r = mealRhythm(rows, today);
  assert.equal(r.morning.median, 450);
  assert.equal(r.morning.rows.length, 8);
  assert.equal(r.repeat.id, "11-0417:30");
});
const create = (id, time, extra = {}) => ({
  protocol: 4,
  operationId: "op-" + id,
  kind: "create",
  eventId: id,
  payload: { time, type: "meal", foods: ["Chicken"], ...extra },
});
const brandon = { id: "a", person: "brandon" },
  kim = { id: "b", person: "kim" };
test("two shortcuts based on the same meal cannot silently commit twice", () => {
  const doc = migrate({ events: [] });
  applyCommand(doc, create("breakfast", morning.time), kim);
  const dinner = create("dinner", now, { repeatOf: "breakfast" });
  applyCommand(doc, dinner, brandon);
  assert.equal(doc.events.at(-1).repeatOf, undefined);
  assert.ok(applyCommand(doc, dinner, brandon).duplicate);
  assert.throws(
    () =>
      applyCommand(
        doc,
        create("second", now + 10, { repeatOf: "breakfast" }),
        kim,
      ),
    /last meal/,
  );
  assert.equal(doc.events.length, 2);
  applyCommand(doc, create("intentional", now + 10), kim);
  assert.equal(doc.events.length, 3);
});
test("a change to the last food blocks a stale shortcut without losing the original log", () => {
  const doc = migrate({ events: [] });
  applyCommand(
    doc,
    create("breakfast", morning.time, { foods: ["Salmon"] }),
    kim,
  );
  assert.throws(
    () =>
      applyCommand(
        doc,
        create("dinner", now, { repeatOf: "breakfast" }),
        brandon,
      ),
    /last meal/,
  );
  assert.equal(doc.events.length, 1);
});
