import {
  chapters,
  recordDay,
  BIRTHDAY,
  HOMECOMING,
} from "./lifetime.js?v=4.39";
import { hasClock } from "./care-context.js?v=4.39";
import { localParts } from "./insights.js?v=4.39";

// Day pages use local calendar dates from the original records. The SF
// room replay is offered only when the two calendars agree for a log.
export function journalMonths(events, now = Date.now()) {
  const days = new Map(),
    today = localParts(now).day;
  function page(day) {
    if (!days.has(day))
      days.set(day, {
        day,
        photos: [],
        entries: [],
        title: "",
        replay: "",
        types: new Set(),
      });
    return days.get(day);
  }
  if (BIRTHDAY <= today) page(BIRTHDAY).title = "Winnie was born";
  if (HOMECOMING <= today) page(HOMECOMING).title = "Home with us";
  for (const group of chapters(events.filter((e) => e.time <= now))) {
    for (const e of group.events) {
      const day = recordDay(e);
      if (day < BIRTHDAY) continue;
      const g = page(day);
      g.entries.push(e);
      g.types.add(e.type);
      if (e.milestone && !g.title) g.title = e.milestone;
    }
    for (const photo of group.photos) {
      if (photo.day < BIRTHDAY || photo.time > now) continue;
      page(photo.day).photos.push(photo);
    }
  }
  const months = new Map();
  for (const day of [...days.keys()].sort()) {
    const key = day.slice(0, 7),
      g = days.get(day);
    if (!months.has(key)) months.set(key, new Map());
    g.entries.sort(
      (a, b) => Number(hasClock(b)) - Number(hasClock(a)) || a.time - b.time,
    );
    g.replay = g.entries.find((e) => localParts(e.time).day === day)?.id || "";
    months.get(key).set(day, g);
  }
  return months;
}

export function journalGrid(month) {
  const start = new Date(month + "-01T12:00Z");
  const end = new Date(start);
  end.setUTCMonth(start.getUTCMonth() + 1, 0);
  return [
    ...Array(start.getUTCDay()).fill(null),
    ...Array.from(
      { length: end.getUTCDate() },
      (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
    ),
  ];
}
