// Care prompts use recorded events already visible on this device. A second
// nearby log may be intentional, so it must always remain possible to save it.
import { clocks, partsAt, viewDay as careDay, shortDateAt, timeAt, zoneTag, PACIFIC } from "./time-zone.js?v=4.40";
import { advanceDay } from "./care-plans.js?v=4.40";

const minute = 60000;
const unknown = new Set(["day", "date", "unknown", "interval"]);
export const hasClock = (e) =>
  Number.isFinite(e?.time) && !unknown.has(e.time_precision);
const dayCache=new Map();
export function recordDay(e) {
  const m=e.type === "moment" && e.photos?.length === 1 ? e.photos[0].metadata : null;
  if(m?.wall && m.capturedAt === e.time)return m.wall.slice(0,10);
  if(e.time_precision==="date" && e.provenance?.calendarDate && !e.provenance.reviewed)
    return e.provenance.calendarDate;
  const zone=e.timezone || PACIFIC, key=zone+"|"+e.time;
  if(dayCache.has(key)) return dayCache.get(key);
  try {
    const day=partsAt(e.time,zone).day;
    if(dayCache.size>20000)dayCache.clear();
    dayCache.set(key,day);
    return day;
  } catch {return new Date(e.time).toISOString().slice(0,10);}
}
// Calendar-only records have no instant to convert when the phones differ.
export const activityDay = e => hasClock(e) ? careDay(e.time) : recordDay(e);

export const partnerOf = (person) =>
  person === "kim" ? "brandon" : person === "brandon" ? "kim" : null;

// Keep the calendar day independent of the clock so compact rows can
// stack yesterday above the time without parsing translated display text.
export function careTime(e, now = Date.now(), away = false) {
  if (!Number.isFinite(e?.time)) return { day: "", time: "Time unknown" };
  const day = activityDay(e),
    today = careDay(now);
  const date =
    day === today
      ? "Today"
      : day === advanceDay(today, -1, "day")
        ? "Yesterday"
        : shortDateAt(Date.parse(day+"T12:00Z"),"UTC");
  if (!hasClock(e)) return { day: date, time: "" };
  return {
    day: date === "Today" ? "" : date,
    time: (e.time_precision === "approx" ? "About " : "") +
      timeAt(e.time) + (away ? " " + (clocks.zone === PACIFIC ? "SF" : zoneTag(clocks.zone, e.time)) : ""),
  };
}

export function careStamp(e, now, away) {
  const { day, time } = careTime(e, now, away);
  return day && time ? day + " at " + time.replace(/^About /, "about ") : day || time;
}

export function foodAge(time, now = Date.now()) {
  if (!Number.isFinite(time) || time > now) return "";
  const days = Math.round(
    (Date.parse(careDay(now)) - Date.parse(careDay(time))) / 86400000,
  );
  return days === 0 ? "today" : days === 1 ? "yesterday" : days + "d ago";
}

export function mealContext(events, person, at, now = Date.now()) {
  const partner = partnerOf(person);
  let last = null,
    overlap = null;
  for (const e of events) {
    if (
      e.type !== "meal" ||
      e.deletedAt ||
      !Number.isFinite(e.time) ||
      e.time > now
    )
      continue;
    if (!last || e.time > last.time) last = e;
    if (!partner || e.loggedBy !== partner || e.historical || !hasClock(e))
      continue;
    const delta = Math.abs(e.time - at);
    if (
      delta <= 15 * minute &&
      (!overlap || delta < Math.abs(overlap.time - at))
    )
      overlap = e;
  }
  return { last, overlap };
}

// The log time orders the recap. The server creation time identifies what
// arrived after it was last opened, including care entered a little later.
export function partnerLog(events, person, now = Date.now()) {
  const partner = partnerOf(person);
  if (!partner) return [];
  return events
    .filter(
      (e) =>
        !e.deletedAt &&
        !e.historical &&
        e.source === "manual" &&
        e.loggedBy === partner &&
        Number.isFinite(e.created) &&
        e.created > 0 &&
        Number.isFinite(e.time) &&
        e.time <= now &&
        e.time > now - 24 * 60 * minute,
    )
    .sort((a, b) => b.time - a.time || b.created - a.created);
}

// This is a local reading position. It contains no profile details, session,
// entry text, times of app use or event IDs. Preserve it even when the app
// is offline and avoid moving it backwards from a stale tab.
export function createRecapPosition(storage, session) {
  const key =
    "winnie:recap:v1:" + JSON.stringify([session.home, session.person]);
  let position = 0;
  function read() {
    try {
      const saved = Number(storage?.getItem(key));
      if (Number.isSafeInteger(saved) && saved > position) position = saved;
    } catch {
      /* Remember the position in this tab when storage is blocked. */
    }
    return position;
  }
  function open(rows) {
    const previous = read();
    for (const { created } of rows)
      if (Number.isSafeInteger(created)) position = Math.max(position, created);
    if (position > previous) {
      try {
        storage?.setItem(key, String(position));
      } catch {
        /* In memory only. */
      }
    }
  }
  return { key, read, open };
}

// Quick fixes belong only to the caregiver's own recent, timed entries.
// The create may still be queued locally and have no source until sync.
export function canAdjustTime(entry, person, now = Date.now()) {
  return (
    !!person &&
    !!entry &&
    entry.loggedBy === person &&
    !entry.deletedAt &&
    !entry.historical &&
    !entry.end_time &&
    (entry.source === "manual" || (!entry.source && entry.pending)) &&
    ["pee", "poop", "meal"].includes(entry.type) &&
    hasClock(entry) &&
    entry.time <= now &&
    now - entry.time < 24 * 60 * minute
  );
}

// A quick log can acquire a pin and a consistency tag while the confirmation
// is on screen. Protect any additional content or changes made by a partner.
export function canUndoLog(e, original, person) {
  if (
    !person ||
    !e ||
    e.deletedAt ||
    e.loggedBy !== person ||
    (e.editedBy && e.editedBy !== person) ||
    e.id !== original.id ||
    e.type !== original.type ||
    e.time !== original.time ||
    e.photos?.length ||
    e.note ||
    e.location ||
    e.end_time ||
    Object.keys(e.reactions || {}).length ||
    Object.keys(e.recollections || {}).length
  )
    return false;
  if (
    e.tags?.some(
      (t) => e.type !== "poop" || !["firm", "soft", "loose"].includes(t),
    )
  )
    return false;
  return JSON.stringify(e.foods || []) === JSON.stringify(original.foods || []);
}

// Mealtime history is earned by repeated, separately recorded entries.
// Never turn a pair into a claim about what was given or what is due.
const isMed = (e) =>
  e.type === "medication" &&
  !e.deletedAt &&
  !e.historical &&
  Number.isFinite(e.time);
export function recentMedLogs(events, now) {
  return events
    .filter(
      (e) => isMed(e) && e.time <= now && e.time >= now - 48 * 60 * minute,
    )
    .sort((a, b) => b.time - a.time);
}

export function mealMedLogs(events, now) {
  const recent = recentMedLogs(events, now);
  if (!recent.length) return [];
  const start = advanceDay(careDay(now), -13, "day");
  const eligible = (e) =>
    !e.deletedAt &&
    !e.pending &&
    !e.historical &&
    e.source === "manual" &&
    partnerOf(e.loggedBy) &&
    hasClock(e) &&
    e.time_precision !== "approx" &&
    e.time <= now &&
    e.time >= now - 15 * 86400000 &&
    careDay(e.time) >= start;
  const meals = events.filter((e) => e.type === "meal" && eligible(e));
  const days = new Set();
  for (const e of events) {
    if (!isMed(e) || !eligible(e)) continue;
    const day = careDay(e.time);
    if (
      meals.some(
        (m) =>
          m.loggedBy === e.loggedBy &&
          Math.abs(m.time - e.time) <= 5 * minute &&
          careDay(m.time) === day,
      )
    )
      days.add(day);
    if (days.size >= 3) return recent;
  }
  return [];
}

export function nearbyMedLogs(events, at, now) {
  return events
    .filter(
      (e) =>
        isMed(e) &&
        e.time <= now &&
        hasClock(e) &&
        Math.abs(at - e.time) <= 15 * minute,
    )
    .sort((a, b) => b.time - a.time);
}

// Only offer an empty, timed log belonging to the active caregiver. If
// there are two close together let them choose the exact one themselves.
export function recentPhotoTargets(events, person, now) {
  if (!partnerOf(person)) return [];
  return events
    .filter(
      (e) =>
        e.type === "poop" &&
        e.id &&
        e.loggedBy === person &&
        !e.deletedAt &&
        !e.historical &&
        (e.source === "manual" || (!e.source && e.pending)) &&
        !e.photos?.length &&
        hasClock(e) &&
        e.time <= now &&
        now - e.time <= 12 * 60 * minute,
    )
    .sort((a, b) => b.time - a.time)
    .slice(0, 2);
}
export function samePhotoTarget(original, row, added = []) {
  if (
    !original ||
    !row ||
    row.deletedAt ||
    row.id !== original.id ||
    row.type !== original.type ||
    row.time !== original.time ||
    row.loggedBy !== original.loggedBy
  )
    return false;
  const photos = new Set([
    ...(original.photos || []).map((p) => p.id),
    ...added,
  ]);
  return (
    (row.photos?.length || 0) === photos.size &&
    (row.photos || []).every((p) => photos.has(p.id))
  );
}
