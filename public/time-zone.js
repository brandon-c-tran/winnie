// Per-device clock. The server and the shared reminder calendar keep their
// own Pacific day. Never rewrite stored timestamps to change this view.
export const PACIFIC = "America/Los_Angeles";
export const CENTRAL = "America/Chicago";
export const MOUNTAIN = "America/Denver";
const zoneNames = new Map([
  [PACIFIC, ["Pacific", "PT"]],
  [MOUNTAIN, ["Mountain", "MT"]],
  [CENTRAL, ["Central", "CT"]],
  ["America/New_York", ["Eastern", "ET"]],
  ["Pacific/Honolulu", ["Hawaii", "HST"]],
  ["America/Phoenix", ["Arizona", "MST"]],
  ["America/Anchorage", ["Alaska", "AK"]],
  ["UTC", ["UTC", "UTC"]],
]);
const formatters = new Map();
const history = new Map();
const two = (n) => String(n).padStart(2, "0");
const styles = {
  wall: {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  },
  time: { hour: "numeric", minute: "2-digit" },
  short: { month: "short", day: "numeric" },
  date: { month: "short", day: "numeric", year: "numeric" },
  zone: { timeZoneName: "short", hour: "numeric" },
};
function formatter(zone, style) {
  const key = style + "/" + zone;
  if (!formatters.has(key)) {
    const value = new Intl.DateTimeFormat("en-US", {
      ...styles[style],
      timeZone: zone,
    });
    if (formatters.size > 100) formatters.clear();
    formatters.set(key, value);
  }
  return formatters.get(key);
}
export function validZone(zone) {
  if (typeof zone !== "string" || !/^[a-zA-Z0-9_+/-]{1,80}$/.test(zone))
    return false;
  try {
    formatter(zone, "wall");
    return true;
  } catch {
    return false;
  }
}
export function deviceZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return validZone(zone) ? zone : PACIFIC;
}
export function zoneName(zone) {
  return (
    zoneNames.get(zone)?.[0] || zone.split("/").at(-1).replaceAll("_", " ")
  );
}
export function zoneTag(zone, time = Date.now()) {
  return (
    zoneNames.get(zone)?.[1] ||
    formatter(zone, "zone")
      .formatToParts(time)
      .find((p) => p.type === "timeZoneName")?.value ||
    zoneName(zone)
  );
}

export function resolveClocks(choice = {}, device = deviceZone()) {
  const primary = validZone(choice?.primary) ? choice.primary : "auto";
  const secondary =
    ["off", "auto", "phone"].includes(choice?.secondary) ||
    validZone(choice?.secondary)
      ? choice.secondary
      : "auto";
  const zone = primary === "auto" ? device : primary;
  const other =
    secondary === "auto"
      ? zone === PACIFIC
        ? device
        : PACIFIC
      : secondary === "phone"
        ? device
        : secondary;
  return {
    primary,
    secondary,
    device,
    zone,
    other: other === zone || other === "off" ? null : other,
  };
}

// Only the PWA switches this clock. Tests and shared Node modules start
// on the original household calendar, independent of the server locale.
export let clocks = resolveClocks({}, PACIFIC);
export function setClocks(choice, device) {
  clocks = resolveClocks(choice, device);
  return clocks;
}
export function partsAt(time, zone = clocks.zone) {
  const instant = +time;
  const cached = zone === clocks.zone;
  if (cached && history.get(instant)?.zone === zone)
    return history.get(instant).parts;
  const p = {};
  for (const { type, value } of formatter(zone, "wall").formatToParts(instant))
    if (type !== "literal") p[type] = value;
  const parts = {
    day: `${p.year}-${p.month}-${p.day}`,
    minute: Number(p.hour) * 60 + Number(p.minute),
  };
  if (cached) {
    if (history.size > 30000) history.clear();
    history.set(instant, { zone, parts });
  }
  return parts;
}
export const viewDay = (time = Date.now()) => partsAt(time).day;
export const timeAt = (time, zone = clocks.zone) =>
  formatter(zone, "time").format(time);
export const dateAt = (time, zone = clocks.zone) =>
  formatter(zone, "date").format(time);
export const shortDateAt = (time, zone = clocks.zone) =>
  formatter(zone, "short").format(time);
export const labelDay = (day) => dateAt(Date.parse(day + "T12:00Z"), "UTC");
export function wallTime(time, zone = PACIFIC) {
  const { day, minute } = partsAt(time, zone);
  return `${day}T${two(Math.floor(minute / 60))}:${two(minute % 60)}`;
}
export const viewTime = (time) => wallTime(time, clocks.zone);
export function offsetMinutes(time, zone) {
  const wall = wallTime(time, zone);
  return Date.parse(wall + ":00Z") / 60000 - Math.floor(time / 60000);
}
// Preserve a camera's explicit numeric offset without assuming it identifies
// a region. A recorded offset can resolve a fall-back hour on its own.
export function fixedOffsetInstant(wall, offset) {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) ||
    !/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(offset)
  )
    return NaN;
  const minutes =
    (offset[0] === "-" ? -1 : 1) *
    (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4)));
  const time = Date.parse(wall + ":00" + offset);
  return Number.isFinite(time) &&
    wallTime(time + minutes * 60000, "UTC") === wall
    ? time
    : NaN;
}
// A wall time can name zero, one, or two instants. Check actual offsets
// on both sides of the requested date, including half-hour changes.
export function wallInstants(wall, zone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) || !validZone(zone))
    return [];
  const naive = Date.parse(wall + ":00Z");
  if (!Number.isFinite(naive)) return [];
  const offsets = new Set(
    [-36, 0, 36].map((hours) => offsetMinutes(naive + hours * 3600000, zone)),
  );
  return [...offsets]
    .map((offset) => naive - offset * 60000)
    .filter((t) => wallTime(t, zone) === wall)
    .sort((a, b) => a - b);
}
// Find the start even for zones that advance at midnight. In a skipped
// date both bounds land on the next day, leaving an empty interval.
export function midnight(day, zone = clocks.zone) {
  const [start] = wallInstants(day + "T00:00", zone);
  if (start !== undefined) return start;
  const noon = Date.parse(day + "T12:00Z");
  let lo = noon / 60000 - 36 * 60,
    hi = noon / 60000 + 36 * 60;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (partsAt(mid * 60000, zone).day < day) lo = mid + 1;
    else hi = mid;
  }
  return hi * 60000;
}
export function convertedTime(time, zone, from = clocks.zone) {
  const day = partsAt(time, zone).day;
  const label =
    day !== partsAt(time, from).day ? shortDateAt(time, zone) + ", " : "";
  return label + timeAt(time, zone) + " " + zoneTag(zone, time);
}
