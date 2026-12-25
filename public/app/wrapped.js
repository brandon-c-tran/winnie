import { clocks, zoneName, zoneTag } from "../time-zone.js?v=4.40";
import { gapLabel, weeklyPairs } from "../paired-care.js?v=4.40";
import { $, esc, face, person } from "./format.js?v=4.40";
import { localParts } from "../insights.js?v=4.40";
import { hasClock } from "../care-context.js?v=4.40";
import { html } from "./ui.js?v=4.40";
import { icon, typeColor, typeIcon, TYPES } from "../icons.js?v=4.40";
import { spotChart } from "./nearby.js?v=4.40";
import { loadCities } from "../places.js?v=4.40";
import { cityYear, hasCityPin } from "../nearby.js?v=4.40";
import { eveningStart, wrapped, weekRhythm } from "../wrapped.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { paintScene, sceneColor, settleScene } from "./year-scene.js?v=4.40";
import {
  heading,
  example,
  stepper,
  album,
  food,
  walks,
  milestones,
  totals,
  mountSpread,
} from "./year-details.js?v=4.40";
import { bindYearPlayer, stopPlayback, toTop } from "./year-player.js?v=4.40";
import { openYear, paintYear, stories } from "./year-view.js?v=4.40";
import { hydratePhotos } from "./entries.js?v=4.40";
import { openReplay } from "./replay.js?v=4.40";

const names = { pee: "Pee", poop: "Poop", meal: "Meal" };
const clock = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const date = (day) =>
  new Date(day + "T12:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const monthName = (m) =>
  new Date(m + "-01T12:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    year: "numeric",
  });
const root = $("wrapped");
let opened = false;
let data,
  source,
  clockZone,
  nextChange = 0,
  chapter,
  trendType = "meal";
const picked = new Map();
const selectionKey = () =>
  [
    clocks.zone,
    data.edition,
    chapter,
    chapter === "shift" ? trendType : "",
  ].join("/");
const trend = () =>
  data.trends.find((t) => t.type === trendType) || data.trends[0];
function optionsForChapter() {
  if (chapter === "shift") return trend().points.map((p) => p.month);
  if (chapter === "album") return data.photos.slice(1).map((p) => p.photo);
  if (chapter === "ritual") return data.order.matches.map((m) => m.day);
  if (chapter === "milestones") return data.summary.milestones.map((e) => e.id);
  if (chapter === "walks") return data.summary.walks.rows.map((e) => e.id);
  if (chapter === "food") return data.summary.foods.map((e) => e.label);
  return [];
}
function selection(values) {
  const index = values.indexOf(picked.get(selectionKey()));
  if (index >= 0) return index;
  if (chapter === "ritual") return values.indexOf(dailyChoice(values));
  if (chapter === "album" || chapter === "shift") return values.length - 1;
  if (chapter === "walks") return values.indexOf(data.summary.walks.longest.id);
  return 0;
}
function weekHero(title, caption) {
  return `<div class="wrap-hero"><h3>${title}</h3><p>${caption}</p><span aria-hidden="true" class="wrap-dog"></span></div>`;
}
function glyph(type) {
  return `<span class="wrap-glyph" style="--c:${typeColor(type)}">${icon(typeIcon(type))}</span>`;
}
function dailyChoice(arr) {
  // A different real day to rediscover every day, stable across refreshes.
  return arr[Math.floor(Date.parse(data.today) / 86400000) % arr.length];
}
function ritual(_, n) {
  const { matches, count, steps, percent } = data.order;
  const morning = matches[n];
  return (
    heading(
      `${percent}% of mornings`,
      `${steps.map((s) => names[s.type]).join(" → ")}. Winnie’s most common order on ${matches.length} of ${count} mornings with all three logs.`,
    ) +
    `<div class="wrap-sequence">${steps
      .map(
        ({ type, minute }) =>
          `<div>${glyph(type)}<b>${names[type]}</b><span>${clock(minute)} AM</span></div>`,
      )
      .join(icon("right", "ic sm"))}</div>
      <p class="wrap-caption">Median first logs in ${zoneName(clocks.zone)} time</p>
      ${stepper(n, matches.length, "matching morning", example({ day: morning.day, id: morning.steps[0].id }))}
      <details><summary>Which mornings count?</summary>
        <p>All three first logs from 4 AM to noon must have distinct, known minutes. Days with missing times or ties stay out of the comparison. ${date(data.keys[0])} – ${date(data.keys.at(-1))}.</p>
      </details>`
  );
}
function shift(_, n) {
  const { type, points } = trend();
  const chosen = points[n];
  const first = points[0],
    last = points.at(-1),
    diff = last.minute - first.minute;
  const title =
    diff === 0
      ? "Same minute"
      : `${Math.abs(diff)} min ${diff > 0 ? "later" : "earlier"}`;
  const tabs = data.trends
    .map(
      (t) =>
        `<button data-trend="${t.type}" aria-pressed="${t.type === type}">${glyph(t.type)}${names[t.type]}</button>`,
    )
    .join("");
  // Space dots by calendar month and break the line at missing months.
  const monthIndex = (p) =>
    Number(p.month.slice(0, 4)) * 12 + Number(p.month.slice(5));
  const values = points.map((p) => p.minute);
  const mid = (Math.min(...values) + Math.max(...values)) / 2;
  const span = Math.max(60, Math.max(...values) - Math.min(...values));
  const xy = points.map((p) => ({
    x: Math.round(
      6 +
        (308 * (monthIndex(p) - monthIndex(first))) /
          (monthIndex(last) - monthIndex(first)),
    ),
    y: Math.round(36 - (56 * (p.minute - mid)) / span),
  }));
  const chart = `<svg viewBox="0 0 320 72" aria-hidden="true"><path d="M0 8H320M0 36H320M0 64H320" stroke="var(--line)" stroke-dasharray="4 4" />
    ${xy
      .map(({ x, y }, i) =>
        i && monthIndex(points[i]) - monthIndex(points[i - 1]) === 1
          ? `<path d="M${xy[i - 1].x} ${xy[i - 1].y}L${x} ${y}" stroke="var(--text)" stroke-width="2"/>`
          : "",
      )
      .join("")}
    <path d="M${xy[n].x} 1V71" stroke="var(--muted)" stroke-dasharray="2 3"/>
    ${xy.map(({ x, y }, i) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${i === n ? typeColor(type) : "var(--surface)"}" stroke="var(--text)" stroke-width="${i === n ? 3 : 2}"/>`).join("")}</svg>`;
  const stamp = (p) =>
    `<span>${monthName(p.month)}<b>${clock(p.minute)} AM</b></span>`;
  return (
    heading(
      title,
      `Winnie’s first morning ${names[type].toLowerCase()} log, from ${monthName(first.month)} to ${monthName(last.month)}.`,
    ) +
    `<div class="wrap-tabs">${tabs}</div><div class="wrap-line">${chart}<div>${stamp(first)}${stamp(last)}</div></div>
    <p class="wrap-caption">${clock(chosen.minute)} AM across ${chosen.count} mornings in ${monthName(chosen.month)}</p>
    ${stepper(n, points.length, "recorded month", example(chosen.example))}<details><summary>Monthly medians</summary>
    <p>First timed log between 4 AM and noon in ${zoneName(clocks.zone)} time. Each dot needs at least seven recorded mornings. A gap means fewer than seven.</p>
    ${points.map((p) => `<button class="month-median" data-replay-day="${p.example.day}" data-event="${esc(p.example.id)}"><span>${monthName(p.month)}<small>${p.count} days</small></span><b>${clock(p.minute)} AM</b>${icon("play", "ic sm")}</button>`).join("")}
    </details>`
  );
}
let pickedDay;
function chooseYearDay(day) {
  pickedDay = day;
  const grid = $("wrap-story").querySelector(".wrap-calendar");
  grid.querySelector(".picked")?.classList.remove("picked");
  grid.children[
    Math.round((Date.parse(day) - Date.parse(data.start)) / 86400000)
  ].classList.add("picked");
  const n = data.days.get(day).length;
  const count = `${n} ${n === 1 ? "entry" : "entries"}`;
  const month = data.months.find((m) => m.month === day.slice(0, 7));
  $("wrap-month").value = month.month;
  $("wrap-month-total").textContent =
    month.days.length +
    (month.days.length === 1 ? " day" : " days") +
    " with " +
    month.entries.toLocaleString("en-US") +
    (month.entries === 1 ? " entry" : " entries");
  const rows = data.days.get(day);
  const counts = new Map(Object.keys(names).map((type) => [type, 0]));
  for (const e of rows) {
    const type = e.provenance?.uncertainType ? "other" : e.type;
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  const saved = [...counts].filter(([, count]) => count);
  const rest = saved.slice(3).reduce((total, [, count]) => total + count, 0);
  $("wrap-day-counts").innerHTML =
    saved
      .slice(0, 3)
      .map(
        ([type, count]) =>
          `<span>${glyph(type)}${TYPES[type]?.[1] || "Other"} <b>${count}</b></span>`,
      )
      .join("") + (rest ? `<span>+${rest} more</span>` : "");
  const label = `${date(day)} with ${count}`;
  $("wrap-day").setAttribute("aria-valuetext", label);
  const markup = example({ day }, "Replay", count);
  if ($("wrap-choice").dataset.label !== label) {
    $("wrap-choice").innerHTML = markup;
    $("wrap-choice").dataset.label = label;
  }
}
function year() {
  const { pixels, keys: year } = data;
  const total = pixels.reduce((n, c) => n + c, 0);
  const levels = pixels.map((c) =>
    c === 0 ? 0 : c < 4 ? 1 : c < 9 ? 2 : c < 15 ? 3 : 4,
  );
  return (
    heading(
      `${year.length} days`,
      `${total.toLocaleString("en-US")} entries in ${data.edition}${data.end.endsWith("12-31") ? "" : " so far"}. One pixel per day.`,
    ) +
    `<div class="wrap-calendar" aria-hidden="true">${levels.map((i) => `<i class="level-${i}"></i>`).join("")}</div>
    <div class="wrap-key"><time>${date(data.start)}</time><span>Fewer <i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i> More</span><time>${date(data.end)}</time></div>
    <div class="wrap-month-row"><select id="wrap-month" aria-label="Recorded month">${data.months.map((m) => `<option value="${m.month}">${monthName(m.month)}</option>`).join("")}</select>
      <span id="wrap-month-total"></span>
    </div>
    <input id="wrap-day" aria-label="Explore recorded days" type="range" min="0" max="${year.length - 1}">
    <div id="wrap-day-counts"></div><div id="wrap-choice"></div>
    <details><summary>How to read the year</summary><p>Read down each week from left to right. The colors show 1–3, 4–8, 9–14 or 15+ entries. Blank squares have no log. Drag the slider to pick a recorded day.</p></details>`
  );
}
let sharedDay;
function together() {
  const { days, named } = data.together;
  const pair = days.find((d) => d.day === sharedDay) || dailyChoice(days);
  sharedDay = pair.day;
  const entry = (who) => {
    const e = pair[who],
      minute = localParts(e.time).minute;
    const time = hasClock(e)
      ? (e.time_precision === "approx" ? "About " : "") +
        clock((Math.floor(minute / 60) % 12 || 12) * 60 + (minute % 60)) +
        (minute < 720 ? " AM" : " PM")
      : "Time unknown";
    return `<button class="together-entry" data-replay-day="${pair.day}" data-event="${esc(e.id)}"
      aria-label="Replay ${person(who)}’s ${names[e.type].toLowerCase()} log, ${time} on ${date(pair.day)}">
      ${face(who, "together-face")}
      <b>${person(who)}</b>
      <span>${glyph(e.type)}${names[e.type]}</span>
      <span class="together-time">${time}</span>
      <span class="together-replay">${icon("play", "ic sm")} Replay</span>
    </button>`;
  };
  return (
    heading(
      `${days.length} shared days`,
      `You both logged care on ${days.length} of the ${named} days with caregiver names.`,
    ) +
    `<div class="together-pick">
      <button data-together-step="-1" aria-label="Earlier shared day">${icon("left", "ic sm")}</button>
      <span>${date(pair.day)}<small>Day ${days.indexOf(pair) + 1} of ${days.length}</small></span>
      <button data-together-step="1" aria-label="Later shared day">${icon("right", "ic sm")}</button>
    </div>
    <div class="together-entries">${entry("brandon")}${entry("kim")}</div>
    <details><summary>Which days count?</summary><p>Days use ${zoneName(clocks.zone)} time. A day counts once if you each logged a pee, poop or meal. The two replays open one entry from each of you. Only synced logs with a caregiver name count. Older records without a name stay in the rest of Wrapped.</p></details>`
  );
}
// Only the year view needs city data. Warm the bundled lookup on first
// use in Insights or Timeline. A late response must never select a year.
let citiesReady = false,
  loadingCities = false,
  inYearView = false;
function prepareCities() {
  if (!inYearView || !data || Object.hasOwn(data, "cities")) return;
  if (citiesReady) {
    data.cities = cityYear(data.days);
    if (data.cities) data.chapters.splice(-1, 0, "places");
    return !!data.cities;
  }
  if (
    loadingCities ||
    ![...data.days.values()].some((rows) => rows.some(hasCityPin))
  )
    return;
  loadingCities = true;
  loadCities()
    .then(
      () => {
        citiesReady = true;
        if (prepareCities()) draw();
      },
      () => {
        /* Other chapters remain usable when the gazetteer is offline. */
      },
    )
    .finally(() => {
      loadingCities = false;
    });
}

function spot() {
  const pattern = data.spot;
  return (
    heading(
      "His morning spot",
      "Winnie’s first pee was logged in the same area on " +
        pattern.records.length +
        " of " +
        pattern.total +
        " mornings with reliable pins.",
    ) +
    spotChart(pattern) +
    "<details><summary>How we found this spot</summary><p>We took the first pee logged from 4 AM to noon in " +
    zoneName(clocks.zone) +
    " time each day. We kept fresh phone pins accurate to 50 m and looked for the pin with the most mornings within 120 m. At least seven mornings and a majority of the eligible days must fall in that area.</p><p>Each morning has a full 20 minutes of follow-up time. A missing entry leaves the outcome unknown.</p></details>"
  );
}
function places() {
  const { count, days, highlights, others } = data.cities;
  const first = highlights[0];
  function stop(s) {
    const unit = s.count === 1 ? "day" : "days";
    const label =
      s.km != null
        ? "Farthest at " + s.km.toLocaleString("en-US") + " km"
        : s.label === "First log"
          ? "First log on " + date(s.day).split(",")[0]
          : s.label;
    const marks = Array.from(
      { length: 12 },
      (_, i) => `<i class="${s.months.includes(i + 1) ? "marked" : ""}"></i>`,
    ).join("");
    return `<button class="city-stamp" data-replay-day="${s.day}" data-event="${esc(s.id)}" aria-label="${esc(s.name)}, ${s.count} ${unit}. Replay ${date(s.day)}">
     <span class="stamp-text">${label ? `<small>${label}</small>` : ""}<b>${esc(s.name)}</b></span>
     <span class="stamp-dates"><b>${s.count} ${unit}</b><span aria-hidden="true">${marks}</span></span>
     ${icon("play", "ic sm")}</button>`;
  }
  return (
    heading(
      count + " cities",
      `Across ${days} ${days === 1 ? "day" : "days"} with saved pins. Each city opens its first log in ${data.edition}.`,
    ) +
    `<div class="city-stamps">${highlights.map(stop).join("")}</div>
 <p class="wrap-caption">Each lit square marks a month with logs, from January to December.</p>
 ${others.length ? `<details><summary>${others.length} more ${others.length === 1 ? "city" : "cities"}</summary>${others.map(stop).join("")}</details>` : ""}
 <details><summary>About the pins</summary><p>Each city counts once per day in ${zoneName(clocks.zone)} time. We use the nearest city within 30 km of each entry pin. Pins with reported accuracy over 1 km are skipped.</p>
 <p>Distance is a straight line between city centers, measured from ${esc(first.name)}, a city with the most recorded days. Travel distance and visits are unknown.</p></details>`
  );
}

function draw() {
  if (!data) return;
  const index = data.chapters.indexOf(chapter);
  $("wrap-page").textContent = `${index + 1} / ${data.chapters.length}`;
  $("wrap-next").hidden =
    $("wrap-prev").hidden =
    $("wrap-page").hidden =
      data.chapters.length < 2;
  const changed = root.dataset.chapter !== chapter;
  root.dataset.chapter = chapter;
  root.style.setProperty("--night", sceneColor(chapter));
  const options = optionsForChapter();
  const selected = options.length ? selection(options) : 0;
  if (options.length) picked.set(selectionKey(), options[selected]);
  const content = {
    ritual,
    shift,
    year,
    together,
    spot,
    album,
    places,
    log: totals,
    walks,
    food,
    milestones,
  }[chapter];
  html("wrap-story", content(data, selected));
  if (
    changed &&
    inYearView &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    $("wrap-story")
      .querySelector(".wrap-hero")
      .animate(
        [
          { opacity: 0.76, transform: "translateY(4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 180, easing: "steps(4,end)" },
      );
  }
  const next = data.chapters[index + 1];
  $("chapter-continue").hidden = data.chapters.length < 2;
  html(
    "chapter-continue",
    next
      ? `<span>Next</span>${stories[next][1]}${icon("right", "ic sm")}`
      : `${icon("star", "ic sm")}Open year card${icon("right", "ic sm")}`,
  );
  html(
    "wrap-progress",
    data.chapters
      .map(
        (_, i) =>
          `<i class="${i === index ? "current" : i < index ? "past" : ""}"></i>`,
      )
      .join(""),
  );
  $("annual-play").hidden = data.chapters.length < 2;
  if (chapter === "year") {
    const day = data.keys.includes(pickedDay)
      ? pickedDay
      : dailyChoice(data.keys);
    $("wrap-day").value = data.keys.indexOf(day);
    $("wrap-day").oninput = (ev) => chooseYearDay(data.keys[ev.target.value]);
    $("wrap-month").onchange = (event) => {
      const month = data.months.find((m) => m.month === event.target.value);
      if (!month) return;
      $("wrap-day").value = data.keys.indexOf(month.days[0]);
      chooseYearDay(month.days[0]);
    };
    chooseYearDay(day);
  }
  if (chapter === "walks") {
    $("walk-month").onchange = (ev) => selectWalkMonth(ev.target.value, true);
  }
  illustrate();
  paintYear(data, chapter, selectChapter);
}
let presented;
function illustrate() {
  if (!data || !inYearView) return;
  const reader = state.tab === "wrapped";
  const key = data.edition + "-" + chapter;
  paintScene(
    $("wrap-story").querySelector("canvas"),
    chapter,
    reader,
    reader && presented !== key,
  );
  if (reader) presented = key;
  if (chapter === "album" || chapter === "milestones") {
    mountSpread(root);
    hydratePhotos();
  }
}
function selectChapter(key) {
  if (!data?.chapters.includes(key)) return;
  stopPlayback();
  chapter = key;
  draw();
}
function turn(delta, automatic = false) {
  if (!data) return;
  if (!automatic) stopPlayback();
  const a = data.chapters;
  chapter = a[(a.indexOf(chapter) + delta + a.length) % a.length];
  draw();
  toTop();
}
bindYearPlayer(turn, () => chapter === data?.chapters.at(-1));
function selectItem(values, i, focus) {
  picked.set(selectionKey(), values[i]);
  draw();
  const target = focus && root.querySelector(focus);
  const parent = target?.closest("details");
  if (parent) parent.open = true;
  target?.focus({ preventScroll: true });
}
function selectWalkMonth(month, focus) {
  const rows = data.summary.walks.rows;
  const index = rows.findIndex((row) => row.day.startsWith(month));
  if (index >= 0)
    selectItem(optionsForChapter(), index, focus && "#walk-month");
}
root.addEventListener("click", (ev) => {
  if (!data) return;
  const b = ev.target.closest("button");
  if (b?.dataset.yearStep) {
    const step = Number(b.dataset.yearStep);
    const values = optionsForChapter();
    selectItem(
      values,
      (selection(values) + step + values.length) % values.length,
      `[data-year-step="${step}"]`,
    );
  }
  if (b?.dataset.dish) {
    selectItem(
      optionsForChapter(),
      Number(b.dataset.dish),
      '[data-dish][aria-pressed="true"]',
    );
  }
  const walkMonth = ev.target.closest("[data-walk-month]");
  if (walkMonth && chapter === "walks")
    selectWalkMonth(walkMonth.dataset.walkMonth);
  const line = ev.target.closest(".wrap-line svg");
  if (line && chapter === "shift") {
    const dots = [...line.querySelectorAll("rect")];
    const dist = (dot) => {
      const box = dot.getBoundingClientRect();
      return Math.abs(box.left + box.width / 2 - ev.clientX);
    };
    const closest = dots.reduce((nearest, dot) =>
      dist(dot) < dist(nearest) ? dot : nearest,
    );
    selectItem(optionsForChapter(), dots.indexOf(closest));
  }
  const pixel = ev.target.closest(".wrap-calendar i");
  if (pixel && chapter === "year") {
    const index = Array.from(pixel.parentElement.children).indexOf(pixel);
    const stamp = Date.parse(data.start) + index * 86400000;
    const dist = (key) => Math.abs(Date.parse(key) - stamp);
    const closest = data.keys.reduce((nearest, k) =>
      dist(k) < dist(nearest) ? k : nearest,
    );
    $("wrap-day").value = data.keys.indexOf(closest);
    chooseYearDay(closest);
  }
  if (b?.dataset.replayDay) openReplay(b.dataset.replayDay, b.dataset.event, b);
  if (b?.dataset.togetherStep && data?.together) {
    const { days } = data.together;
    const index = days.findIndex((d) => d.day === sharedDay);
    const step = Number(b.dataset.togetherStep);
    sharedDay = days[(index + step + days.length) % days.length].day;
    draw();
    root
      .querySelector(`[data-together-step="${step}"]`)
      ?.focus({ preventScroll: true });
  }
  if (b?.dataset.trend) {
    trendType = b.dataset.trend;
    draw();
    root
      .querySelector('[data-trend][aria-pressed="true"]')
      .focus({ preventScroll: true });
  }
});

const dayName = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
});

let currentType, week, pairs, edition;
let period = "morning",
  selectedPeriod,
  windowKey,
  nowMinute,
  periods,
  morningPairs;
const selectedType = {};
function hasTime(series) {
  return series.points.some((p) => Number.isFinite(p.minute));
}
function setPeriod(choice) {
  period = choice;
  week = periods[choice];
  pairs = choice === "morning" ? morningPairs : null;
  const night = choice === "evening";
  const usePee = night && (nowMinute >= 1200 || nowMinute < 240);
  const preferred =
    selectedType[choice] || (pairs?.n >= 4 ? "pairs" : usePee ? "pee" : "meal");
  const available =
    preferred === "pairs"
      ? !!pairs
      : week.some(
          (w) => w.type === preferred && (selectedType[choice] || hasTime(w)),
        );
  currentType = available
    ? preferred
    : week.find((w) => w.minute !== null)?.type ||
      week.find(hasTime)?.type ||
      "meal";
  $("week-rhythm").dataset.period = choice;
  for (const b of $("week-period").querySelectorAll("button"))
    b.setAttribute("aria-pressed", String(b.dataset.period === choice));
  drawWeek();
}
function prepareWeek(events, now) {
  const { day, minute } = localParts(now);
  nowMinute = minute;
  const night = minute >= eveningStart || minute < 240;
  const key = day + (night ? "pm" : "am");
  if (windowKey !== key) {
    selectedPeriod = null;
    selectedType.morning = selectedType.evening = null;
    windowKey = key;
  }
  periods = {
    morning: weekRhythm(events, now),
    evening: weekRhythm(events, now, "evening"),
  };
  morningPairs = weeklyPairs(events, now);
  const morning = periods.morning.some(hasTime);
  const evening = periods.evening.some(hasTime);
  const switchable = morning && evening;
  const choice = switchable
    ? selectedPeriod ||
      (night && periods.evening.some((w) => w.n >= 3) ? "evening" : "morning")
    : evening
      ? "evening"
      : "morning";
  $("week-period").hidden = !switchable;
  $("weekly-chart").hidden = !morning && !evening;
  $("week-rhythm").hidden = $("weekly-chart").hidden && data.keys.length < 7;
  const heading = $("week-rhythm").querySelector("h2");
  heading.textContent = $("weekly-chart").hidden
    ? "Year in review"
    : "This week";
  heading.classList.toggle("sr-only", switchable);
  setPeriod(choice);
}
$("week-period").onclick = (event) => {
  const choice = event.target.closest("button")?.dataset.period;
  if (!periods?.[choice]) return;
  selectedPeriod = choice;
  setPeriod(choice);
};
function weekTabs() {
  const choices = week
    .map(
      (t) =>
        `<button data-week-type="${t.type}" aria-pressed="${t.type === currentType}">${glyph(t.type)}${names[t.type]}</button>`,
    )
    .join("");
  const extra = pairs
    ? `<button class="week-pair" data-week-type="pairs" aria-pressed="${currentType === "pairs"}">Pee → poop</button>`
    : "";
  return `<div class="wrap-tabs${pairs ? " has-pairs" : ""}">${choices}${extra}</div>`;
}

function drawPairWeek() {
  const { points, median, n } = pairs;
  const slots = points
    .map(({ day, pair }) => {
      const weekday = dayName.format(Date.parse(day + "T12:00Z"));
      const description =
        date(day) +
        ", " +
        (pair
          ? gapLabel(pair.gap) +
            " from first morning pee to poop, replay both entries"
          : "no matching pair");
      const stamps = pair
        ? `<span class="pair-track" style="--gap:${Math.round(12 + (pair.gap / 1200000) * 40)}px"><i></i></span>`
        : '<span class="pair-track"></span>';
      return `<button aria-label="${esc(description)}" ${pair ? `data-replay-pair data-replay-day="${day}" data-event="${esc(pair.pee)}"` : "disabled"}>
      <b>${pair ? (pair.gap < 60000 ? "&lt;1m" : Math.round(pair.gap / 60000) + "m") : "–"}</b>
      ${stamps}${weekday}
    </button>`;
    })
    .join("");
  html(
    "weekly-chart",
    weekHero(
      gapLabel(median),
      `Median gap from first pee to poop across ${n} mornings.`,
    ) +
      weekTabs() +
      `<div class="week-dots pair-dots">${slots}</div>
      <p class="wrap-caption">Paired logs are at most 20 minutes apart.</p>${explore("poop")}`,
  );
}
function explore(type) {
  return `<button class="week-explore" data-care-nav="patterns" data-insight-topic="${type}">${icon("history", "ic sm")}${names[type]} insights${icon("right", "ic sm")}</button>`;
}
function drawWeek() {
  if (currentType === "pairs" && pairs) return drawPairWeek();
  const { points, n, minute, type } = week.find(
    (item) => item.type === currentType,
  );
  const night = period === "evening";
  const suffix = night ? " PM" : " AM";
  const stampOf = (m) => clock(night ? m - 720 : m);
  const label = names[type].toLowerCase();
  const occurrence = (night && type === "pee" ? "last " : "first ") + label;
  let title =
    minute !== null
      ? stampOf(minute) + suffix
      : n + (night ? " evening" : " morning") + (n === 1 ? "" : "s");
  let subtitle =
    minute === null
      ? `First ${label} logs in the last seven mornings. Three days give a median.`
      : `Median first ${label} across ${n} of the last seven mornings.`;
  if (night) {
    if (minute !== null)
      subtitle = `Median ${occurrence} across ${n} past evenings.`;
    else {
      const live = points.find((p) => p.live);
      if (live?.id) {
        title = stampOf(live.minute) + suffix;
        subtitle = `Tonight’s ${type === "pee" ? "latest" : "first"} ${label}. Three past evenings give a median.`;
      } else
        subtitle = `Evening ${label} logs. Three past evenings give a median.`;
    }
  }
  const tabs = weekTabs();
  const minutes = points.map((p) => p.minute).filter(Number.isFinite);
  const low = Math.min(...minutes),
    high = Math.max(...minutes);
  const span = Math.max(60, high - low);
  const dots = points
    .map(({ day, id, minute: m, live }) => {
      const known = Number.isFinite(m);
      const y = known
        ? Math.round(50 + (70 * ((low + high) / 2 - m)) / span)
        : 50;
      const stamp = known ? stampOf(m) : "–";
      const dayLabel = live
        ? "Today"
        : dayName.format(Date.parse(day + "T12:00Z"));
      const desc = known
        ? (live && type === "pee" ? "latest pee" : occurrence) +
          " at " +
          stamp +
          suffix +
          ", replay day"
        : "no exact " + period + " " + label + " time";
      return `<button ${live ? 'class="week-live"' : ""} ${known ? `data-replay-day="${day}" data-event="${esc(id)}"` : "disabled"} aria-label="${date(day)}, ${desc}">
      <b>${stamp}</b><span>${known ? `<i style="top:${y}%"></i>` : ""}</span>${dayLabel}</button>`;
    })
    .join("");
  html(
    "weekly-chart",
    weekHero(title, subtitle) +
      `${tabs}
    <div class="week-dots" style="--c:${typeColor(type)}">${dots}</div>
    <p class="wrap-caption">Exact times from ${night ? "4 PM to midnight" : "4 AM to noon"} ${zoneTag(clocks.zone)}</p>${explore(type)}`,
  );
}
$("weekly-chart").onclick = (ev) => {
  const b = ev.target.closest("button");
  if (b?.dataset.weekType) {
    selectedType[period] = currentType = b.dataset.weekType;
    drawWeek();
    $("weekly-chart")
      .querySelector('[aria-pressed="true"]')
      .focus({ preventScroll: true });
  }
  if (b?.dataset.replayDay) openReplay(b.dataset.replayDay, b.dataset.event, b);
};
$("year-link").onclick =
  $("wrap-expand").onclick =
  $("insights-year").onclick =
    (event) => {
      if (data) openYear(event.currentTarget);
    };
$("wrap-year").onchange = (ev) => {
  stopPlayback();
  edition = ev.target.value;
  chapter = pickedDay = null;
  data = wrapped(source, Date.now(), edition);
  prepareCities();
  chapter = data.chapters[0];
  html("year-link", `${edition} Wrapped ${icon("right", "ic sm")}`);
  draw();
};
export function renderWrapped(events, now, tab, filter) {
  const inIndex =
    tab === "wrapped" ||
    tab === "insights" ||
    (tab === "photos" && filter === "memories");
  inYearView = inIndex;
  $("story-frame").hidden = !inIndex;
  $("insights-year").hidden = tab !== "insights" || !data;
  if (tab !== "wrapped") {
    stopPlayback();
    settleScene();
    presented = null;
  }
  if (tab !== "today" && !inIndex) return;
  if (clockZone !== clocks.zone) {
    clockZone = clocks.zone;
    windowKey = null;
    nextChange = 0;
  }
  if (source !== events || now >= nextChange) {
    source = events;
    nextChange = events.reduce(
      (end, e) => (e.time > now ? Math.min(e.time, end) : end),
      now - (now % 60000) + 60000,
    );
    data = wrapped(events, now, edition);
    $("insights-year").hidden = tab !== "insights" || !data;
    root.hidden = $("week-rhythm").hidden = $("play-day").disabled = !data;
    if (!data) {
      opened = false;
      stopPlayback();
      $("annual-play").hidden = true;
      html("wrap-story", "");
      html("weekly-chart", "");
      paintYear(null);
      return;
    }
    html("wrap-year", data.years.map((y) => `<option>${y}</option>`).join(""));
    $("wrap-year").value = data.edition;
    prepareCities();
    if (!opened || !data.chapters.includes(chapter)) chapter = data.chapters[0];
    prepareWeek(events, now);
    draw();
  }
  if (prepareCities()) draw();
  if (inIndex && data) {
    opened = true;
    illustrate();
  }
  if (tab === "wrapped") paintYear(data, chapter, selectChapter);
  if (data)
    html("year-link", `${data.edition} Wrapped ${icon("right", "ic sm")}`);
}
