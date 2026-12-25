// Memories built from the log: milestones, the week's postcard numbers, on this day, and the
// year recap. Everything is counted from saved entries; nothing is inferred or invented.
import { midnight, viewDay } from "./time-zone.js?v=4.40";
import { activityDay, recordDay, usable } from "./lifetime.js?v=4.40";
import { advanceDay } from "./care-plans.js?v=4.40";

const DAY = 86400000;
const live = (events) =>
  events
    .filter((e) => usable(e) && Number.isFinite(e.time))
    .sort((a, b) => a.time - b.time);
export const localDay = viewDay;
const memoryDay = e => e.photoDay || (e.photos?.length ? recordDay(e) : activityDay(e));
const groomTitle = (e) =>
  String(e.careTitle || "")
    .trim()
    .toLowerCase();
const nth = (n) => (n === 1 ? "First" : `${n.toLocaleString("en-US")}th`);

const COUNTED = {
  pee: { label: "pee", at: [100, 500, 1000, 2000, 3000, 5000] },
  poop: { label: "poop", at: [100, 500, 1000, 2000, 3000] },
  meal: { label: "meal", at: [100, 500, 1000, 2000] },
  walk: { label: "walk", at: [1, 10, 50, 100, 250, 500] },
  medication: { label: "medication", at: [1, 25, 100] },
  enrichment: { label: "training session", at: [1, 10, 50] },
};
const GROOMED = [1, 10, 25, 50];
const PHOTOS = [1, 10, 50, 100, 250, 500];
const DAYS = [30, 100, 200, 365, 500, 1000];

// cityOf(event) -> { id, name } | null, from the offline city directory (optional).
export function milestones(events, { cityOf = null, now = Date.now() } = {}) {
  const all = live(events).filter((e) => e.time <= now),
    out = [],
    counts = new Map(),
    days = new Set(),
    cities = new Map();
  let photos = 0;
  const add = (id, title, e, time = e.time) =>
    out.push({ id, title, time, eventId: e.id });
  for (const e of all) {
    const rule = COUNTED[e.type];
    const key = e.type === "grooming" ? `grooming:${groomTitle(e)}` : e.type;
    const n = (counts.get(key) || 0) + 1;
    counts.set(key, n);
    if (rule?.at.includes(n))
      add(`${e.type}-${n}`, `${nth(n)} ${rule.label} logged`, e);
    if (e.type === "grooming" && groomTitle(e) && GROOMED.includes(n))
      add(`${key}-${n}`, `${nth(n)} ${groomTitle(e)} logged`, e);
    for (let i = 0; i < (e.photos?.length || 0); i++) {
      photos++;
      if (PHOTOS.includes(photos))
        add(`photo-${photos}`, `${nth(photos)} photo`, e);
    }
    const day = activityDay(e);
    if (!days.has(day)) {
      days.add(day);
      if (DAYS.includes(days.size))
        add(`days-${days.size}`, `${days.size} days with logs`, e);
    }
    const city = cityOf?.(e);
    if (city && !cities.has(city.id))
      cities.set(city.id, { city, e, count: 0 });
    if (city) cities.get(city.id).count++;
  }
  // The city with the most logs is home; every other city's first log is a milestone.
  const home = [...cities.values()].sort((a, b) => b.count - a.count)[0];
  for (const { city, e } of cities.values())
    if (city.id !== home?.city.id)
      add(`city-${city.id}`, `First log in ${city.name}`, e);
  const first = all[0];
  if (first)
    for (let years = 1; years <= 20; years++) {
      const date = new Date(activityDay(first) + "T12:00Z");
      date.setUTCFullYear(date.getUTCFullYear() + years);
      const anniversary = midnight(date.toISOString().slice(0,10));
      if (anniversary > now) break;
      add(
        `years-${years}`,
        years === 1 ? "One year of logs" : `${years} years of logs`,
        first,
        anniversary,
      );
    }
  return out.sort((a, b) => b.time - a.time);
}

// Monday-to-Sunday week containing `now`, with counts and the best photo.
export function weekStats(events, now = Date.now()) {
  const today = viewDay(now);
  const weekday = new Date(today + "T12:00Z").getUTCDay();
  const monday = advanceDay(today, -((weekday + 6) % 7), "day");
  const next = advanceDay(monday, 7, "day");
  const start = midnight(monday), end = midnight(next);
  const week = live(events).filter(e => {
    const day = memoryDay(e);
    return day >= monday && day < next && e.time <= now;
  });
  const count = (pred) => week.filter(pred).length;
  const withPhotos = week.filter((e) => e.photos?.length);
  const reactions = (e) => Object.keys(e.reactions || {}).length;
  const best = withPhotos.sort(
    (a, b) => reactions(b) - reactions(a) || b.time - a.time,
  )[0];
  return {
    start,
    end: end - 1,
    counts: {
      pee: count((e) => e.type === "pee"),
      poop: count((e) => e.type === "poop"),
      meal: count((e) => e.type === "meal"),
      walk: count((e) => e.type === "walk"),
      grooming: count((e) => e.type === "grooming"),
      photos: withPhotos.reduce((n, e) => n + e.photos.length, 0),
    },
    days: new Set(week.map(memoryDay)).size,
    byPerson: {
      brandon: count((e) => e.loggedBy === "brandon"),
      kim: count((e) => e.loggedBy === "kim"),
    },
    best: best
      ? { eventId: best.id, photoId: best.photos[0].id, time: best.time }
      : null,
  };
}

// Photos from this date in earlier years; if there are none yet, the same date in earlier months.
export function onThisDay(events, now = Date.now()) {
  const today = new Date(viewDay(now) + "T12:00Z");
  const photos = new Map();
  for (const e of live(events)) {
    if (!e.photos?.length || e.time >= now - DAY / 2) continue;
    const day = memoryDay(e);
    if (!photos.has(day)) photos.set(day, []);
    photos.get(day).push(e);
  }
  for (const unit of [12, 1]) {
    const groups = [];
    for (let k = 1; k <= (unit === 12 ? 30 : 11); k++) {
      const target = new Date(today);
      target.setUTCMonth(target.getUTCMonth() - k * unit);
      if (target.getUTCDate() !== today.getUTCDate()) continue;
      const items = photos.get(target.toISOString().slice(0, 10)) || [];
      if (items.length)
        groups.push({
          ago: k,
          unit: unit === 12 ? "year" : "month",
          items: items.reverse(),
        });
    }
    if (groups.length) return groups;
  }
  return [];
}

export function yearRecap(events, year, { now = Date.now() } = {}) {
  const inYear = live(events).filter(
    (e) => Number(activityDay(e).slice(0,4)) === year && e.time <= now,
  );
  const byType = {};
  for (const e of inYear) {
    const key = e.type === "grooming" ? groomTitle(e) || "grooming" : e.type;
    byType[key] = (byType[key] || 0) + 1;
  }
  const perDay = new Map();
  for (const e of inYear)
    perDay.set(activityDay(e), (perDay.get(activityDay(e)) || 0) + 1);
  const busiest = [...perDay].sort((a, b) => b[1] - a[1])[0] || null;
  const photos = inYear.filter((e) => e.photos?.length);
  return {
    year,
    entries: inYear.length,
    days: perDay.size,
    byType,
    photos: photos.reduce((n, e) => n + e.photos.length, 0),
    busiestDay: busiest ? { day: busiest[0], entries: busiest[1] } : null,
    firstPhoto: photos[0]
      ? {
          eventId: photos[0].id,
          photoId: photos[0].photos[0].id,
          time: photos[0].time,
        }
      : null,
    latestPhoto: photos.at(-1)
      ? {
          eventId: photos.at(-1).id,
          photoId: photos.at(-1).photos[0].id,
          time: photos.at(-1).time,
        }
      : null,
  };
}
