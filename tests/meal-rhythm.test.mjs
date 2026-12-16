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

test("reconnect checks the 15-minute meal window in both directions and ignores removed or untimed entries", () => {
  for (const delta of [-901, -900, -1, 0, 1, 900, 901]) {
    const doc = migrate({ events: [] });
    applyCommand(doc, create("partner", now + delta * 1000), kim);
    const dinner = create("mine", now, { checkedNearby: [] });
    if (Math.abs(delta) <= 900) {
      assert.throws(() => applyCommand(doc, dinner, brandon), /separate meal/);
      assert.equal(doc.events.length, 1);
      assert.equal(doc.receipts[dinner.operationId], undefined);
      dinner.payload.checkedNearby = [["partner", 1]];
    }
    applyCommand(doc, dinner, brandon);
    assert.equal(doc.events.at(-1).checkedNearby, undefined);
    assert.ok(applyCommand(doc, dinner, brandon).duplicate);
  }
  for (const extra of [
    { deletedAt: now },
    { historical: true },
    { time_precision: "unknown" },
    { time_precision: "day" },
    { loggedBy: "brandon" },
  ]) {
    const doc = migrate({
      events: [{ ...meal(now, "other"), loggedBy: "kim", ...extra }],
    });
    applyCommand(doc, create("mine", now, { checkedNearby: [] }), brandon);
    assert.equal(doc.events.at(-1).id, "mine");
  }
});

test("a separate entry acknowledges only the exact versions shown on that phone", () => {
  const doc = migrate({ events: [] });
  applyCommand(doc, create("partner", now), kim);
  const dinner = create("mine", now, { checkedNearby: [["partner", 1]] });
  applyCommand(
    doc,
    {
      protocol: 4,
      operationId: "edit",
      kind: "edit",
      eventId: "partner",
      expectedRevision: 1,
      payload: { foods: ["Salmon"] },
    },
    kim,
  );
  assert.throws(() => applyCommand(doc, dinner, brandon), /separate meal/);
  dinner.payload.checkedNearby = [["partner", 2]];
  applyCommand(doc, create("another", now + 120000), kim);
  assert.throws(() => applyCommand(doc, dinner, brandon), /separate meal/);
  dinner.payload.checkedNearby.push(["another", 1]);
  applyCommand(doc, dinner, brandon);
  assert.equal(doc.events.length, 3);
});

test("a late medication log checks both caregivers and leaves older clients unchanged", () => {
  for (const author of [kim, brandon]) {
    const doc = migrate({ events: [] });
    const logged = create("other", now - 1000, {
      type: "medication",
      note: "First example",
    });
    applyCommand(doc, logged, author);
    const pending = create("mine", now, {
      type: "medication",
      note: "Second example",
      checkedNearby: [],
    });
    assert.throws(() => applyCommand(doc, pending, brandon), /separate entry/);
    pending.payload.checkedNearby = [["other", 1]];
    applyCommand(doc, pending, brandon);
    assert.equal(doc.events.at(-1).note, "Second example");
    applyCommand(doc, create("legacy", now, { type: "medication" }), brandon);
    assert.equal(doc.events.length, 3);
  }
});
