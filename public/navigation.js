// Navigation preferences & distinct open days belong only to this local
// household profile. Never add them to sync data or to a care export.
import { advanceDay } from "./care-plans.js?v=4.37";
import { localParts } from "./insights.js?v=4.37";
import { usable } from "./lifetime.js?v=4.37";

export const shortcuts = ["plans", "insights", "photos", "timeline", "places"];
const tracked = ["logbook", ...shortcuts];
const inPeriod = (day, from, today) => day >= from && day <= today;
export function navigationState(raw, today) {
  const from = advanceDay(today, -27, "day");
  const enabled = raw?.enabled !== false;
  const days = {};
  if (enabled) {
    for (const [day, list] of Object.entries(raw?.days || {})) {
      if (
        !/^\d{4}-\d\d-\d\d$/.test(day) ||
        !inPeriod(day, from, today) ||
        !Array.isArray(list)
      )
        continue;
      const visited = tracked.filter((key) => list.includes(key));
      if (visited.length) days[day] = visited;
    }
  }
  const started =
    typeof raw?.since === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(raw.since) &&
    raw.since <= today &&
    Number.isFinite(Date.parse(raw.since))
      ? raw.since
      : today;
  const since = enabled ? (started < from ? from : started) : null;
  return {
    pin: shortcuts.includes(raw?.pin) ? raw.pin : null,
    enabled,
    since,
    days,
  };
}

export function usageCounts(prefs) {
  return Object.fromEntries(
    tracked.map((key) => [
      key,
      Object.values(prefs.days).filter((list) => list.includes(key)).length,
    ]),
  );
}

// A tie or a one-off visit is weak evidence. Only suggest a shortcut,
// and leave the decision and placement stable until the person changes it.
export function suggestedShortcut(counts) {
  const [first, second] = [...shortcuts].sort((a, b) => counts[b] - counts[a]);
  return counts[first] >= 3 && counts[first] > counts[second] ? first : null;
}

export function createNavigationStore(storage, session) {
  const key = `winnie:nav:${session.home}:${session.person}`;
  let cached = null;
  let available = !!storage;
  function update(today, change = {}) {
    let previous = null;
    if (available) {
      try {
        previous = storage.getItem(key);
      } catch {
        available = false;
      }
      if (available) {
        try {
          cached = JSON.parse(previous);
        } catch {
          cached = null;
        }
      }
    }
    const prefs = navigationState(cached, today);
    if (change.pin === null || shortcuts.includes(change.pin))
      prefs.pin = change.pin;
    if (
      typeof change.enabled === "boolean" &&
      change.enabled !== prefs.enabled
    ) {
      prefs.enabled = change.enabled;
      prefs.since = prefs.enabled ? today : null;
    }
    if (!prefs.enabled) prefs.days = {};
    if (prefs.enabled && tracked.includes(change.open)) {
      const seen = (prefs.days[today] ||= []);
      if (!seen.includes(change.open)) seen.push(change.open);
    }
    cached = prefs;
    const next = JSON.stringify(prefs);
    if (available && previous !== next) {
      try {
        storage.setItem(key, next);
      } catch {
        available = false;
      }
    }
    return { ...prefs, available };
  }
  return { update };
}

// Count actual creation days. An imported record or a photo moment should
// not inflate the frequency of care logging. These totals are computed on demand.
export function sharedLogging(events, now) {
  const today = localParts(now).day,
    from = advanceDay(today, -27, "day");
  const days = new Set();
  let care = 0,
    core = 0;
  for (const e of events) {
    if (
      !usable(e) ||
      e.historical ||
      !e.loggedBy ||
      e.source !== "manual" ||
      e.type === "moment" ||
      !Number.isFinite(e.created) ||
      e.created > now ||
      e.time > now
    )
      continue;
    const day = localParts(e.created).day;
    if (!inPeriod(day, from, today)) continue;
    days.add(day);
    care++;
    if (["pee", "poop", "meal"].includes(e.type)) core++;
  }
  return { days: days.size, care, core };
}
