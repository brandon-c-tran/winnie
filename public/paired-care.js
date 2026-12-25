// Connect a pee and the next poop as two recorded facts. Pairing is read-only.
// No route or duration of a walk can be recovered from two phone fixes.
import { usable } from "./lifetime.js?v=4.40";
import { viewDay as careDay } from "./time-zone.js?v=4.40";
import { advanceDay } from "./care-plans.js?v=4.40";
import { localParts, quantile } from "./insights.js?v=4.40";
import { validPin } from "./care-state.js?v=4.40";
import { distanceKm } from "./places.js?v=4.40";

const minute = 60000;
const timed = (e) =>
  e.source === "manual" &&
  !e.historical &&
  e.time_precision === "exact" &&
  ["brandon", "kim"].includes(e.loggedBy);
function fresh(e, now) {
  const pin = e.placePin;
  return (
    !e.retroactive &&
    validPin(pin) &&
    pin.accuracy <= 50 &&
    pin.capturedAt <= now &&
    Math.abs(pin.capturedAt - e.time) <= 2 * minute
  );
}
function separation(a, b, now) {
  if (!fresh(a, now) || !fresh(b, now)) return null;
  const meters = distanceKm(a.placePin, b.placePin) * 1000;
  if (
    meters < 50 ||
    meters <= a.placePin.accuracy + b.placePin.accuracy ||
    meters > (125 * (b.time - a.time)) / minute
  )
    return null;
  return Math.round(meters / 10) * 10;
}

export const gapLabel = (ms) =>
  ms < minute ? "Under 1 min" : Math.round(ms / minute) + " min";
export function pairedStops(rows, now = Date.now()) {
  const ordered = rows
    .filter(
      (e) =>
        usable(e) &&
        Number.isFinite(e.time) &&
        e.time <= now &&
        !["moment", "note"].includes(e.type),
    )
    .sort((a, b) => a.time - b.time);
  const pairs = [];
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1],
      b = ordered[i];
    if (
      a.type !== "pee" ||
      b.type !== "poop" ||
      !timed(a) ||
      !timed(b) ||
      a.loggedBy !== b.loggedBy
    )
      continue;
    const gap = b.time - a.time;
    if (
      gap <= 0 ||
      gap > 20 * minute ||
      ordered[i - 2]?.time === a.time ||
      ordered[i + 1]?.time === b.time ||
      careDay(a.time) !== careDay(b.time)
    )
      continue;
    pairs.push({ pee: a.id, poop: b.id, gap, meters: separation(a, b, now) });
  }
  return pairs;
}

// One chance per morning. Pick the first pee before checking the timestamp
// quality or pairing. A day without a qualifying pair remains a gap.
export function weeklyPairs(events, now) {
  const today = careDay(now);
  const byDay = new Map();
  for (const e of events) {
    if (
      !usable(e) ||
      !Number.isFinite(e.time) ||
      e.time > now ||
      e.time < now - 8 * 86400000
    )
      continue;
    const day = careDay(e.time);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(e);
  }
  const points = Array.from({ length: 7 }, (_, i) => {
    const day = advanceDay(today, i - 6, "day");
    const rows = byDay.get(day) || [];
    let first;
    for (const e of rows) {
      if (e.type !== "pee") continue;
      const m = localParts(e.time).minute;
      if (m >= 240 && m < 720 && (!first || first.time > e.time)) first = e;
    }
    const pair =
      first && pairedStops(rows, now).find((p) => p.pee === first.id);
    return { day, pair: pair || null };
  });
  const gaps = points.filter((row) => row.pair).map((row) => row.pair.gap);
  if (gaps.length < 3) return null;
  return { points, n: gaps.length, median: quantile(gaps, 0.5) };
}
