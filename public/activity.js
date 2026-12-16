// Only these counters, SF days, app releases and coarse layouts can be stored
// or exported. No arbitrary properties and no individual event stream.
import { advanceDay, validDay } from "./care-plans.js?v=4.39";

export const retention = 180;
export const layoutNames = {
  phone: "Phone",
  landscape: "Short landscape",
  upright: "Upright",
  book: "Book",
};
export function screenLayout(w, h) {
  if (w > h && w >= 568)
    return w >= 640 && h >= 520 ? "book" : "landscape";
  return w >= 600 && h >= w ? "upright" : "phone";
}
export const tools = {
  today: "Today",
  logbook: "Logbook",
  plans: "Plans",
  insights: "Insights",
  timeline: "Timeline",
  places: "Places",
  photos: "Photos",
  settings: "Settings",
};
export const cards = {
  repeat: "One-tap meal offers",
  recap: "Caregiver updates",
  morning: "Morning comparison",
  nearby: "Nearby history",
  walk: "Possible walk",
  weekly: "This week",
  wrapped: "Wrapped",
};
export const groups = {
  Activity: {
    launch: "App loads",
    session: "Sessions with input",
    interaction: "Taps or keyboard activations",
    pin: "Shortcut changes",
    shortcut: "Shortcut taps",
    rotation: "Layout changes",
  },
  Screens: Object.fromEntries(
    Object.entries(tools).map(([k, v]) => ["open_" + k, v + " opens"]),
  ),
  "Screen actions": Object.fromEntries(
    Object.entries(tools)
      .filter(([k]) => k !== "settings")
      .map(([k, v]) => ["use_" + k, v + " control actions"]),
  ),
  "Care log": {
    quick: "Quick log choices",
    meal_picker: "Meal picker opens",
    meal_repeat: "One-tap repeat saves",
    meal_repeat_check: "Repeat shortcuts sent to the picker",
    meal_times: "Meal history opened",
    meal_previous: "Previous meals opened",
    meal_check: "Possible repeat meals reviewed",
    meal_another: "Second meals confirmed",
    meal_earlier: "Past meals saved from the picker",
    early: "Earlier opens",
    early_saved: "Earlier saves",
    entry_form: "Entry forms opened",
    entry_saved: "Entry forms saved",
    created: "Care entries saved",
    pee: "Pee saves",
    poop: "Poop saves",
    meal: "Meal saves",
    walk: "Walk saves",
    sleep: "Sleep saves",
    other: "Other care saves",
    moment: "Photo moments saved",
    photo: "Photos attached",
    camera_direct: "Quick camera requests",
    camera_cancel: "Quick camera cancellations",
    camera_saved: "Photos saved from quick camera",
    quality: "Consistency taps",
    undo: "Undos completed",
    undo_changed: "Undo stopped to review a changed log",
    time_open: "Quick time changes opened",
    time_saved: "Quick time changes saved",
    deleted: "Entry removals including undos",
    restored: "Entries restored",
    detail: "Entry details opened",
    edit: "Entry edits saved",
    timer_end: "Timers finished",
    plan_action: "Reminder actions",
    calendar: "Calendar opens",
  },
  "Finding entries": {
    search: "Logbook searches",
    no_results: "Searches with no results",
    filter: "Type or date filter changes",
    photos_filter: "With photos selected",
    logbook_detail: "Logbook results opened",
    day: "Day selections",
    photo_search: "Photo searches",
    album_browse: "Album photos opened",
    album_compare: "Photo comparisons started",
    album_source: "Original entries opened from photos",
    journal_month: "Calendar month changes",
    journal_day: "Timeline days opened",
    journal_source: "Timeline entries opened",
    time_window: "Morning or evening selected in Insights",
    time_source: "Logs opened from time charts",
    place_detail: "Destination selections",
    insight_change: "Analysis view changes",
    evidence: "Evidence opened",
  },
  "Suggestions and stories": {
    ...Object.fromEntries(
      Object.entries(cards).flatMap(([k, v]) => [
        ["seen_" + k, v + " shown"],
        ["used_" + k, v + " used"],
      ]),
    ),
    walk_review: "Walk time reviews",
    walk_saved: "Suggested walks saved",
    walk_dismiss: "Walk suggestions dismissed",
    fix_start: "Location requests",
    fix_saved: "Pins saved",
    fix_failed: "Location failures",
    fix_cancel: "Location requests set aside",
    year_link: "Wrapped links tapped",
    year_change: "Wrapped year changes",
    open_wrapped: "Year views opened",
    use_wrapped: "Year view interactions",
    year_card: "Year cards previewed",
    year_card_save: "Year card saves and shares",
    shared_day: "Shared days explored",
    chapter: "Wrapped page turns",
    spot_replay: "Morning chart replays",
    city_replay: "City replays",
    replay: "Day Replays opened",
    console_entry: "Earlier logs opened beside the room",
    room_preview: "Room previews opened",
    room_change: "Room styles applied",
    fetch_play: "Caterpillar games started",
    log_neighbor: "Earlier or later logs opened from entries",
    log_replay: "Day replays opened from entries",
    log_compare: "Photo comparisons started from logs",
    photo_zoom: "Photos opened full screen",
    recap_open: "Caregiver recaps opened",
    recap_detail: "Entries opened from a recap",
    week_evening: "Evening charts selected",
    week_morning: "Morning charts selected",
    pair_week: "Weekly pee and poop comparisons",
    pair_jump: "Jumps between paired logs",
    pair_replay: "Paired logs replayed",
    play: "Replay playback starts",
    scrub: "Manual replay steps",
    replay_detail: "Replay source opens",
  },
  Reliability: {
    local_fast: "Local saves under 250 ms",
    local_ok: "Local saves 250–999 ms",
    local_slow: "Local saves 1 s or longer",
    local_failed: "Local save failures",
    offline_save: "Commands queued offline",
    sync_fast: "Acknowledged in under 5 s",
    sync_wait: "Acknowledged in 5–59 s",
    sync_slow: "Acknowledged after 1 min",
    sync_blocked: "Commands needing review",
    sync_kept_shared: "Chose shared version",
    sync_kept_local: "Chose pending change",
    sync_failure: "Sync interruptions",
    sync_recovery: "Sync recoveries",
    handled: "Errors shown to you",
    runtime: "Unexpected app errors",
    rejection: "Unhandled promise failures",
  },
};
export const dictionary = Object.assign({}, ...Object.values(groups));

const validDimensions = (day, release, layout) =>
  validDay(day) &&
  typeof release === "string" &&
  /^\d{1,4}\.\d{1,4}(\.\d{1,4})?$/.test(release) &&
  typeof layout === "string" &&
  Object.hasOwn(layoutNames, layout);
const validCount = (n) => Number.isSafeInteger(n) && n > 0 && n <= 1000000;
function cleanCounts(input) {
  const counts = {};
  for (const [name, n] of Object.entries(input || {}))
    if (Object.hasOwn(dictionary, name) && validCount(n)) counts[name] = n;
  return counts;
}
export function cleanRows(rows, today) {
  const from = advanceDay(today, 1 - retention, "day");
  const result = [];
  for (const raw of rows) {
    const { day, release, layout } = raw || {};
    if (!validDimensions(day, release, layout) || day < from || day > today)
      continue;
    const counts = cleanCounts(raw.counts);
    if (Object.keys(counts).length)
      result.push({ day, release, layout, counts });
  }
  return result.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.release.localeCompare(b.release) ||
      a.layout.localeCompare(b.layout),
  );
}

export function summarize(rows, today, period = 28) {
  const n = [7, 28, 90].includes(period) ? period : 28;
  const safe = cleanRows(rows, today);
  function windowEnding(end) {
    const start = advanceDay(end, 1 - n, "day");
    const byDay = new Map(),
      totals = {},
      days = {},
      layouts = {},
      versions = {};
    for (const row of safe) {
      if (row.day < start || row.day > end) continue;
      if (!byDay.has(row.day)) byDay.set(row.day, {});
      const date = byDay.get(row.day);
      for (const [name, count] of Object.entries(row.counts)) {
        if (!date[name]) days[name] = (days[name] || 0) + 1;
        date[name] = (date[name] || 0) + count;
        totals[name] = (totals[name] || 0) + count;
        for (const [table, key] of [
          [layouts, row.layout],
          [versions, row.release],
        ]) {
          const item = (table[key] ||= {});
          item[name] = (item[name] || 0) + count;
        }
      }
    }
    const series = Array.from({ length: n }, (_, i) => {
      const day = advanceDay(start, i, "day");
      const counts = byDay.get(day) || {};
      return {
        day,
        saves: counts.created || 0,
        active: !!(counts.interaction || counts.created || counts.session),
      };
    });
    return {
      start,
      end,
      totals,
      days,
      active: series.filter((d) => d.active).length,
      series,
      layouts,
      versions,
    };
  }
  const current = windowEnding(today);
  const previous = windowEnding(advanceDay(today, -n, "day"));
  const since = safe[0]?.day || null;
  return {
    since,
    period: n,
    current,
    previous: since && since <= previous.start ? previous : null,
  };
}
export function activityExport(input, today, format = "json") {
  const rows = cleanRows(input, today);
  if (format === "csv") {
    const lines = ["day,release,layout,metric,count"];
    for (const { day, release, layout, counts } of rows)
      for (const [name, count] of Object.entries(counts))
        lines.push([day, release, layout, name, count].join(","));
    return lines.join("\r\n") + "\r\n";
  }
  return JSON.stringify(
    {
      schema: "winnie.activity.v1",
      timeZone: "America/Los_Angeles",
      scope:
        "One local profile. Days can include multiple layouts and releases. Missing days have no recorded activity.",
      retentionDays: retention,
      metrics: dictionary,
      rows,
    },
    null,
    2,
  );
}
// A separate database per local profile keeps counters out of synced care,
// backups, and photo storage. One read/write transaction per batch means
// two tabs can both increment the same day without overwriting each other.
export function createActivityStore(factory, { home, person }) {
  const name = "winnie-activity-v1:" + JSON.stringify([home, person]);
  let db,
    available = true,
    latest,
    pending,
    serial = Promise.resolve();
  const fallback = new Map();
  const ready = new Promise((resolve) => {
    try {
      const req = factory.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("daily");
      req.onsuccess = () => {
        if (!available) {
          req.result.close();
          return;
        }
        db = req.result;
        db.onversionchange = () => {
          db.close();
          available = false;
        };
        resolve();
      };
      req.onerror = req.onblocked = () => {
        available = false;
        resolve();
      };
    } catch {
      available = false;
      resolve();
    }
  });
  function run(task) {
    serial = serial
      .then(async () => {
        await ready;
        if (available) await task();
      })
      .catch(() => {
        available = false;
      });
    return serial;
  }
  function tx(mode, work) {
    return new Promise((resolve, reject) => {
      const t = db.transaction("daily", mode);
      t.oncomplete = () => resolve();
      t.onabort = t.onerror = () =>
        reject(new Error("Activity storage unavailable"));
      work(t.objectStore("daily"));
    });
  }
  function prune(today) {
    if (latest === today) return;
    latest = today;
    const from = advanceDay(today, 1 - retention, "day");
    const expired = (key) =>
      typeof key !== "string" ||
      key.slice(0, 10) < from ||
      key.slice(0, 10) > today;
    for (const key of fallback.keys()) if (expired(key)) fallback.delete(key);
    run(() =>
      tx("readwrite", (store) => {
        const req = store.getAllKeys();
        req.onsuccess = () => {
          for (const key of req.result) if (expired(key)) store.delete(key);
        };
      }),
    );
  }
  function record(day, release, layout, ...names) {
    if (!validDimensions(day, release, layout)) return;
    const keys = names.filter(
      (key) => typeof key === "string" && Object.hasOwn(dictionary, key),
    );
    if (!keys.length) return;
    prune(day);
    const key = [day, release, layout].join("/");
    function bump(row, metrics) {
      const counts = cleanCounts(row?.counts);
      for (const metric of metrics)
        counts[metric] = Math.min(1000000, (counts[metric] || 0) + 1);
      return { day, release, layout, counts };
    }
    fallback.set(key, bump(fallback.get(key),keys));
    if (!available) return;
    // A single tap emits interaction, navigation and feature counts. Write
    // them together so a quick reload doesn't lose the tail of the queue.
    if (pending?.key === key && pending.metrics.length < 256) {
      pending.metrics.push(...keys);
      return;
    }
    const batch = {key,metrics:keys};
    pending = batch;
    run(() => {
      if (pending === batch) pending = null;
      return tx("readwrite", (store) => {
        const req = store.get(key);
        req.onsuccess = () => store.put(bump(req.result,batch.metrics), key);
      });
    });
  }
  async function read(today) {
    pending = null;
    prune(today);
    let rows;
    await run(() =>
      tx("readonly", (store) => {
        const req = store.getAll();
        req.onsuccess = () => {
          rows = req.result;
        };
      }),
    );
    return { available, rows: cleanRows(rows || fallback.values(), today) };
  }
  async function clear() {
    pending = null;
    fallback.clear();
    await run(() => tx("readwrite", (store) => store.clear()));
    return available;
  }
  function close() {
    return serial.then(() => ready).then(() => db?.close());
  }
  return { record, read, clear, close };
}
