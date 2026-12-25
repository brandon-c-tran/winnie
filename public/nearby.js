// Compare already saved records locally. Only recent, precise phone fixes
// are strong enough for an individual spot or possible walk.
import { advanceDay } from "./care-plans.js?v=4.40";
import { replayDays } from "./replay.js?v=4.40";
import { validPin } from "./care-state.js?v=4.40";
import { localParts } from "./insights.js?v=4.40";
import { usable } from "./lifetime.js?v=4.40";
import { cityFor, distanceKm, eventPosition } from "./places.js?v=4.40";

const minute = 60000;
const potty = (e) => e.type === "pee" || e.type === "poop";
export const radius = 120;
function precise(e, now) {
  const p = e?.placePin;
  return (
    validPin(p) &&
    p.accuracy <= 50 &&
    p.capturedAt <= now &&
    Math.abs(p.capturedAt - e.time) <= 2 * minute &&
    e.time <= now &&
    e.source === "manual" &&
    !e.historical &&
    !e.retroactive &&
    e.time_precision === "exact" &&
    potty(e) &&
    usable(e)
  );
}

// Always look backwards from the selected log, including when reviewing
// an older record. A shared day with multiple logs counts once.
export function nearSpot(events, anchor, now) {
  if (!precise(anchor, now)) return null;
  const from = anchor.time - 28 * 86400000;
  const rows = events
    .filter(
      (e) =>
        e.type === anchor.type &&
        e.time >= from &&
        e.time < anchor.time &&
        precise(e, now) &&
        distanceKm(anchor.placePin, e.placePin) * 1000 <= radius,
    )
    .sort((a, b) => b.time - a.time);
  if (!rows.length) return null;
  return { rows, days: new Set(rows.map((e) => localParts(e.time).day)).size };
}

// A historical walk without an end is a dated record, never a running timer.
export function walkOverlaps(row, start, end) {
  return (
    row.type === "walk" &&
    usable(row) &&
    row.time <= end &&
    (row.end_time ?? (row.historical ? row.time : Infinity)) >= start
  );
}

// This is an offer to review two points. They cannot tell us the route,
// the duration of an actual walk or even whether it happened.
export function possibleWalk(events, anchor, person, now) {
  if (
    !person ||
    !precise(anchor, now) ||
    anchor.loggedBy !== person ||
    now - anchor.time > 60 * minute
  )
    return null;
  const from = anchor.time - 45 * minute;
  const previous = events
    .filter(
      (e) => e.time >= from && e.time < anchor.time && usable(e) && potty(e),
    )
    .sort((a, b) => b.time - a.time)[0];
  if (!precise(previous, now) || previous.loggedBy !== person) return null;
  const mins = (anchor.time - previous.time) / minute;
  const meters = distanceKm(anchor.placePin, previous.placePin) * 1000;
  if (
    mins < 3 ||
    meters < 150 + anchor.placePin.accuracy + previous.placePin.accuracy ||
    meters / mins > 125
  )
    return null;
  for (const e of events) {
    if (!usable(e) || e.time > now) continue;
    if (
      walkOverlaps(e, previous.time, now) ||
      (["outing", "travel", "nap", "slumber"].includes(e.type) &&
        (e.end_time ?? e.time) >= previous.time)
    )
      return null;
    if (
      e.time >= previous.time &&
      e.id !== anchor.id &&
      e.id !== previous.id &&
      !["note", "moment"].includes(e.type)
    )
      return null;
  }
  return { previous, anchor, meters: Math.round(meters / 10) * 10 };
}

// Annual counts are per city and selected day, using the same entries as Replay.
// Do not expose individual coordinates or a person's custom place labels.
export function hasCityPin(e) {
  return (
    !!eventPosition(e) &&
    (e.placePin?.accuracy == null ||
      (Number.isFinite(e.placePin.accuracy) &&
        e.placePin.accuracy >= 0 &&
        e.placePin.accuracy <= 1000))
  );
}
export function cityYear(days, resolve) {
  const cities = new Map(),
    recorded = new Set();
  for (const [day, entries] of days) {
    for (const entry of entries) {
      if (!hasCityPin(entry)) continue;
      const city = cityFor(entry, resolve);
      if (!city || city.distance > 30) continue;
      if (!cities.has(city.id)) cities.set(city.id, { city, byDay: new Map() });
      const { byDay } = cities.get(city.id);
      const earlier = byDay.get(day);
      if (!earlier || entry.time < earlier.time) byDay.set(day, entry);
      recorded.add(day);
    }
  }
  if (cities.size < 2) return null;
  const all = [...cities.values()]
    .map(({ city, byDay }) => {
      const dates = [...byDay.keys()].sort();
      const day = dates[0];
      return {
        city,
        day,
        id: byDay.get(day).id,
        count: dates.length,
        months: [...new Set(dates.map((d) => Number(d.substring(5, 7))))],
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.day.localeCompare(b.day) ||
        String(a.city.id).localeCompare(String(b.city.id)),
    );
  const [base, ...rest] = all;
  const farthest = rest
    .slice()
    .sort(
      (a, b) => distanceKm(base.city, b.city) - distanceKm(base.city, a.city),
    )[0];
  const latest = rest
    .filter((item) => item !== farthest)
    .sort((a, b) => b.day.localeCompare(a.day))[0];
  function stop(item) {
    const { city, ...row } = item;
    const region = city.country === "US" ? city.region : city.country;
    return { ...row, name: city.name + (region ? ", " + region : "") };
  }
  const highlights = [
    {
      ...stop(base),
      label: base.count === rest[0].count ? "Most days (tie)" : "Most days",
    },
    {
      ...stop(farthest),
      label: "Farthest",
      km: Math.round(distanceKm(base.city, farthest.city)),
    },
  ];
  if (latest) highlights.push({ ...stop(latest), label: "First log" });
  const featured = new Set([base, farthest, latest]);
  return {
    count: all.length,
    days: recorded.size,
    highlights,
    others: all.filter((item) => !featured.has(item)).map(stop),
  };
}

const followWindow = 20 * minute;
// Pick the earliest log before looking at its pin. An unlocated first pee
// cannot be silently replaced by a later one with a more convenient fix.
function firstPee(rows) {
  let first = null;
  for (const e of rows) {
    if (e.type !== "pee") continue;
    const { minute: m } = localParts(e.time);
    if (m < 240 || m >= 720) continue;
    if (!first || e.time < first.time) first = e;
    else if (first.time === e.time) first = { time: e.time };
  }
  return first;
}

// A follow-up can happen farther down the street. Only the starting
// point needs a fix. Null means no matching log, never a missed break.
function morningSamples(days, now) {
  const out = [];
  for (const [day, rows] of days) {
    const first = firstPee(rows);
    if (!precise(first, now) || first.time + followWindow > now) continue;
    let gap = null;
    for (const row of rows) {
      const elapsed = row.time - first.time;
      if (
        row.type === "poop" &&
        row.source === "manual" &&
        !row.historical &&
        row.time_precision === "exact" &&
        elapsed > 0 &&
        elapsed <= followWindow &&
        (gap === null || elapsed < gap)
      )
        gap = elapsed;
    }
    out.push({ day, id: first.id, pin: first.placePin, gap });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
function summarizeSpot(samples) {
  const records = samples.map(({ id, day, gap }) => ({ id, day, gap }));
  const bins = [[], [], [], []];
  let hits = 0;
  for (const row of records) {
    if (row.gap === null) continue;
    bins[Math.ceil(row.gap / (5 * minute)) - 1].push(row);
    hits++;
  }
  return { records, hits, bins };
}

// Today is always measured against prior days, even across New Year.
export function morningNearby(events, anchor, now) {
  if (
    anchor?.type !== "pee" ||
    !precise(anchor, now) ||
    now - anchor.time >= followWindow
  )
    return null;
  const { day, minute: m } = localParts(anchor.time);
  if (m < 240 || m >= 720 || day !== localParts(now).day) return null;
  const days = replayDays(
    events.filter((e) => potty(e) && e.time >= now - 30 * 86400000),
    now,
  );
  const today = days.get(day) || [];
  if (
    firstPee(today)?.id !== anchor.id ||
    today.some((e) => e.type === "poop" && e.time >= anchor.time)
  )
    return null;
  const from = advanceDay(day, -28, "day");
  const prior = morningSamples(days, now).filter(
    (row) =>
      row.day >= from &&
      row.day < day &&
      distanceKm(row.pin, anchor.placePin) * 1000 <= radius,
  );
  if (prior.length < 7) return null;
  const summary = summarizeSpot(prior);
  return summary.hits * 2 >= prior.length ? summary : null;
}

// Use a real first-log pin as the center. Avoid chaining adjacent points
// into a single long route. At most one sample per day in a single year.
export function morningSpot(days, now) {
  const points = morningSamples(days, now);
  if (points.length < 7) return null;
  let best = [],
    spread = Infinity;
  for (const center of points) {
    const group = [];
    let sum = 0;
    for (const row of points) {
      const m = distanceKm(row.pin, center.pin) * 1000;
      if (m <= radius) {
        group.push(row);
        sum += m;
      }
    }
    if (
      group.length > best.length ||
      (group.length === best.length && sum < spread)
    ) {
      best = group;
      spread = sum;
      if (best.length === points.length) break;
    }
  }
  if (best.length < 7 || best.length * 2 <= points.length) return null;
  return { ...summarizeSpot(best), total: points.length };
}
