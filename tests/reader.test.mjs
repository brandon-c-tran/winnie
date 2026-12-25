import test from "node:test";
import assert from "node:assert/strict";
import { logSummary, mealName } from "../public/log-summary.js";
import { wrapped } from "../public/wrapped.js";
import { recentProfile, activities } from "../public/recent.js";
import { selectionText } from "../public/recent-chart.js";
import { insightsView } from "../public/insight-view.js";
import { rhythmInsights } from "../public/insights.js";
import { lifetimeInsights, monthProfile } from "../public/life-insights.js";
import { comparePeriods } from "../public/lifetime.js";
import { foodPoopStats } from "../public/pantry.js";
import { album, food, milestones, totals } from "../public/app/year-details.js";

const now = Date.parse("2026-12-24T16:00:00-08:00");
const day = 86400000;
const meal = (n, foods, extra = {}) => ({
  id: "m" + n,
  time: now - n * day,
  type: "meal",
  foods,
  ...extra,
});
const walk = (n, minutes, extra = {}) => {
  const time = now - (n + 1) * day;
  return {
    id: "w" + n,
    type: "walk",
    time,
    end_time: time + minutes * 60000,
    ...extra,
  };
};

test("the meal rotation is per named meal, with stable, escaped titles and no inferred preferences", () => {
  const rows = [
    meal(2, [" duck ", "APPLE", "apple"]),
    meal(4, ["Duck", "Apple"]),
    meal(1, ["<oats>"]),
    meal(5, []),
    meal(6, ["Duck"], { pending: true }),
    meal(3, ["Turkey"], { deletedAt: 1 }),
    meal(8, ["Turkey"], { analysisExcluded: true }),
    meal(7, ["Turkey"], { provenance: { uncertainType: true } }),
    meal(-1, ["Tomorrow"]),
    meal(12, ["Ignored"], { tags: ["_diagnostic"] }),
  ];
  const data = wrapped(Object.freeze(rows), now);
  assert.equal(mealName(rows[0]).toLowerCase(), "apple + duck");
  assert.equal(data.summary.named, 4);
  assert.deepEqual(
    data.summary.foods[0].rows.map((r) => r.id),
    ["m4", "m2"],
  );
  assert.equal(data.summary.foods.length, 3);
  const html = food(data, 0);
  assert.doesNotMatch(html, /<oats>|favorite/i);
  assert.match(html, /&lt;oats&gt;/);
  assert.match(html, /data-event="m2"/);
  assert.match(totals(data), /data-replay-day="2026-12-23"/);
});

test("only completed timed walks contribute to elapsed time and their IDs survive aggregation", () => {
  const rows = [
    walk(0, 20),
    walk(1, 60),
    walk(2, 30),
    walk(3, 40),
    walk(4, 50, { pending: true }),
    walk(5, 0),
    walk(6, -1),
    walk(7, 24 * 60 + 1),
    walk(8, 60, { time_precision: "approx" }),
    walk(9, 60, { time_precision: "date" }),
    walk(10, 60, { end_time: null }),
    walk(11, 60, { end_time: now + 1 }),
  ];
  const summary = logSummary(rows, now);
  assert.equal(summary.walks.median, 35);
  assert.equal(summary.walks.longest.id, "w1");
  assert.equal(summary.walks.duration, 150);
  assert.equal(summary.walks.rows.length, 4);
  assert.ok(wrapped(rows, now).chapters.includes("walks"));
  const profile = recentProfile(rhythmInsights(rows, 28, now), "walk");
  assert.equal(profile.series.duration.count, 4);
  assert.equal(profile.series.duration.days, 4);
  assert.equal(profile.series.days.count, 12);
  assert.deepEqual(profile.series.duration.ids, ["w3", "w2", "w1", "w0"]);
  assert.equal(profile.series.duration.bins.at(-1).value, null);
});

test("a year orders memories chronologically, deduplicates photos, and keeps care evidence private", () => {
  const rows = [
    {
      id: "a",
      type: "moment",
      time: now - day,
      note: "Nice <hat>",
      photos: [{ id: "p1" }, { id: "p2" }],
    },
    {
      id: "b",
      type: "poop",
      time: now - 4 * day,
      photos: [{ id: "private" }, { id: "p0", keepsake: true }],
    },
    {
      id: "c",
      type: "moment",
      time: now - day * 2,
      photos: [
        { id: "p1" },
        { id: "later", metadata: { capturedAt: now + day } },
      ],
    },
    {
      id: "d",
      type: "note",
      time: now - 2 * day,
      milestone: "A <milestone>",
      note: "secret & safe",
    },
  ];
  const data = wrapped(rows, now);
  assert.deepEqual(
    data.photos.map((p) => p.photo),
    ["p0", "p1", "p2"],
  );
  assert.deepEqual(data.chapters, ["album", "milestones", "log"]);
  assert.doesNotMatch(album(data, 1), /private|<hat>|later/);
  assert.match(album(data, 1), /data-frame-photo="p2"/);
  assert.match(milestones(data, 0), /A &lt;milestone&gt;/);
  assert.match(milestones(data, 0), /secret &amp; safe/);
  assert.equal(data.months[0].entries, 4);
  assert.equal(data.months[0].days.length, 3);
});

test("sparse activities have usable fallback paths without invented times, peaks or zero days", () => {
  for (const topic of Object.keys(activities)) {
    const empty = insightsView(rhythmInsights([], 7, now), topic);
    assert.match(empty, /0 entries in his history/);
    assert.doesNotMatch(
      empty,
      /NaN|Infinity|null|undefined|Most logged time|Noon/,
    );
    assert.equal((empty.match(/<article/g) || []).length, 1);
  }
  const rows = [meal(15, ["Beef"], { time_precision: "date" })];
  const small = rhythmInsights(rows, 7, now);
  assert.match(insightsView(small, "meal"), /Show 28 days/);
  const full = rhythmInsights(rows, 28, now);
  const p = recentProfile(full, "meal");
  assert.equal(p.defaultMode, "days");
  assert.equal(p.all.days, 1);
  assert.equal(p.all.bins.filter((b) => b.value === null).length, 27);
  assert.match(insightsView(full, "meal"), /Beef/);
  assert.doesNotMatch(insightsView(full, "meal"), /Most logged time/);
});

test("only the selected time bin, matched pair or original activity is included in sources", () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    meal(i + 1, ["Chicken", "Chicken", "Peas"]),
  );
  rows.push(
    { ...meal(22, ["Fish"]), time: now - 22 * day - 3600000 },
    { ...meal(0, []), time_precision: "unknown" },
  );
  rows.push({
    id: "tag",
    time: rows[0].time + 60000,
    type: "poop",
    tags: ["firm"],
  });
  const d = rhythmInsights(rows, 28, now);
  const p = recentProfile(d, "meal");
  assert.equal(p.series.time.bins[8].ids.length, 20);
  assert.equal(p.series.time.bins[7].ids.length, 1);
  assert.equal(p.series.days.count, 22);
  assert.equal(p.series.time.count, 21);
  assert.equal(p.series.time.concentrated, true);
  assert.equal(selectionText("time", p.series.time, 8).detail, "20 logs (95%)");
  assert.equal(selectionText("time", p.series.time, 1).detail, "No logs");
  const both = recentProfile(
    rhythmInsights(
      [...rows, { id: "p", type: "pee", time: now - day }],
      28,
      now,
    ),
    "poop",
  );
  assert.equal(both.series.both.count, 2);
  assert.equal(both.series.both.days, 1);
  const quality = foodPoopStats(rows, { sources: true });
  assert.equal(quality.length, 2);
  for (const food of quality)
    assert.deepEqual(food.pairs, [{ ids: ["m1", "tag"], gap: 1 }]);
});

test("the month inspector separates original dates, elapsed durations and unobserved months", () => {
  const time = Date.parse("2026-12-01T00:20:00-06:00");
  const d = lifetimeInsights(
    [{ id: "m", type: "meal", time, timezone: "America/Chicago" }],
    time,
  );
  assert.equal(d.months.at(-1).month, "2026-12");
  const month = monthProfile(d.months, "meal", time);
  assert.deepEqual(month.points.at(-1).values[0], {
    sample: 1,
    value: 1,
    ids: ["m"],
  });
  assert.equal(month.points.at(-2).values[0].value, null);
  const all = lifetimeInsights(
    [walk(1, 60), walk(3, 30), { ...walk(2, 480), type: "slumber" }],
    now,
  );
  assert.equal(
    monthProfile(all.months, "walk", now).points.at(-1).values[0].value,
    45,
  );
  assert.equal(
    monthProfile(all.months, "sleep", now).points.at(-1).values[0].value,
    480,
  );
});

test("care-day comparisons link zeros only to dates with other care and avoid sparse conclusions", () => {
  const rows = [...Array(16)].flatMap((_, i) =>
    ["11", "12"].flatMap((m) => {
      const time = Date.parse(
        "2026-" + m + "-" + String(i + 1).padStart(2, "0") + "T12:00:00-08:00",
      );
      return [
        { id: "meal" + m + i, type: "meal", time },
        ...(m === "11" || i < 4
          ? [{ id: "pee" + m + i, type: "pee", time: time + 60000 }]
          : []),
      ];
    }),
  );
  const result = comparePeriods(rows, "2026-11", "2026-12", "pee", now);
  assert.equal(result.a.days, 16);
  assert.equal(result.a.loggedDays, 16);
  assert.equal(result.b.loggedDays, 4);
  assert.equal(result.b.frequencies.get(0).days.length, 12);
  assert.equal(result.b.frequencies.get(1).ids.length, 4);
  assert.ok(
    result.b.frequencies.get(0).ids.every((id) => id.startsWith("meal12")),
  );
  assert.equal(result.comparable, false);
  assert.equal(result.change, null);
});
