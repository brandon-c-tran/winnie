// All periods use the same San Francisco care days as Today. Unknown
// and incomplete days never stand for a skipped meal.
import { localParts, quantile } from "./insights.js?v=4.38";
import { advanceDay } from "./care-plans.js?v=4.38";
import { normalizeFood } from "./everyday.js?v=4.38";

const hour = 3600000;
const period = (minute) =>
  minute < 240 ? null : minute < 720 ? "morning" : "later";
const manual = (e) =>
  e.source === "manual" &&
  ["brandon", "kim"].includes(e.loggedBy) &&
  !e.historical &&
  !e.analysisExcluded &&
  !e.tags?.includes("_diagnostic") &&
  !e.pending;
const precise = (e) =>
  [undefined, null, "minute", "exact"].includes(e.time_precision);
function singleFood(e) {
  return e?.foods?.length === 1 ? normalizeFood(e.foods[0]) : "";
}

function typical(byDay) {
  if (byDay.size < 7) return null;
  const rows = [...byDay.values()];
  const times = rows.map((row) => row.minute);
  return {
    median: Math.round(quantile(times, 0.5)),
    low: Math.floor(quantile(times, 0.1)),
    high: Math.ceil(quantile(times, 0.9)),
    rows,
  };
}

export function mealRhythm(events, now = Date.now(), hiddenFoods = []) {
  const { day, minute } = localParts(now);
  const from = advanceDay(day, -28, "day");
  const recent = events
    .filter(
      (e) =>
        e.type === "meal" &&
        !e.deletedAt &&
        Number.isFinite(e.time) &&
        now - e.time < 30 * 24 * hour &&
        e.time <= now &&
        localParts(e.time).day >= from,
    )
    .sort((a, b) => a.time - b.time);
  const morning = new Map(),
    later = new Map(),
    today = [];
  let previous = null,
    transitions = 0,
    repeats = 0;
  for (const meal of recent) {
    const parts = localParts(meal.time);
    if (parts.day === day) {
      today.push(meal);
      continue;
    }
    if (!manual(meal)) {
      previous = null;
      continue;
    }
    if (previous && meal.time - previous.time <= 24 * hour) {
      transitions++;
      if (singleFood(meal) && singleFood(meal) === singleFood(previous))
        repeats++;
    }
    previous = meal;
    const window = period(parts.minute);
    if (!window || !precise(meal)) continue;
    const rows = window === "morning" ? morning : later;
    if (!rows.has(parts.day))
      rows.set(parts.day, { id: meal.id, time: meal.time, ...parts });
  }

  const current = period(minute);
  const result = {
    today,
    morning: typical(morning),
    later: typical(later),
    transitions,
    repeats,
    repeat: null,
  };
  const usual = result[current];
  const last = recent.at(-1);
  // Offer one explicit action only at familiar times, when a second meal in
  // this part of today has not been logged. The ordinary picker is unchanged.
  if (
    !usual ||
    !last ||
    !manual(last) ||
    !precise(last) ||
    transitions < 7 ||
    repeats * 3 < transitions * 2 ||
    usual.high - usual.low > 240 ||
    minute < usual.low - 30 ||
    minute > usual.high + 30 ||
    now - last.time < 4 * hour ||
    now - last.time > 24 * hour ||
    today.some(
      (e) => !precise(e) || period(localParts(e.time).minute) === current,
    )
  )
    return result;
  const food = singleFood(last);
  if (
    !food ||
    [...food].length > 16 ||
    hiddenFoods.some((n) => normalizeFood(n) === food)
  )
    return result;
  result.repeat = { food, id: last.id, time: last.time };
  return result;
}
