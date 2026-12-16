import { localParts, quantile } from "./insights.js?v=4.38";
import { advanceDay } from "./care-plans.js?v=4.38";
import { usable, recordDay, comparePeriods } from "./lifetime.js?v=4.38";

// Each date contributes at most one mark per window. Count completed
// windows only. Neither estimated clocks nor missing days move the median.
function windows(events, type, now, priorStart = "", localMonths = false) {
  const today = localParts(now);
  const history = { morning: new Map(), evening: new Map() };
  const last = type === "pee";
  for (const e of events) {
    if (
      e.type !== type ||
      e.source !== "manual" ||
      !["brandon", "kim"].includes(e.loggedBy) ||
      e.historical ||
      e.pending ||
      !usable(e) ||
      e.provenance?.uncertainType ||
      !Number.isFinite(e.time) ||
      e.time > now ||
      ![null, undefined, "minute", "exact"].includes(e.time_precision)
    )
      continue;
    const { day, minute } = localParts(e.time);
    if (day < priorStart || (localMonths && recordDay(e) !== day)) continue;
    const part =
      minute >= 240 && minute < 720
        ? "morning"
        : minute >= 960
          ? "evening"
          : "";
    if (
      !part ||
      (day === today.day && (part === "evening" || today.minute < 720))
    )
      continue;
    const slot = history[part],
      before = slot.get(day);
    if (
      !before ||
      (part === "evening" && last ? before.time < e.time : before.time > e.time)
    )
      slot.set(day, {
        day,
        minute,
        time: e.time,
        id: e.id,
        who: e.loggedBy,
        foods: e.foods,
      });
  }
  return history;
}

export function routineTimes(events, type, days, now = Date.now()) {
  const today = localParts(now);
  const start = advanceDay(today.day, 1 - days, "day");
  const priorStart = advanceDay(start, -days, "day");
  const history = windows(events, type, now, priorStart);
  const dates = Array.from({ length: days }, (_, i) =>
    advanceDay(start, i, "day"),
  );
  const minimum = Math.max(3, Math.ceil(days / 4));
  function series(part) {
    const rows = dates.map((day) => history[part].get(day) || { day });
    const times = rows.filter((r) => r.id).map((r) => r.minute);
    const prior = [...history[part].values()]
      .filter((r) => r.day < start)
      .map((r) => r.minute);
    const enough = times.length >= minimum;
    const median = enough ? Math.round(quantile(times, 0.5)) : null;
    const comparable =
      enough &&
      prior.length >= minimum &&
      Math.min(prior.length, times.length) >=
        Math.max(prior.length, times.length) * 0.7;
    const previous = comparable ? Math.round(quantile(prior, 0.5)) : null;
    return {
      part,
      rows,
      minimum,
      count: times.length,
      priorCount: prior.length,
      median,
      previous,
      change: comparable ? median - previous : null,
      low: enough ? Math.round(quantile(times, 0.25)) : null,
      high: enough ? Math.round(quantile(times, 0.75)) : null,
    };
  }
  return { morning: series("morning"), evening: series("evening") };
}

export function monthlyTimes(events, type, now = Date.now()) {
  const result = new Map();
  const byPart = windows(events, type, now, "", true);
  for (const part of ["morning", "evening"]) {
    for (const row of byPart[part].values()) {
      const month = row.day.slice(0, 7);
      if (!result.has(month)) result.set(month, { morning: [], evening: [] });
      result.get(month)[part].push(row);
    }
  }
  for (const [key, parts] of result) {
    const values = {};
    for (const part of ["morning", "evening"]) {
      const rows = parts[part].sort((a, b) => a.time - b.time);
      const minutes = rows.map((r) => r.minute);
      values[part] = {
        rows,
        median: rows.length >= 7 ? Math.round(quantile(minutes, 0.5)) : null,
      };
    }
    result.set(key, values);
  }
  return result;
}

// Prefer two finished months with similar coverage over a partial month.
// If the newest complete pair is too sparse, show totals with a caveat.
export function comparisonDefault(events, months, now = Date.now()) {
  const present = localParts(now).day.slice(0, 7);
  const past = months.filter((month) => month < present);
  if (past.length > 1) {
    const a = past[1],
      b = past[0];
    if (comparePeriods(events, a, b, "pee", now).comparable) return { a, b };
  }
  return { a: months[1] || months[0], b: months[0] };
}
