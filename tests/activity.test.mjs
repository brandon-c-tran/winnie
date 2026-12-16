import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import {
  activityExport,
  createActivityStore,
  summarize,
  screenLayout,
  cleanRows,
} from "../public/activity.js";
import { advanceDay } from "../public/care-plans.js";
const session = {
  home: "secret household",
  person: "person A",
  code: "never-include",
};
const today = "2026-01-03";
const day = (n) => advanceDay(today, -n, "day");
const row = (n, counts, layout = "phone", release = "4.34") => ({
  day: day(n),
  release,
  layout,
  counts,
});
test("activity isolates profiles and concurrent tabs atomically count only permitted fields", async () => {
  const factory = new IDBFactory(),
    a = createActivityStore(factory, session),
    b = createActivityStore(factory, session);
  a.record(today, "4.34", "phone", "created", "pee", "never-include", {
    note: "never-include",
  });
  b.record(today, "4.34", "phone", "created", "meal");
  b.record(today, "4.34", "never-include", "created");
  a.record(today, "never-include", "phone", "created");
  await Promise.all([a.read(today), b.read(today)]);
  const data = await a.read(today);
  assert.equal(data.available, true);
  assert.deepEqual(data.rows, [row(0, { created: 2, pee: 1, meal: 1 })]);
  for (const other of [
    { ...session, person: "B" },
    { ...session, home: "another home" },
  ]) {
    const c = createActivityStore(factory, other);
    assert.deepEqual((await c.read(today)).rows, []);
    await c.close();
  }
  await b.clear();
  assert.deepEqual((await a.read(today)).rows, []);
  await a.close();
  await b.close();
});
test("rolling retention removes old days from storage and survives reload", async () => {
  const db = new IDBFactory();
  const a = createActivityStore(db, session);
  for (const d of [180, 179, 1, 0])
    a.record(day(d), "4.34", "book", "interaction");
  await a.close();
  const b = createActivityStore(db, session);
  assert.deepEqual(
    (await b.read(today)).rows.map((r) => r.day),
    [day(179), day(1), day(0)],
  );
  assert.equal((await b.read(day(-180))).rows.length, 0);
  assert.equal((await b.read(today)).rows.length, 0);
  await b.close();
});
test("reports count days once across versions and rotations and never compare incomplete histories", () => {
  const rows = [
    row(13, { interaction: 1, created: 2, open_insights: 2 }),
    row(7, { interaction: 1, created: 1 }),
    row(6, { interaction: 1, created: 4, open_insights: 2 }),
    row(6, { created: 2, open_insights: 1 }, "book", "4.35"),
    row(5, { sync_failure: 1 }),
    row(0, { session: 1 }),
  ];
  const report = summarize(rows, today, 7);
  assert.equal(report.current.totals.created, 6);
  assert.equal(report.current.active, 2);
  assert.equal(report.current.days.open_insights, 1);
  assert.equal(report.current.layouts.book.created, 2);
  assert.equal(report.current.versions["4.35"].created, 2);
  assert.equal(report.current.series[0].saves, 6);
  assert.equal(report.previous.totals.created, 3);
  assert.equal(report.previous.end, day(7));
  assert.equal(summarize(rows, today, 28).previous, null);
  assert.equal(summarize([], today, 90).since, null);
  assert.deepEqual(
    [
      [390, 844],
      [812, 375],
      [568, 320],
      [720, 540],
      [951, 669],
      [669, 951],
    ].map(([w, h]) => screenLayout(w, h)),
    ["phone", "landscape", "landscape", "book", "book", "upright"],
  );
});
test("export revalidates stored data, removing coordinates, text, identifiers and spreadsheet formulas", () => {
  const rows = [
    {
      ...row(0, {
        interaction: 2,
        created: "bad",
        secret: 5,
        "=hidden": 6,
        meal: -2,
        walk: Infinity,
      }),
      note: "never-include",
      user: session,
      placePin: { lat: 37.7749 },
    },
    row(0, { session: 1 }, "+hidden"),
    row(0, { session: 1 }, "phone", "=hidden"),
    row(181, { meal: 3 }),
    row(-1, { meal: 4 }),
    null,
  ];
  assert.deepEqual(cleanRows(rows, today), [row(0, { interaction: 2 })]);
  const json = activityExport(rows, today);
  assert.doesNotMatch(
    json,
    /never-include|37\.7749|person A|hidden|secret household/,
  );
  assert.equal(JSON.parse(json).schema, "winnie.activity.v1");
  assert.equal(
    activityExport(rows, today, "csv"),
    "day,release,layout,metric,count\r\n2026-01-03,4.34,phone,interaction,2\r\n",
  );
});
test("a batch preserves repeated taps, read order and clearing across an in-flight write", async () => {
  const store = createActivityStore(new IDBFactory(), session);
  store.record(today, "4.36", "phone", "interaction");
  store.record(today, "4.36", "phone", "open_insights", "interaction");
  const before = store.read(today);
  const cleared = store.clear();
  store.record(today, "4.36", "phone", "journal_day");
  assert.deepEqual((await before).rows[0].counts, {interaction:2,open_insights:1});
  assert.equal(await cleared,true);
  assert.deepEqual((await store.read(today)).rows[0].counts,{journal_day:1});
  await store.close();
});
test("missing activity storage cannot block a save or break the report", async () => {
  const store = createActivityStore(null, session);
  store.record(today, "4.34", "phone", "created");
  assert.deepEqual(await store.read(today), {
    available: false,
    rows: [row(0, { created: 1 })],
  });
  await store.clear();
  assert.deepEqual((await store.read(today)).rows, []);
});
