// Replays follow the same San Francisco day as Today. They never start
// timers or complete care. An entry without a known clock stays untimed.
import { localParts } from "./insights.js?v=4.33";
import { advanceDay } from "./care-plans.js?v=4.33";
import { winniePhotos } from "./keepsakes.js?v=4.33";
import { usable } from "./lifetime.js?v=4.33";

export const untimed = (e) =>
  ["date", "day", "unknown", "interval"].includes(e.time_precision);

function recorded(e, now) {
  return usable(e) && Number.isFinite(e.time) && e.time <= now;
}

export function replayDays(events, now) {
  const days = new Map();
  for (const e of events) {
    if (!recorded(e, now)) continue;
    const day = localParts(e.time).day;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(e);
  }
  return days;
}

// Keep each seven-day window steady while its selected day changes.
export function weekOf(selected, today, events, now) {
  const offset = Math.round(
    (Date.parse(today) - Date.parse(selected)) / 86400000,
  );
  const last = advanceDay(today, -7 * Math.floor(offset / 7), "day");
  const week = Array.from({ length: 7 }, (_, i) => ({
    day: advanceDay(last, i - 6, "day"),
    count: 0,
  }));
  const byDay = new Map(week.map((d) => [d.day, d]));
  for (const e of events) {
    if (!recorded(e, now)) continue;
    const bucket = byDay.get(localParts(e.time).day);
    if (bucket) bucket.count++;
  }
  return week;
}

export function orderedDay(records) {
  return [...records].sort(
    (a, b) => Number(untimed(a)) - Number(untimed(b)) || a.time - b.time,
  );
}

export function illustration(e) {
  const pose =
    {
      meal: "eat",
      pee: "happy",
      poop: "happy",
      grooming: "scratch",
      enrichment: "bow",
      moment: "greet",
      note: "tilt",
      outing: "walk",
      travel: "walk",
      medication: "tilt",
    }[e.type] || "sit";
  const harness = ["pee", "poop", "walk", "outing", "travel"].includes(e.type);
  return {
    epoch: untimed(e) ? Date.parse(localParts(e.time).day + "T20:00Z") : e.time,
    illustration: pose,
    walk: e.type === "walk",
    sleep: ["nap", "slumber"].includes(e.type) ? e.type : null,
    outfit: harness ? "harness" : "bandanna",
    notes: 0,
    lights: false,
  };
}

export function replayPhoto(e, preferred) {
  const photos = winniePhotos(e);
  return (
    photos.find((p) => p.id === preferred)?.id ||
    photos.find((p) => p.id)?.id ||
    null
  );
}
