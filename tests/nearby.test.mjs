import test from "node:test";
import assert from "node:assert/strict";
import {
  nearSpot,
  possibleWalk,
  cityYear,
  morningNearby,
} from "../public/nearby.js";
import { wrapped } from "../public/wrapped.js";
import { createCityLookup } from "../public/places.js";

const now = Date.parse("2026-12-08T18:30:00-08:00");
const point = (minutes, lat = 37.77, extra = {}) => {
  const time = now - minutes * 60000;
  return {
    id: String(minutes),
    time,
    type: "pee",
    placePin: { lat, lng: -122.4, capturedAt: time, accuracy: 12 },
    loggedBy: "one",
    source: "manual",
    time_precision: "exact",
    ...extra,
  };
};
test("nearby looks back from the entry and counts same-kind pins once per SF day", () => {
  const anchor = point(10);
  const rows = [
    anchor,
    point(9),
    point(20, 37.7706),
    point(60, 37.77, { loggedBy: "two" }),
    point(1440),
    point(29 * 1440),
    point(80, 37.772),
    point(81, 37.77, { type: "poop" }),
  ];
  for (const extra of [
    { placePin: null },
    { source: "import" },
    { time_precision: "approx" },
    { retroactive: true },
    { historical: true },
    { analysisExcluded: true },
    { deletedAt: now },
    { tags: ["_diagnostic"] },
    { placePin: { ...point(70).placePin, accuracy: 51 } },
    { placePin: point(50).placePin },
  ]) {
    rows.push(point(70, 37.77, extra));
    assert.equal(nearSpot(rows, point(30, 37.77, extra), now), null);
  }
  const result = nearSpot(rows.reverse(), anchor, now);
  assert.equal(result.days, 2);
  assert.deepEqual(
    result.rows.map((e) => e.id),
    ["20", "60", "1440"],
  );
});
test("a plausible pair only suggests a walk for the same caregiver with fresh, coherent logs", () => {
  const anchor = point(1),
    previous = point(13, 37.774, { type: "poop" });
  const pair = [previous, anchor];
  const snapshot = structuredClone(pair);
  assert.equal(possibleWalk(pair, anchor, "one", now).meters, 440);
  assert.deepEqual(pair, snapshot);
  const old = point(1500, 37.77, { type: "walk", historical: true });
  assert.equal(possibleWalk([...pair, old], anchor, "one", now).meters, 440);
  assert.equal(
    possibleWalk(
      [...pair, { ...old, end_time: anchor.time }],
      anchor,
      "one",
      now,
    ),
    null,
  );
  assert.equal(possibleWalk(pair, anchor, "two", now), null);
  assert.equal(possibleWalk(pair, anchor, "one", now + 65 * 60000), null);
  for (const other of [
    point(2, 37.774),
    point(12, 37.771),
    point(9, 37.79),
    point(49, 37.774),
    { ...previous, placePin: null },
    { ...previous, loggedBy: "two" },
    { ...previous, time_precision: "approx" },
    { ...previous, deletedAt: now },
  ]) {
    assert.equal(possibleWalk([other, anchor], anchor, "one", now), null);
  }
  for (const blocker of [
    point(8, 37.77, { type: "meal" }),
    point(23, 37.77, { type: "walk", end_time: now - 60000 }),
    point(22, 37.77, { type: "walk" }),
    point(8, 37.77, { type: "travel" }),
  ]) {
    assert.equal(possibleWalk([...pair, blocker], anchor, "one", now), null);
  }
});
test("year groups cities by unique recorded days with source replays, honoring removals and year boundaries", () => {
  const cities = createCityLookup([
    ["a", "West", 37.77, -122.4, "US", "CA"],
    ["b", "North", 39, -122.4, "US", "CA"],
    ["c", "South", 36, -122.4, "US", "CA"],
  ]);
  const events = [
    point(2),
    point(3),
    point(1440),
    point(6, 39),
    point(8000, 36),
    point(10, 28),
    point(11, 36, { analysisExcluded: true }),
    point(12, 39, { deletedAt: now }),
    point(17, 39, { placePin: null, coords: { lat: 39, lng: -122.4 } }),
    point(22, 39, { placePin: { ...point(22, 39).placePin, accuracy: 1200 } }),
    point(1440 * 370, 39),
    point(-2, 39),
  ];
  const year = cityYear(wrapped(events, now, "2026").days, cities);
  assert.equal(year.count, 3);
  assert.equal(year.days, 3);
  assert.deepEqual(
    year.highlights.map((h) => h.name),
    ["West, CA", "South, CA", "North, CA"],
  );
  assert.deepEqual(
    year.highlights.map((h) => h.id),
    ["1440", "8000", "6"],
  );
  assert.deepEqual(
    year.highlights.map((h) => h.count),
    [2, 1, 1],
  );
  assert.deepEqual(year.highlights[0].months, [12]);
  assert.equal(year.highlights[1].km, 197);
  assert.ok(!JSON.stringify(year).includes("122.4"));
  assert.equal(cityYear(wrapped(events, now, "2025").days, cities), null);
  assert.equal(
    cityYear(wrapped(events, now, "2026").days, () => null),
    null,
  );
});

// 7:30 AM Pacific on December 8. The first pee is the only anchor per day.
const todayPee = point(660);
const atMorning = (day, offset = 0, more = {}) =>
  point(660 + 1440 * day - offset, 37.77, more);
const morningSeries = () => [
  todayPee,
  ...[5, 6, 10, 15, 20, 21, null].flatMap((gap, i) => [
    atMorning(i + 1),
    atMorning(i + 1, 2),
    ...(gap ? [atMorning(i + 1, gap, { type: "poop", placePin: null })] : []),
  ]),
];
test("Today's comparison uses first logs near this pin, excludes today and requires seven mornings", () => {
  const events = morningSeries();
  const t = todayPee.time;
  const extra = [
    atMorning(29),
    atMorning(8, 0, { placePin: null }),
    atMorning(8, 3),
    atMorning(9, 0, { placePin: point(660 + 9 * 1440, 38).placePin }),
    atMorning(10, 0, { time_precision: "approx" }),
    atMorning(11, 0, { deletedAt: t }),
    atMorning(12),
    atMorning(12, 0, { id: "tie" }),
    atMorning(1, 11, { type: "poop" }),
    atMorning(7, 4, { type: "poop", tags: ["_diagnostic"] }),
    atMorning(6, 5, { type: "poop", time_precision: "approx" }),
  ];
  const result = morningNearby([...extra, ...events], todayPee, t);
  assert.equal(result.records.length, 7);
  assert.equal(result.hits, 5);
  assert.deepEqual(
    result.bins.map((group) => group.length),
    [1, 2, 1, 1],
  );
  assert.deepEqual(
    morningNearby([...events, ...extra].reverse(), todayPee, t),
    result,
  );
  assert.equal(morningNearby(events.slice(0, -2), todayPee, t), null);
  assert.equal(morningNearby(events, todayPee, t + 20 * 60000), null);
  assert.equal(
    morningNearby(
      [...events, atMorning(0, -10, { placePin: null })],
      todayPee,
      t,
    ),
    null,
  );
  assert.equal(
    morningNearby(
      [...events, atMorning(0, 1, { type: "poop" })],
      todayPee,
      t + 60000,
    ),
    null,
  );
  assert.equal(
    morningNearby(
      events.filter((e) => e.type === "pee"),
      todayPee,
      t,
    ),
    null,
  );
});
test("Wrapped recognizes a recurring spot without city data and never exports its coordinates", () => {
  const sample = morningSeries();
  const other = Array.from({ length: 4 }, (_, i) =>
    point(660 + 1440 * (10 + i), 39),
  );
  const events = [...sample, ...other, atMorning(366)];
  const recap = wrapped(events, todayPee.time + 30000, "2026");
  assert.equal(recap.spot.total, 11);
  assert.equal(recap.spot.records.length, 7);
  assert.equal(recap.spot.hits, 5);
  assert.ok(recap.chapters.includes("spot"));
  assert.equal(JSON.stringify(recap.spot).includes("122.4"), false);
  assert.deepEqual(
    recap.spot,
    wrapped([...events].reverse(), todayPee.time + 30000, "2026").spot,
  );
  assert.equal(wrapped(events, now, "2025").spot, null);
  assert.equal(wrapped(events, now, "2026").spot.total, 12);
  const tie = [
    ...events,
    ...[14, 15, 16].map((i) => point(660 + 1440 * i, 39)),
  ];
  assert.equal(wrapped(tie, todayPee.time + 30000, "2026").spot, null);
});
