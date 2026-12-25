// Keep each visible mark linked to precisely the entries that produced
// it. Missing days are slots for navigation, never observations of zero.
import { advanceDay } from "./care-plans.js?v=4.40";
import { timeSummary, quantile } from "./insights.js?v=4.40";
import { activityDay } from "./lifetime.js?v=4.40";
import { logSummary } from "./log-summary.js?v=4.40";

export const activities = {
  poop: "Poop",
  pee: "Pee",
  meal: "Meals",
  nights: "Nights",
  walk: "Walks",
  grooming: "Grooming",
};
function daily(start, days, rows, values, paired = false) {
  const groups = Array.from({ length: days }, (_, i) => ({
    day: advanceDay(start, i, "day"),
    ids: [],
    value: null,
    pee: 0,
    poop: 0,
  }));
  const byDate = new Map(groups.map((group) => [group.day, group]));
  for (const row of rows) {
    const group = byDate.get(activityDay(row));
    if (!group || (values && !values.has(row.id))) continue;
    group.ids.push(row.id);
    if (paired) group[row.type]++;
    if (values) {
      // Longest interval on a date. Concurrent timers must never multiply
      // a day's elapsed time.
      group.value = Math.max(group.value || 0, values.get(row.id));
    } else group.value = group.ids.length;
  }
  return groups;
}
function earlierWindow(d, latest) {
  if (!latest) return null;
  const day = activityDay(latest);
  return (
    [28, 90].find(
      (n) => n > d.days && day >= advanceDay(d.end, 1 - n, "day"),
    ) || null
  );
}
function summarize(series) {
  const filled = series.filter((g) => g.ids.length);
  return {
    bins: series,
    count: filled.reduce((total, bin) => total + bin.ids.length, 0),
    days: filled.length,
    median: quantile(
      filled.map((g) => g.value),
      0.5,
    ),
    ids: filled.flatMap((g) => g.ids),
  };
}

export function recentProfile(d, topic) {
  const type = topic === "nights" ? "slumber" : topic;
  const rows = d.recent.filter((e) => e.type === type);
  const summary = logSummary(rows, d.now);
  const all = summarize(daily(d.start, d.days, rows));
  const latest = d.latest.get(type);
  const timed = d.potty[type] || timeSummary(rows, type);
  const series = {};
  if (type === "walk" || type === "slumber") {
    const valid = new Set(d.night.ids);
    const minutes = new Map(
      type === "slumber"
        ? rows
            .filter((r) => valid.has(r.id))
            .map((r) => [r.id, (r.end_time - r.time) / 60000])
        : summary.walks.rows.map((r) => [r.id, r.minutes]),
    );
    if (minutes.size) {
      series.duration = summarize(daily(d.start, d.days, rows, minutes));
      series.duration.median = quantile([...minutes.values()], 0.5);
    }
  } else if (type !== "grooming" && timed.count) {
    const old = d.pastPotty[type] || timeSummary(d.previous, type);
    series.time = {
      ...timed,
      bins: timed.bins.map((bin) => ({
        ...bin,
        value: bin.ids.length || null,
      })),
      previous: d.sameEra && timed.enough && old.enough ? old : null,
    };
  }
  if (rows.length) series.days = all;
  if (d.potty[type] && rows.length) {
    const bathroom = d.recent.filter(
      (e) => e.type === "pee" || e.type === "poop",
    );
    if (bathroom.length > rows.length)
      series.both = summarize(daily(d.start, d.days, bathroom, null, true));
  }
  const previous = d.previous.filter((e) => e.type === type);
  const before = summarize(daily(d.previousStart, d.days, previous));
  const comparable =
    d.sameEra &&
    Math.min(all.days, before.days) >= Math.max(5, Math.ceil(d.days / 2)) &&
    Math.abs(all.days - before.days) <= Math.ceil(d.days / 5);
  if (comparable && series.days) series.days.previous = before;
  return {
    type,
    topic,
    rows,
    series,
    latest,
    summary,
    all,
    window: rows.length ? null : earlierWindow(d, latest),
    defaultMode: Object.keys(series)[0],
  };
}
