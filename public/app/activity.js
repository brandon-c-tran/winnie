// Hooks know only fixed action names. Never persist an input value, event
// object, URL, free-form error, account/device identifier, or a location.
import { careDay } from "../care-plans.js?v=4.38";
import { createActivityStore, screenLayout } from "../activity.js?v=4.38";
const release = new URL(import.meta.url).searchParams.get("v");
const layout = () => screenLayout(innerWidth, innerHeight);
let store,
  key,
  enabled = false,
  lastInput = 0,
  previousLayout,
  seen = new Set(),
  used = new Set();
let observer,
  watched = new Map(),
  unavailable = false;
let searchTimers = {};
let screen = "today",
  lastDay;
export function activityScreen(name) {
  screen = name;
}
function control(el) {
  if (!el.closest("#today-view,#plans-view,#story-view,#wrapped-view")) return [];
  if (el.closest("#story-navigation,#story-back,[data-tab]")) return [];
  return ["use_" + screen];
}
export function track(...names) {
  if (!enabled || !store) return;
  try {
    store.record(careDay(), release, layout(), ...names);
  } catch {
    unavailable = true;
  }
}

function reset() {
  seen.clear();
  used.clear();
  lastInput = 0;
  for (const t of Object.values(searchTimers)) clearTimeout(t);
  searchTimers = {};
  observer?.disconnect();
  watched.clear();
}

export function activityProfile(session, count, persist = true) {
  const next = session
    ? "winnie:nav:" + session.home + ":" + session.person
    : null;
  if (next === key) {
    if (enabled !== count) setCounting(count);
    return;
  }
  reset();
  screen = "today";
  store?.close();
  store = null;
  key = next;
  enabled = false;
  unavailable = false;
  if (!session) return;
  let factory;
  try {
    if (persist) factory = indexedDB;
  } catch {
    /* In-memory counters only. */
  }
  store = createActivityStore(factory, session);
  previousLayout = layout();
  setCounting(count);
  track("launch");
}

export async function setCounting(count) {
  enabled = !!count;
  reset();
  if (!enabled && store) {
    const report = document.getElementById("activity-report");
    if (report) {
      report.onclick = null;
      report.textContent = "Counting is off.";
      document.getElementById("nav-menu")?.close();
    }
    const current = store;
    const erased = await current.clear();
    if (current === store) unavailable = !erased;
  } else if (enabled) refreshCards();
}
window.addEventListener("storage", (event) => {
  if (!key || event.key !== key) return;
  try {
    const active = JSON.parse(event.newValue)?.enabled !== false;
    if (active !== enabled) void setCounting(active);
  } catch {
    /* Invalid preferences are not an instruction to start counting. */
  }
});

export async function readActivity() {
  const current = store;
  if (enabled && current) {
    const data = await current.read(careDay());
    if (current === store && enabled) return { ...data, enabled: true };
  }
  return { available: !unavailable, enabled: false, rows: [] };
}
function currentCard(el) {
  if (el.id === "meal-repeat") return "repeat";
  if (el.id === "partner-catchup") return "recap";
  if (el.id === "wrapped") return "wrapped";
  if (el.id === "weekly-chart") return "weekly";
  if (el.hasAttribute("data-review-walk")) return "walk";
  if (el.hasAttribute("data-spot-morning")) return "morning";
  if (el.hasAttribute("data-nearby")) return "nearby";
}
// Identifiers stay in memory solely to prevent re-rendering a card or
// scrolling back to it from multiplying its impressions and opens.
function noteCard(el, action = false) {
  if (!enabled) return;
  const name = currentCard(el);
  if (!name || el.hidden) return;
  const id =
    el.dataset.source || el.dataset.recap || el.dataset.reviewWalk || el.dataset.spotMorning || el.dataset.nearby || "";
  const day = careDay();
  if (day !== lastDay) {
    lastDay = day;
    seen.clear();
    used.clear();
  }
  const token = [day, name, id].join("/");
  const names = [];
  if (!seen.has(token)) {
    seen.add(token);
    names.push("seen_" + name);
  }
  if (action && !used.has(token)) {
    used.add(token);
    names.push("used_" + name);
  }
  if (names.length) track(...names);
}
function visible(el) {
  return (
    !document.hidden &&
    el.isConnected &&
    !document.querySelector("dialog[open]")
  );
}
export function refreshCards() {
  if (!enabled || !("IntersectionObserver" in window)) return;
  try {
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target;
          if (!watched.has(el)) continue;
          watched.set(el, e.isIntersecting && e.intersectionRatio >= 0.5);
          if (watched.get(el) && visible(el)) noteCard(el);
        }
      },
      { threshold: [0, 0.5] },
    );
    const targets = new Set(
      document.querySelectorAll(
        "#meal-repeat,#recent-place .spot-row,#weekly-chart,#wrapped,#partner-catchup",
      ),
    );
    for (const el of watched.keys())
      if (!targets.has(el)) {
        observer.unobserve(el);
        watched.delete(el);
      }
    for (const el of targets) {
      if (!watched.has(el)) {
        watched.set(el, false);
        observer.observe(el);
      } else if (watched.get(el) && visible(el) && el.getClientRects().length)
        noteCard(el);
    }
  } catch {
    /* A missing observer must never interrupt logging. */
  }
}
document.addEventListener("close", refreshCards, true);
document.addEventListener("visibilitychange", refreshCards);
function input() {
  if (!enabled) return;
  const now = Date.now();
  if (!lastInput || now - lastInput >= 1800000) track("session");
  lastInput = now;
}
window.addEventListener("resize", () => {
  if (!enabled) return;
  const next = layout();
  if (previousLayout !== next) {
    previousLayout = next;
    track("rotation");
  }
});
const clicks = [
  ["#shortcut-tab", "shortcut"],
  ["[data-pin-page]", "pin"],
  ['#week-period [data-period="evening"][aria-pressed="false"]', "week_evening"],
  ['#week-period [data-period="morning"][aria-pressed="false"]', "week_morning"],
  ['[data-week-type="pairs"]', "pair_week"],
  ["[data-replay-pair]", "pair_replay"],
  ["[data-quality]", "quality"],
  ["[data-care-action]", "plan_action"],
  ["[data-city],[data-outing],[data-trip-step]", "place_detail"],
  ["[data-insights-view]", "insight_change"],
  ["[data-browse-photo]", "album_browse"],
  ["#print-compare[aria-pressed=false]", "album_compare"],
  ["[data-source-entry]", "album_source"],
  ["#journal-older,#journal-newer", "journal_month"],
  ["[data-journal-day]", "journal_day"],
  ["[data-journal-source]", "journal_source"],
  ["[data-time-window][aria-pressed=false]", "time_window"],
  ["#time-entry,#time-play,[data-clock-source]", "time_source"],
  ["[data-evidence]", "evidence"],
  ["#year-link", "year_link"],
  ["#wrap-next,#wrap-prev,[data-chapter-index]", "chapter"],
  ["[data-together-step],.together-entry","shared_day"],
  [".city-stamp", "city_replay"],
  ["[data-spot-day]", "spot_replay"],
  ["#rewind,#forward,#replay-prev,#replay-next,[data-frame]", "scrub"],
  ["#replay-source", "replay_detail"],
  ["#console-history [data-open]", "console_entry"],
  ["#story-items [data-open]", "logbook_detail"],
  ['#with-photos[aria-pressed="false"]', "photos_filter"],
  ["#day-prev,#day-next,[data-week-date]", "day"],
];
document.addEventListener(
  "click",
  (ev) => {
    if (!enabled || !ev.isTrusted || ev.target.closest("#activity-report"))
      return;
    const el = ev.target.closest("button,a,summary,select");
    if (!el) return;
    input();
    const events = ["interaction", ...control(el)];
    for (const [selector, name] of clicks)
      if (el.matches(selector)) events.push(name);
    track(...events);
    const card = el.closest("#week-period")
      ? document.getElementById("weekly-chart")
      : el.closest("#meal-repeat,#recent-place .spot-row,#weekly-chart,#wrapped,#partner-catchup");
    if (card) noteCard(card, true);
  },
  true,
);
document.addEventListener(
  "change",
  (ev) => {
    if (!enabled || !ev.isTrusted) return;
    if (ev.target.matches('input[type="date"],input[type="range"]')) {
      const actions = control(ev.target);
      if (actions.length) track(...actions);
    }
    if (ev.target.id === "wrap-year") {
      track("year_change");
      noteCard(document.getElementById("wrapped"), true);
    }
    if (ev.target.matches("#history-from,#history-to,#history-type"))
      track("filter");
    if (ev.target.id === "scrub") track("scrub");
    if (ev.target.id === "day-picker") track("day");
    if (ev.target.id === "journal-month") track("journal_month");
    if (ev.target.id === "wrap-day")
      noteCard(document.getElementById("wrapped"), true);
  },
  true,
);
document.addEventListener(
  "input",
  (ev) => {
    if (!enabled || !ev.isTrusted) return;
    const field = ev.target;
    if (!field.matches("#story-search,#photo-search")) return;
    const metric = field.id === "story-search" ? "search" : "photo_search";
    clearTimeout(searchTimers[metric]);
    if (!field.value.trim()) return;
    const actions = control(field);
    searchTimers[metric] = setTimeout(() => {
      if (!enabled || !field.value.trim()) return;
      track(metric, ...actions);
      if (metric === "search" && document.querySelector("#story-items .empty"))
        track("no_results");
    }, 500);
  },
  true,
);
window.addEventListener("error", (event) => {
  if (event.error) track("runtime");
});
window.addEventListener("unhandledrejection", () => track("rejection"));
