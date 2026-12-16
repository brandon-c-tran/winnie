import { isCarePhoto } from "./keepsakes.js?v=4.39";
import { ageAt, recordDay, selectedPhotos, usable } from "./lifetime.js?v=4.39";
import { hasClock } from "./care-context.js?v=4.39";

const longDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "long",
  day: "numeric",
});
const monthKey = (row) => row.day.slice(0, 7);

// A care picture belongs to its entry, even when it was attached later.
// A keepsake belongs to its capture day, even across a change of timezone.
export function photoHistory(
  events,
  { care = false, type = "all", collection = null } = {},
) {
  const rows = care
    ? events
        .filter(
          (e) =>
            !e.deletedAt &&
            isCarePhoto(e) &&
            (type === "all" || e.type === type),
        )
        .flatMap((event) =>
          (event.photos || []).map((photo) => ({
            event,
            photo,
            day: recordDay(event),
            time: event.time,
          })),
        )
    : selectedPhotos(events).filter(
        (row) => !collection || collection.has(row.photo.id),
      );
  return rows.sort((a, b) => b.day.localeCompare(a.day) || b.time - a.time);
}

export function dateMatches(day, query) {
  if (!query) return true;
  const date = longDate.format(new Date(day + "T12:00Z")).toLowerCase();
  return (
    day.includes(query) ||
    date.includes(query) ||
    ageAt(day).toLowerCase().includes(query)
  );
}

export function photoPeriod(rows, month) {
  const months = [...new Set(rows.map(monthKey))].sort().reverse();
  const filtered = month ? rows.filter((row) => monthKey(row) === month) : rows;
  return { months, rows: filtered };
}

// Show context only when the order of logs is clear. A photo alone says
// nothing about food, digestion or causation. Never guess through a missing clock.
export function previousMeal(events, entry) {
  if (
    entry.type !== "poop" ||
    !hasClock(entry) ||
    entry.time_precision === "approx" ||
    !usable(entry) ||
    entry.provenance?.uncertainType
  )
    return null;
  let latest = null;
  const day = recordDay(entry);
  for (const event of events) {
    if (event.type !== "meal" || !usable(event)) continue;
    if (!hasClock(event)) {
      if (recordDay(event) === day) return null;
      continue;
    }
    if (event.time > entry.time || entry.time - event.time > 86400000) continue;
    if (!latest || latest.time < event.time) latest = event;
  }
  if (
    !latest ||
    latest.time === entry.time ||
    latest.time_precision === "approx" ||
    latest.provenance?.uncertainType ||
    !latest.foods?.length ||
    events.some(
      (e) =>
        e !== latest &&
        e.type === "meal" &&
        usable(e) &&
        (e.time === latest.time ||
          (!hasClock(e) && recordDay(e) === recordDay(latest))),
    )
  )
    return null;
  return latest;
}
