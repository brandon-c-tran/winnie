import test from "node:test";
import assert from "node:assert/strict";
import { dayWindow, openTimer, overdue } from "../public/care-state.js";
import { localParts, rhythmInsights } from "../public/insights.js";

test("San Francisco day strip spans both clock changes and labels local hours", () => {
  for (const [day, hours] of [
    ["2026-03-08", 23],
    ["2026-11-01", 25],
    ["2026-12-31", 24],
  ]) {
    const { start, end, percent, marks } = dayWindow(day);
    assert.deepEqual(localParts(start), { day, minute: 0 });
    assert.equal(localParts(end - 1).day, day);
    assert.notEqual(localParts(end).day, day);
    assert.equal(end - start, hours * 3600000);
    assert.equal(percent(start - 1), 0);
    assert.equal(percent(end + 1), 100);
    for (let i = 1; i <= 3; i++) {
      const mark = start + Math.round((marks[i] * (end - start)) / 100);
      assert.equal(localParts(mark).minute, i * 360);
    }
  }
});

test("open timers ignore historical, removed, finished and future records", () => {
  const now = Date.parse("2026-12-12T12:00-08:00");
  const walk = { type: "walk", time: now - 36 * 3600000 };
  const nap = { type: "nap", time: now - 60000 };
  const events = [
    { ...walk, time: now + 1 },
    { ...nap, historical: true },
    { ...nap, deletedAt: now },
    { ...walk, end_time: now },
    nap,
    walk,
  ];
  assert.equal(openTimer(events, "walk", now), walk);
  assert.equal(openTimer(events, "sleep", now), nap);
  assert.equal(overdue(walk, now), true);
  assert.equal(overdue(walk, now - 1), false);
  assert.equal(overdue(nap, now), false);
  assert.equal(overdue({ ...walk, end_time: now }, now), false);
});

test("the activity and food panels share one SF period and the same exclusions", () => {
  const now = Date.parse("2026-03-14T12:30-07:00");
  const meal = { type: "meal", time: Date.parse("2026-03-08T00:00-08:00") };
  const events = [
    { ...meal, time: meal.time - 1 },
    meal,
    { ...meal, time: now + 1 },
    { ...meal, analysisExcluded: true },
    { ...meal, tags: ["_diagnostic"] },
  ];
  const summary = rhythmInsights(events, 7, now);
  assert.deepEqual(summary.recent, [meal]);
  assert.equal(summary.activeDays, 1);
});
