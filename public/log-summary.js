// Summaries retain the original IDs. The reader and Insights both use
// these groups, so an illustrated number can lead back to the same log.
import { usable } from "./lifetime.js?v=4.40";
import { viewDay } from "./time-zone.js?v=4.40";
import { hasClock } from "./care-context.js?v=4.40";

const ascending = (a, b) =>
  a.time - b.time || String(a.id).localeCompare(String(b.id));
const ranked = (groups) =>
  [...groups.values()].sort(
    (a, b) => b.rows.length - a.rows.length || a.label.localeCompare(b.label),
  );
function collect(groups, label, entry) {
  const key = label.toLowerCase();
  if (!groups.has(key)) groups.set(key, { label, rows: [] });
  groups.get(key).rows.push(entry);
}

export function mealName(row) {
  const names = new Map();
  for (const food of Array.isArray(row.foods) ? row.foods : []) {
    if (typeof food !== "string") continue;
    const label = food.trim().replace(/\s+/g, " ");
    if (label) names.set(label.toLowerCase(), label);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b)).join(" + ");
}

export function logSummary(events, now = Date.now()) {
  const rows = events
    .filter(
      (e) =>
        e.id &&
        usable(e) &&
        Number.isFinite(e.time) &&
        e.time <= now &&
        !e.provenance?.uncertainType,
    )
    .sort(ascending);
  const foods = new Map(),
    grooming = new Map(),
    types = new Map();
  const walks = [],
    milestones = [];
  let named = 0,
    duration = 0;
  for (const row of rows) {
    if (!types.has(row.type)) types.set(row.type, []);
    types.get(row.type).push(row);
    if (
      typeof row.milestone === "string" &&
      row.milestone.trim() &&
      !row.pending
    )
      milestones.push(row);
    if (row.type === "meal") {
      const name = mealName(row);
      if (name) {
        named++;
        collect(foods, name, row);
      }
    }
    if (row.type === "grooming" && row.careTitle?.trim())
      collect(grooming, row.careTitle.trim(), row);
    if (
      row.type !== "walk" ||
      !hasClock(row) ||
      row.time_precision === "approx" ||
      !Number.isFinite(row.end_time) ||
      row.pending ||
      row.end_time > now ||
      row.end_time <= row.time ||
      row.end_time - row.time > 24 * 3600000
    )
      continue;
    const minutes = (row.end_time - row.time) / 60000;
    walks.push({ id: row.id, day: viewDay(row.time), time: row.time, minutes });
    duration += minutes;
  }
  const ordered = [...walks].sort(
    (a, b) => a.minutes - b.minutes || ascending(a, b),
  );
  const middle = Math.floor(walks.length / 2);
  const median = walks.length
    ? (ordered[middle].minutes +
        ordered[Math.floor((walks.length - 1) / 2)].minutes) /
      2
    : null;
  return {
    rows,
    types,
    milestones,
    named,
    foods: ranked(foods),
    grooming: ranked(grooming),
    walks: { rows: walks, duration, median, longest: ordered.at(-1) },
  };
}

export function perMonth(days, keys) {
  const months = new Map();
  for (const day of keys) {
    const key = day.slice(0, 7);
    if (!months.has(key)) months.set(key, { month: key, days: [], entries: 0 });
    const month = months.get(key);
    month.days.push(day);
    month.entries += days.get(day).length;
  }
  return [...months.values()];
}
