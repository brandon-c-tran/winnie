import { eventPosition, placeName } from "./places.js?v=4.35";
import { localParts } from "./insights.js?v=4.35";
import { advanceDay } from "./care-plans.js?v=4.35";

// The log may contain an unfinished walk and sleep at the same time. Neither
// one should block access to the other or imply an end time we don't know.
export function openTimer(events, kind, now = Date.now()) {
  return events.find(
    (e) =>
      !e.deletedAt &&
      !e.historical &&
      e.end_time == null &&
      e.time <= now &&
      (kind === "walk"
        ? e.type === "walk"
        : ["nap", "slumber"].includes(e.type)),
  );
}
export const overdue = (entry, now = Date.now()) =>
  !!entry && entry.end_time == null && now - entry.time >= 36 * 3600000;

// In San Francisco 08:00 UTC is midnight or 1am, before either DST change.
// Use the next *calendar* midnight so the strip spans 23 or 25 hours on
// transition days. All six-hour marks after midnight use the noon offset.
function midnight(day) {
  const anchor = Date.parse(day + "T08:00:00Z");
  return anchor - localParts(anchor).minute * 60000;
}
export function dayWindow(day) {
  const start = midnight(day),
    end = midnight(advanceDay(day, 1, "day"));
  const percent = (time) =>
    Math.max(0, Math.min(100, (100 * (time - start)) / (end - start)));
  const marks = [0, ...[18, 12, 6].map((h) => percent(end - h * 3600000)), 100];
  return { start, end, percent, marks };
}

export function latestCare(events, now = Date.now()) {
  const result = { pee: undefined, poop: undefined, meal: undefined, sleep: undefined };
  let running;
  for (const e of events) {
    if (e.deletedAt || !Number.isFinite(e.time) || e.time > now) continue;
    if (e.type === "pee" || e.type === "poop" || e.type === "meal") {
      if (!result[e.type] || result[e.type].time < e.time) result[e.type] = e;
    } else if (e.type === "nap" || e.type === "slumber") {
      if (!result.sleep || result.sleep.time < e.time) result.sleep = e;
      if (!e.historical && e.end_time == null && (!running || running.time < e.time)) running = e;
    }
  }
  if (running) result.sleep = running;
  return result;
}
export function elapsed(time, now = Date.now()) {
  if (!Number.isFinite(time) || time > now) return "Time unknown";
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440)
    return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""} ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}
export function validPin(pin) {
  return (
    pin &&
    Number.isFinite(pin.lat) &&
    Math.abs(pin.lat) <= 90 &&
    Number.isFinite(pin.lng) &&
    Math.abs(pin.lng) <= 180 &&
    Number.isFinite(pin.accuracy) &&
    pin.accuracy >= 0 &&
    Number.isFinite(pin.capturedAt) &&
    pin.capturedAt > 0
  );
}
export function mapURL(event) {
  const pin = eventPosition(event);
  if (pin)
    return `https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`;
  return placeName(event)
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeName(event))}`
    : null;
}
export function canCaptureHere(event, now = Date.now()) {
  return event.time <= now && now - event.time <= 15 * 60000;
}
export function capturePlace(geo = navigator.geolocation) {
  return new Promise((resolve, reject) => {
    if (!geo)
      return reject(
        new Error("Location is unavailable. You can still name the place."),
      );
    geo.getCurrentPosition(
      (position) => {
        const pin = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          capturedAt: position.timestamp,
        };
        if (
          !validPin(pin) ||
          Date.now() - pin.capturedAt > 60000 ||
          pin.capturedAt > Date.now() + 60000
        )
          return reject(
            new Error(
              "Could not get a fresh location. Try again or name the place.",
            ),
          );
        resolve(pin);
      },
      (error) =>
        reject(
          new Error(
            error.code === 1
              ? "Location permission was not granted. You can still name the place."
              : "Could not find your location. Try again or name the place.",
          ),
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
    );
  });
}
