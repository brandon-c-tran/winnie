import test from "node:test";
import assert from "node:assert/strict";
import { gapLabel, pairedStops, weeklyPairs } from "../public/paired-care.js";

const minute = 60000;
const now = Date.parse("2026-12-10T20:00:00-08:00");
const start = Date.parse("2026-12-10T07:10:00-08:00");
function record(id, type, time, props = {}) {
  return {
    id,
    type,
    time,
    loggedBy: "kim",
    time_precision: "exact",
    source: "manual",
    ...props,
  };
}
const pee = record("p", "pee", start);
const poop = record("q", "poop", start + 7 * minute);

test("only the next stop by the same caregiver counts, regardless of input order", () => {
  const pair = { pee: "p", poop: "q", gap: 7 * minute, meters: null };
  const earlier = record("before", "pee", start - minute);
  const note = record("n", "note", start + minute);
  const photo = record("m", "moment", start + 2 * minute);
  assert.deepEqual(pairedStops([poop, earlier, note, photo, pee], now), [pair]);
  for (const extra of [
    { time: pee.time },
    { time: poop.time },
    { time: start + minute },
  ])
    assert.deepEqual(
      pairedStops([pee, poop, record("extra", "meal", extra.time)], now),
      [],
    );
  for (const change of [
    { time: start - 1 },
    { time: start },
    { time: start + 20 * minute + 1 },
    { loggedBy: "brandon" },
    { loggedBy: null },
    { source: "import" },
    { historical: true },
    { time_precision: "date" },
    { time_precision: "approx" },
    { deletedAt: start },
    { analysisExcluded: true },
    { tags: ["_diagnostic"] },
  ]) {
    assert.deepEqual(pairedStops([pee, { ...poop, ...change }], now), []);
  }
  assert.equal(pairedStops([pee, poop], poop.time - 1).length, 0);
  assert.equal(
    pairedStops([pee, { ...poop, time: start + 20 * minute }], now).length,
    1,
  );
  const midnight = Date.parse("2026-12-10T00:00:00-08:00");
  assert.equal(
    pairedStops(
      [
        { ...pee, time: midnight - minute },
        { ...poop, time: midnight },
      ],
      now,
    ).length,
    0,
  );
  assert.equal(gapLabel(59500), "Under 1 min");
  assert.equal(gapLabel(20 * minute), "20 min");
});

test("show rounded separation only for two fresh accurate fixes beyond uncertainty", () => {
  const a = { lat: 37, lng: -122, accuracy: 10, capturedAt: pee.time };
  const b = { ...a, lat: 37.001, capturedAt: poop.time };
  const measure = (pin, change = {}) =>
    pairedStops(
      [
        { ...pee, placePin: a },
        { ...poop, placePin: pin, ...change },
      ],
      now,
    )[0].meters;
  assert.equal(measure(b), 110);
  for (const other of [
    null,
    { ...b, lat: 38 },
    { ...b, lat: 37.0002 },
    { ...b, accuracy: 55 },
    { ...b, lat: 37.00052, accuracy: 50 },
    { ...b, capturedAt: poop.time + 120001 },
    { ...b, accuracy: -1 },
  ])
    assert.equal(measure(other), null);
  assert.equal(measure(b, { retroactive: true }), null);
});
test("a seven-morning view uses only qualifying first pees, with real gaps across daylight savings", () => {
  const clock = Date.parse("2026-11-03T10:00:00-08:00");
  const pair = (day, id, gap = 5) => {
    const t = Date.parse(day);
    return [
      record("p" + id, "pee", t),
      record("q" + id, "poop", t + gap * minute),
    ];
  };
  const rows = [
    ...pair("2026-10-27T09:00:00-07:00", 0), // outside the week
    ...pair("2026-10-28T03:50:00-07:00", 1),
    ...pair("2026-10-29T12:00:00-07:00", 2),
    ...pair("2026-10-30T04:00:00-07:00", 3, 7),
    ...pair("2026-10-31T09:00:00-07:00", 4, 9),
    record("earlier", "pee", Date.parse("2026-10-31T05:05:00-07:00")),
    ...pair("2026-11-01T08:00:00-08:00", 5, 4),
    ...pair("2026-11-03T11:00:00-08:00", 7), // in the future
  ];
  assert.equal(weeklyPairs(rows, clock), null);
  rows.push(...pair("2026-11-02T09:30:00-08:00", 6, 10));
  const result = weeklyPairs(rows.reverse(), clock);
  assert.equal(result.n, 3);
  assert.equal(result.points[0].day, "2026-10-28");
  assert.equal(result.median, 7 * minute);
  assert.deepEqual(
    result.points.map((p) => p.pair?.pee ?? null),
    [null, null, "p3", null, "p5", "p6", null],
  );
});
