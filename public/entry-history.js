import { hasClock } from "./care-context.js?v=4.39";
import { isCarePhoto } from "./keepsakes.js?v=4.39";
import { usable, recordDay } from "./lifetime.js?v=4.39";
import { localParts } from "./insights.js?v=4.39";

// Keep the clocks of a backdated log in the right position, regardless
// of which phone uploaded it or when the photo was attached.
const timed = (e, now) =>
  e &&
  isCarePhoto(e) &&
  usable(e) &&
  !e.provenance?.uncertainType &&
  hasClock(e) &&
  e.time <= now;

function sameKind(events, entry, now) {
  return events
    .filter((e) => e.type === entry.type && timed(e, now))
    .sort(
      (a, b) => b.time - a.time || String(a.id).localeCompare(String(b.id)),
    );
}

export function entryHistory(events, entry, now = Date.now()) {
  if (!timed(entry, now)) return null;
  const list = sameKind(events, entry, now);
  const index = list.findIndex((e) => e.id === entry.id);
  if (index === -1) return null;
  const day = localParts(entry.time).day;
  return {
    previous: list[index + 1],
    next: list[index - 1],
    day: day === recordDay(entry) ? day : "",
    compare: entry.photos?.length
      ? list.find((e) => e.time < entry.time && e.photos?.length)?.photos[0].id
      : undefined,
  };
}

// The care reader is separate from album filters. The user started from a
// specific log. Only its own pictures and pictures from older matching logs
// can enter the comparison, including after a partner edits the time.
export function entryFrames(events, id, type, now = Date.now()) {
  const entry = events.find((e) => e.id === id && e.type === type);
  if (!timed(entry, now)) return [];
  const earlier = sameKind(events, entry, now).filter(
    (e) => e.time < entry.time && e.photos?.length,
  );
  return [entry, ...earlier].flatMap((event) =>
    (event.photos || []).map((photo) => ({
      event,
      photo,
      time: event.time,
      day: recordDay(event),
    })),
  );
}
