// Wrapped uses the same dates as Today and Replay. A blank day only means
// there's no record. Care order is only known when all three times are clear.
import { localParts, quantile } from "./insights.js?v=4.40";
import { advanceDay } from "./care-plans.js?v=4.40";
import { morningSpot } from "./nearby.js?v=4.40";
import { replayDays } from "./replay.js?v=4.40";
import { logSummary, perMonth } from "./log-summary.js?v=4.40";
import { winniePhotos } from "./keepsakes.js?v=4.40";

const median = (values) => Math.round(quantile(values, 0.5));
const activities = ["pee", "poop", "meal"];
const precise = (e) =>
  [undefined, null, "minute", "exact"].includes(e.time_precision);

export const eveningStart = 16 * 60;
// Compare only like-for-like first logs after 4 AM, noon or 4 PM.
// Later entries in a period never get compared with its first entry.
export function timingComparison(events, last, now) {
  if (!last || !activities.includes(last.type) || !precise(last)) return null;
  const { day, minute } = localParts(last.time);
  if (minute < 240 || day !== localParts(now).day) return null;
  const [period, from, to] =
    minute < 720
      ? ["morning", 240, 720]
      : minute < eveningStart
        ? ["afternoon", 720, eveningStart]
        : ["evening", eveningStart, 1440];
  const start = advanceDay(day, -28, "day");
  const first = new Map();
  for (const [key, rows] of replayDays(
    events.filter((e) => e.type === last.type && now - e.time < 30 * 86400000),
    now,
  )) {
    if (key < start) continue;
    for (const e of rows) {
      if (!precise(e)) continue;
      const m = localParts(e.time).minute;
      if (m >= from && m < to)
        first.set(key, Math.min(first.get(key) ?? Infinity, m));
    }
  }
  if (first.get(day) !== minute) return null;
  first.delete(day);
  if (first.size < 7) return null;
  return { period, count: first.size, minute: median([...first.values()]) };
}

function periodLogs(rows, evening = false) {
  const selected = new Map();
  for (const row of rows) {
    if (!activities.includes(row.type) || row.provenance?.uncertainType || !precise(row)) continue;
    const { minute } = localParts(row.time);
    if (evening ? minute < eveningStart : minute < 240 || minute >= 720)
      continue;
    const prior = selected.get(row.type);
    const latest = evening && row.type === "pee";
    if (!prior || (latest ? row.time > prior.time : row.time < prior.time))
      selected.set(row.type, {
        minute,
        type: row.type,
        id: row.id,
        time: row.time,
      });
  }
  return [...selected.values()]
    .sort((a, b) => a.minute - b.minute)
    .map(({ time, ...step }) => step);
}

function ritual(mornings) {
  const groups = new Map();
  let count = 0;
  for (const morning of mornings) {
    const { steps } = morning;
    if (new Set(steps.map((s) => s.minute)).size !== 3) continue;
    count++;
    const key = steps.map((s) => s.type).join("/");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(morning);
  }
  const [top, next] = [...groups.values()].sort((a, b) => b.length - a.length);
  if (count < 10 || top.length < 5 || top.length === next?.length) return null;
  return {
    count,
    matches: top,
    percent: Math.round((top.length * 100) / count),
    steps: top[0].steps.map(({ type }, i) => ({
      type,
      minute: median(top.map((m) => m.steps[i].minute)),
    })),
  };
}

function monthlyTimes(mornings, type) {
  const months = new Map();
  for (const { day, steps } of mornings) {
    const first = steps.find((s) => s.type === type);
    if (!first) continue;
    const key = day.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push({ day, ...first });
  }
  const points = [];
  for (const [month, rows] of months) {
    if (rows.length < 7) continue;
    const minute = median(rows.map((s) => s.minute));
    const example = rows.reduce((a, b) =>
      Math.abs(b.minute - minute) <= Math.abs(a.minute - minute) ? b : a,
    );
    points.push({ month, minute, count: rows.length, example });
  }
  return points;
}

export function weekRhythm(events, now, period = "morning") {
  const { day: today, minute } = localParts(now);
  const evening = period === "evening";
  // Show the last seven nights until this evening actually starts. Tonight
  // can be replayed immediately, but its last pee can still change.
  const end =
    evening && minute < eveningStart ? advanceDay(today, -1, "day") : today;
  const days = replayDays(
    events.filter((e) => e.time >= now - 8 * 86400000),
    now,
  );
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = advanceDay(end, i - 6, "day");
    const rows = days.get(day) || [];
    return { day, steps: periodLogs(rows, evening), count: rows.length };
  });
  return activities.map((type) => {
    const points = week.map(({ day, steps, count }) => ({
      day,
      count,
      live: evening && day === today,
      ...steps.find((s) => s.type === type),
    }));
    const minutes = points
      .filter((p) => !p.live)
      .map((p) => p.minute)
      .filter(Number.isFinite);
    return {
      type,
      points,
      n: minutes.length,
      minute: minutes.length >= 3 ? median(minutes) : null,
    };
  });
}

// Attribution only exists in part of Winnie's history. Older anonymous
// entries are still part of the year, but never stand in for either person.
function togetherDay(rows) {
  const by = { brandon: null, kim: null };
  for (const e of rows) {
    const who = e.loggedBy;
    if (
      !Object.hasOwn(by, who) ||
      !e.id ||
      e.source !== "manual" ||
      !activities.includes(e.type) ||
      e.pending ||
      e.historical
    )
      continue;
    const before = by[who];
    if (
      before &&
      (before.time < e.time || (before.time === e.time && before.id <= e.id))
    )
      continue;
    by[who] = {
      id: e.id,
      type: e.type,
      time: e.time,
      time_precision: e.time_precision,
    };
  }
  return by;
}
// Each edition starts on January 1, including when it is opened from a
// different time zone. Past years are recalculated if the log is corrected.
export function wrapped(events, now, requestedYear) {
  const all = replayDays(events, now);
  if (!all.size) return null;
  const years = [...new Set([...all.keys()].map((k) => k.slice(0, 4)))]
    .sort()
    .reverse();
  const today = localParts(now).day;
  const latestComplete = years.find((y) => y < today.slice(0, 4));
  const preferred =
    today.slice(5, 7) === "12" ? years[0] : latestComplete || years[0];
  const edition = years.includes(requestedYear) ? requestedYear : preferred;
  const start = edition + "-01-01";
  const days = new Map(
    [...all].filter(([key]) => key.startsWith(edition + "-")),
  );
  const keys = [...days.keys()].sort();
  // A date-only memory can already belong to tomorrow in its original
  // zone. Give every saved day a pixel, even at the turn of the year.
  const end = edition < today.slice(0, 4) ? edition + "-12-31" :
    keys.at(-1) > today ? keys.at(-1) : today;
  const mornings = keys.map((day) => ({
    day,
    steps: periodLogs(days.get(day)),
  }));
  const trends = activities
    .map((type) => ({ type, points: monthlyTimes(mornings, type) }))
    .filter((t) => t.points.length >= 2);
  const photos = [];
  const seen = new Set();
  const team = { named: 0, days: [] };
  for (const day of keys) {
    const { brandon, kim } = togetherDay(days.get(day));
    if (brandon || kim) team.named++;
    if (brandon && kim) team.days.push({ day, brandon, kim });
    for (const e of days.get(day).toSorted((a,b) => a.time-b.time)) {
      for (const p of winniePhotos(e)) {
        if (!p.id || seen.has(p.id) || p.metadata?.capturedAt > now) continue;
        seen.add(p.id);
        photos.push({ day, id: e.id, photo: p.id });
      }
    }
  }
  const pixels = Array.from(
    {
      length: 1 + Math.round((Date.parse(end) - Date.parse(start)) / 86400000),
    },
    (_, i) => days.get(advanceDay(start, i, "day"))?.length || 0,
  );
  const summary = logSummary(keys.flatMap(day => days.get(day)), now);
  const months = perMonth(days, keys);
  const together = team.days.length >= 3 ? team : null;
  const order = ritual(mornings);
  const spot = morningSpot(days, now);
  return {
    order,
    summary,
    months,
    together,
    spot,
    trends,
    photos,
    years,
    edition,
    end,
    pixels,
    start,
    today,
    keys,
    days,
    chapters: [
      photos.length >= 2 && "album",
      summary.milestones.length && "milestones",
      order && "ritual",
      trends.length && "shift",
      keys.length >= 7 && "year",
      together && "together",
      spot && "spot",
      summary.walks.rows.length >= 3 && "walks",
      summary.named >= 3 && "food",
      "log",
    ].filter(Boolean),
  };
}
