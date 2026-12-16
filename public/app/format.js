// Formatting helpers and type metadata. No app imports: evaluated first.
import { careTime } from "../care-context.js?v=4.37";
import { TYPES as TYPE_META } from "../icons.js?v=4.37";

export const $ = (id) => document.getElementById(id);
export const TYPES = TYPE_META;
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const person = (id) => ({ brandon: "Brandon", kim: "Kim" })[id] || "";
export function careClock(entry, now, away) {
  const { day, time } = careTime(entry, now, away);
  return day && time ? `<small>${esc(day)}</small> ${esc(time)}` : esc(day || time);
}
// Use the full bust in every placement; the separate face assets are close crops.
// Names remain text, so the artwork is decorative.
export const face = (id, size = "sm") =>
  id === "brandon" || id === "kim"
    ? `<img class="face ${size}" src="/photos/${id}-pixel.png" alt="" aria-hidden="true">`
    : "";
export const dayKey = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dateTime = (time) =>
  `${dayKey(time)}T${new Date(time).toTimeString().slice(0, 5)}`;
// Formatters are expensive to build, so each is made once.
const clockFormat = new Intl.DateTimeFormat([], {
    hour: "numeric",
    minute: "2-digit",
  }),
  dateFormat = new Intl.DateTimeFormat([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  }),
  shortDateFormat = new Intl.DateTimeFormat([], {
    month: "short",
    day: "numeric",
  });
export const clock = (time) => clockFormat.format(time);
export const dateLabel = (time) => dateFormat.format(time);
export const when = (time) => {
  const age = Date.now() - time;
  if (age < 0) return clock(time);
  if (age < 60000) return "just now";
  if (age < 3600000) return `${Math.floor(age / 60000)}m ago`;
  if (dayKey(time) === dayKey(Date.now())) return clock(time);
  return shortDateFormat.format(time);
};
export const uid = () => crypto.randomUUID();
