import test from "node:test";
import assert from "node:assert/strict";
import { wrapped, timingComparison, weekRhythm } from "../public/wrapped.js";
import {
  replayDays,
  orderedDay,
  weekOf,
  replayPhoto,
  illustration,
} from "../public/replay.js";

const day = 86400000;
const now = Date.parse("2026-01-20T23:00:00-08:00");
function entry(d, type, minute, extra = {}) {
  return {
    id: `${d}-${type}-${minute}`,
    type,
    time: Date.parse("2026-01-20T00:00:00-08:00") - d * day + minute * 60000,
    ...extra,
  };
}
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).flat();
const morning = (d) => [
  entry(d, "pee", 400),
  entry(d, "poop", 409),
  entry(d, "meal", 445),
];

test("Wrapped counts first morning logs once, ignores ties and never guesses unknown times", () => {
  const events = [
    ...series(10, morning),
    entry(0, "pee", 270),
    entry(0, "pee", 410),
    entry(0, "meal", 230),
    entry(10, "meal", 270),
    ...morning(10),
    entry(11, "meal", 409),
    ...morning(11),
    entry(12, "poop", 410, { time_precision: "approx" }),
    entry(12, "meal", 420),
    entry(12, "pee", 300),
  ];
  const snapshot = structuredClone(events);
  const data = wrapped(events, now);
  assert.deepEqual(events, snapshot);
  assert.equal(data.order.count, 11);
  assert.equal(data.order.matches.length, 10);
  assert.equal(data.order.percent, 91);
  assert.deepEqual(
    data.order.steps.map((s) => s.minute),
    [400, 409, 445],
  );
  assert.deepEqual(wrapped([...events].reverse(), now).order, data.order);
  assert.equal(wrapped(series(9, morning), now).order, null);
  assert.equal(
    wrapped(
      [...series(10, morning), ...series(5, (d) => entry(d, "meal", 350))],
      now,
    ).order,
    null,
  );
});

test("Sparse months, excluded rows and unselected care photos cannot become highlights", () => {
  const events = series(7, (d) => [
    entry(d + 30, "meal", 430 + d),
    entry(d + 60, "meal", 400 + d),
  ]);
  const skip = [
    entry(1, "meal", 360, { analysisExcluded: true }),
    entry(2, "meal", 360, { deletedAt: 123 }),
    entry(3, "meal", 360, { tags: ["_diagnostic"] }),
    entry(-1, "meal", 240),
    entry(5, "meal", NaN),
  ];
  const meal = entry(24, "meal", 340, {
    time_precision: "date",
    photos: [{ id: "care" }, { id: "picked", keepsake: true }],
  });
  const photo = entry(28, "moment", 490, {
    photos: [{ id: "first" }, { id: "second" }],
  });
  const data = wrapped(
    [...events, ...skip, meal, photo, entry(1, "note", 430)],
    now,
  );
  assert.deepEqual(
    data.trends[0].points.map((p) => [p.month, p.minute, p.count]),
    [
      ["2025-11", 403, 7],
      ["2025-12", 433, 7],
    ],
  );
  assert.equal(data.pixels.length, 365);
  assert.equal(data.edition, "2025");
  assert.deepEqual(data.years, ["2026", "2025"]);
  assert.equal(data.keys.length, 16);
  assert.deepEqual(
    data.photos.map((p) => p.photo),
    ["first", "second", "picked"],
  );
  assert.equal(replayPhoto(meal, "care"), "picked");
  assert.equal(replayPhoto(photo, "second"), "second");
  assert.equal(wrapped(skip, now), null);
  assert.deepEqual(wrapped([meal], now).chapters, ["log"]);
  assert.equal(wrapped(events.slice(1), now).trends.length, 0);
});

test("Editions follow calendar years and support leap days, while This week can span New Year", () => {
  const t = Date.parse("2025-01-03T18:00Z");
  const rows = series(8, (d) => ({
    type: "meal",
    id: String(d),
    time: t - d * day,
  }));
  const year = wrapped(rows, t, "2024");
  assert.equal(year.pixels.length, 366);
  assert.equal(year.keys.length, 5);
  assert.equal(year.end, "2024-12-31");
  const partial = wrapped(rows, t, "2025");
  assert.equal(partial.keys.length, 3);
  assert.equal(partial.pixels.length, 3);
  assert.equal(partial.end, "2025-01-03");
  const meals = weekRhythm(rows, t).find((r) => r.type === "meal");
  assert.equal(meals.n, 7);
  assert.equal(meals.minute, 600);
  assert.equal(meals.points[0].day, "2024-12-28");
  assert.equal(
    weekRhythm(rows.slice(0, 2), t).find((r) => r.type === "meal").minute,
    null,
  );
});

test("The timing comparison uses prior days in the same time window, only on a first log", () => {
  const events = series(7, (d) => [
    entry(d + 1, "pee", 480),
    entry(d + 1, "pee", 820 + d),
    entry(d + 1, "pee", 900),
  ]);
  const last = entry(0, "pee", 875);
  const history = [
    ...events,
    last,
    entry(29, "pee", 730),
    entry(12, "pee", 780, { time_precision: "interval" }),
  ];
  assert.deepEqual(timingComparison(history, last, now), {
    period: "afternoon",
    minute: 823,
    count: 7,
  });
  assert.equal(timingComparison(history.slice(3), last, now), null);
  assert.equal(
    timingComparison([...history, entry(0, "pee", 760)], last, now),
    null,
  );
  assert.equal(timingComparison(history, events[0], now), null);
  assert.equal(
    timingComparison(history, { ...last, time_precision: "unknown" }, now),
    null,
  );
});

test("Replay preserves SF dates through DST, orders untimed entries last and never mutates timers", () => {
  const records = [
    {
      id: "unknown",
      type: "meal",
      time: Date.parse("2026-03-08T09:00Z"),
      time_precision: "unknown",
    },
    { id: "nap", type: "nap", time: Date.parse("2026-03-09T06:55Z") },
    { id: "next", type: "walk", time: Date.parse("2026-03-09T07:00Z") },
    { id: "before", type: "pee", time: Date.parse("2026-03-08T07:59Z") },
  ];
  const end = Date.parse("2026-03-09T07:01Z");
  const days = replayDays(records, end);
  const week = weekOf("2026-03-08", "2026-03-09", records, end);
  assert.deepEqual(
    week.slice(-3).map((r) => r.count),
    [1, 2, 1],
  );
  assert.equal(
    weekOf("2026-03-02", "2026-03-09", records, end).at(-1).day,
    "2026-03-02",
  );
  assert.deepEqual(
    orderedDay(days.get("2026-03-08")).map((e) => e.id),
    ["nap", "unknown"],
  );
  assert.equal(illustration(records[1]).sleep, "nap");
  assert.equal(illustration(records[2]).walk, true);
  assert.equal(records[1].end_time, undefined);
});

test("shared days require a named manual log from each caregiver in the same SF day and edition", () => {
  const at = Date.parse("2026-01-03T22:30:00-08:00");
  const row = (id, i, who, extra = {}) => ({
    type: "meal",
    id,
    time: at - i * 86400000,
    loggedBy: who,
    source: "manual",
    ...extra,
  });
  const rows = [0, 1, 2, 3].flatMap((i) => [
    row("a" + i, i, "brandon"),
    row("b" + i, i, "kim", {
      type: "pee",
      time: at - i * 86400000 + 40 * 60000,
    }),
  ]);
  const end = at + 6 * 86400000;
  const more = [
    row("A", -1, "brandon"),
    row("una", -1, null),
    row("pending", -1, "kim", { pending: true }),
    row("deleted", -1, "kim", { deletedAt: end }),
    row("old", -1, "kim", { historical: true }),
    row("excluded", -1, "kim", { analysisExcluded: true }),
    row("other", -1, "kim", { type: "walk" }),
    row("moment", -2, "kim", { type: "moment" }),
    row("bad-kind", -1, "kim", { source: "imported_notes" }),
    row("other-person", -1, "trainer"),
    row("tie", 1, "brandon", { type: "poop" }),
  ];
  const data = wrapped([...rows, ...more], end, "2026");
  assert.ok(data.chapters.includes("together"));
  assert.equal(data.together.named, 4);
  assert.deepEqual(
    data.together.days.map((x) => x.day),
    ["2026-01-01", "2026-01-02", "2026-01-03"],
  );
  assert.equal(data.together.days[1].brandon.id, "a1");
  assert.equal(data.together.days[0].kim.id, "b2");
  assert.deepEqual(
    wrapped([...rows, ...more].reverse(), end, "2026").together,
    data.together,
  );
  assert.equal(wrapped(rows, end, "2025").together, null);
  assert.equal(wrapped(rows.slice(2), end, "2026").together, null);
});

test("evening shows first food, first poop and last pee, keeping tonight out of the median", () => {
  const rows = series(7, (d) => [
    ...morning(d),
    entry(d, "pee", 959),
    entry(d, "pee", 966),
    entry(d, "pee", d === 0 ? 1100 : 1260 + d),
    entry(d, "poop", 1075),
    entry(d, "poop", 1111),
    entry(d, "meal", 960 + d),
    entry(d, "meal", 1190),
    entry(d, "pee", 1354, { time_precision: "approx" }),
    entry(d, "pee", 1365, { time_precision: "day" }),
    entry(d, "pee", 1370, { analysisExcluded: true }),
    entry(d, "pee", 1374, { deletedAt: now }),
  ]);
  rows.push(entry(0, "pee", 1399), entry(7, "pee", 1333));
  const before = structuredClone(rows);
  const [pee, poop, meal] = weekRhythm(rows.slice().reverse(), now, "evening");
  assert.equal(pee.points.length, 7);
  assert.equal(pee.points.at(-1).id, "0-pee-1100");
  assert.ok(pee.points.at(-1).live);
  assert.equal(pee.minute, 1264);
  assert.equal(pee.n, 6);
  assert.equal(poop.minute, 1075);
  assert.equal(meal.minute, 964);
  assert.equal(meal.points.at(-1).minute, 960);
  assert.equal(weekRhythm(rows, now)[0].minute, 400);
  assert.deepEqual(rows, before);
  const prior = weekRhythm(rows, entry(0, "meal", 959).time, "evening")[0];
  assert.equal(prior.n, 7);
  assert.ok(prior.points.every((p) => !p.live));
  assert.equal(prior.points.at(-1).id, "1-pee-1261");
  assert.equal(prior.points[0].id, "7-pee-1333");
});
test("today alone never becomes an evening median and evening dates follow SF even across DST", () => {
  const rows = series(3, (d) => entry(d, "pee", 1300));
  const pee = weekRhythm(rows, now, "evening")[0];
  assert.equal(pee.n, 2);
  assert.equal(pee.minute, null);
  const end = Date.parse("2026-11-03T00:15:00-08:00");
  const change = [
    "10-31T21:00:00-07:00",
    "11-01T21:15:00-08:00",
    "11-02T21:30:00-08:00",
  ].map((day, i) => ({
    type: "pee",
    id: "night" + i,
    time: Date.parse("2026-" + day),
  }));
  const nights = weekRhythm(change, end, "evening")[0];
  assert.equal(nights.minute, 1275);
  assert.equal(nights.points.at(-1).day, "2026-11-02");
  assert.equal(nights.points.at(-1).live, false);
  assert.equal(weekRhythm(change, end)[0].n, 0);
});
