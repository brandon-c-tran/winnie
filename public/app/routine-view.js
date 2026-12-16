import { routineTimes, monthlyTimes } from "../routine-times.js?v=4.38";
import { clockMinute, durationLabel } from "../insights.js?v=4.38";
import { icon } from "../icons.js?v=4.38";
import { $, esc, person } from "./format.js?v=4.38";
import { openReplay } from "./replay.js?v=4.38";
import { html, openDialog } from "./ui.js?v=4.38";
import { facts } from "./services.js?v=4.38";
import { detail } from "./entries.js?v=4.38";

const date = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const short = (day) => date.format(new Date(day + "T12:00Z"));
const fullTime = (minute) =>
  clockMinute(minute).replace(/(am|pm)$/, (m) => " " + m.toUpperCase());
const choice = new Map();

function heading(type, part) {
  if (part === "morning") return "First morning " + type;
  return (type === "pee" ? "Last" : "First") + " evening " + type;
}
function partButton(series, selected) {
  const { part, median, count } = series;
  return `<button data-time-window="${part}" aria-pressed="${selected === part}">
    <span>${icon(part === "morning" ? "sun" : "sleep", "ic sm")}${part === "morning" ? "Morning" : "Evening"}</span>
    <strong>${median !== null ? fullTime(median) : "—"}</strong>
    <small>${count} ${count === 1 ? "day" : "days"}</small>
  </button>`;
}
function comparison(s, days) {
  if (s.median === null)
    return `<p class="fine">A median needs ${s.minimum} days with a time in this window.</p>`;
  const delta = s.change;
  const base = `<p class="time-result">Median on ${s.count} days</p>`;
  if (delta === null) return base;
  const text =
    delta === 0
      ? "Same median"
      : durationLabel(Math.abs(delta)) + (delta > 0 ? " later" : " earlier");
  return `<p class="time-change"><strong>${text}</strong> ${delta === 0 ? "as" : "than"} the previous ${days} days</p>`;
}
function graph(s, available) {
  const times = available.map((r) => r.minute);
  let min = Math.floor(Math.min(...times) / 30) * 30;
  let max = Math.ceil(Math.max(...times) / 30) * 30;
  if (max - min < 60) {
    min = Math.max(0, Math.min(1379, min - 30));
    max = min + 90;
  }
  max = Math.min(max, 1439);
  const y = (t) => ((100 * (max - t)) / (max - min)).toFixed(3) + "%";
  const x = (i) => ((100 * i) / (s.rows.length - 1)).toFixed(3) + "%";
  const marks = s.rows
    .map((r, i) =>
      r.id
        ? `<i class="time-dot" data-dot style="left:${x(i)};top:${y(r.minute)}"></i>`
        : "",
    )
    .join("");
  return `<div class="time-graph">
    <div class="time-plot" aria-hidden="true">
    ${[max, Math.round((min + max) / 2), min].map((t) => `<span class="time-rule" style="top:${y(t)}"><span>${clockMinute(t)}</span></span>`).join("")}
    ${s.median === null ? "" : `<div class="time-band" style="top:${y(s.high)};bottom:calc(100% - ${y(s.low)})"></div><div class="time-mid" style="top:${y(s.median)}"></div>`}
    ${marks}<div class="time-cursor"></div></div>
    <div class="time-dates"><span>${short(s.rows[0].day)}</span><span>${short(s.rows.at(-1).day)}</span></div>
    <div class="time-scrub" role="slider" tabindex="0" aria-label="Browse recorded times" aria-valuemin="1" aria-valuemax="${available.length}"></div>
  </div>`;
}

function mealList(rows) {
  const foods = new Map();
  for (const row of rows) {
    if (!row.foods?.length) continue;
    const label = row.foods.join(" + "),
      key = label.toLowerCase();
    if (!foods.has(key)) foods.set(key, { label, ids: [] });
    foods.get(key).ids.push(row.id);
  }
  const sorted = [...foods.values()].sort(
    (a, b) => b.ids.length - a.ids.length,
  );
  if (!sorted.length) return "";
  return `<section class="logged-foods"><h3>Food in these logs</h3>${sorted
    .slice(0, 6)
    .map(
      (food) =>
        `<button data-open="${esc(food.ids.at(-1))}" aria-label="Open latest ${esc(food.label)} meal"><span>${esc(food.label)}</span><b>${food.ids.length}</b>${icon("right", "ic sm")}</button>`,
    )
    .join("")}</section>`;
}

export function renderRoutineTimes(events, type, days) {
  const times = routineTimes(events, type, days);
  const key = type + days;
  const previous = choice.get(key);
  const part =
    previous?.part ||
    (times.morning.count || !times.evening.count ? "morning" : "evening");
  const s = times[part];
  const available = s.rows.filter((r) => r.id);
  const any = times.morning.count || times.evening.count;
  if (!any && type !== "meal") {
    html("routine-times", "");
    return;
  }
  const period = part === "morning" ? "4 AM to noon" : "4 PM to midnight";
  html(
    "routine-times",
    `<section class="routine-reader" style="--record:var(--${type})" aria-label="Usual times">
    <div class="time-options">${partButton(times.morning, part)}${partButton(times.evening, part)}</div>
    <div class="time-summary"><h2>${heading(type, part)}</h2>
    ${s.count ? comparison(s, days) : `<p class="fine">No timed ${type} logs from ${period} in a completed window.</p>`}
    </div>
    ${
      available.length
        ? `${graph(s, available)}
    <div class="time-picked"><button id="time-prev" aria-label="Earlier log">${icon("left")}</button>
    <button id="time-entry"></button>
    <button id="time-next" aria-label="Later log">${icon("right")}</button></div>
    <button id="time-play" class="text-button">${icon("play", "ic sm")}Replay this day</button>`
        : ""
    }
    <details class="time-method"><summary>How these times are counted</summary>
    <p>One log per day from ${period} in San Francisco. Only completed windows count. We use precise times Brandon and Kim synced. Imports and estimates stay out.</p>
    ${s.median !== null ? `<p>The dashed line marks the median on ${s.count} days. The shaded band covers the middle half of the times.</p>` : ""}
    ${s.previous !== null ? `<p>Previous median on ${s.priorCount} days was ${fullTime(s.previous)}.</p>` : ""}
    </details>${type === "meal" ? mealList(available) : ""}</section>`,
  );
  const el = $("routine-times");
  for (const b of el.querySelectorAll("[data-time-window]"))
    b.onclick = () => {
      choice.set(key, { part: b.dataset.timeWindow });
      renderRoutineTimes(events, type, days);
      el.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    };
  if (!available.length) return;
  const slider = el.querySelector(".time-scrub"),
    dots = el.querySelectorAll("[data-dot]");
  let n;
  function select(i) {
    n = Math.max(0, Math.min(available.length - 1, i));
    const row = available[n],
      dot = dots[n];
    choice.set(key, { part, id: row.id });
    for (const d of dots) d.classList.toggle("here", d === dot);
    el.querySelector(".time-cursor").style.left = dot.style.left;
    slider.setAttribute("aria-valuenow", String(n + 1));
    slider.setAttribute(
      "aria-valuetext",
      short(row.day) + " at " + fullTime(row.minute),
    );
    $("time-prev").disabled = n === 0;
    $("time-next").disabled = n === available.length - 1;
    $("time-entry").innerHTML =
      `<span>${short(row.day)}</span><strong>${fullTime(row.minute)}</strong><span>${person(row.who)}</span>${icon("right", "ic sm")}`;
    $("time-entry").onclick = () => detail(row.id);
    $("time-play").onclick = (ev) =>
      openReplay(row.day, row.id, ev.currentTarget);
  }
  const initial = available.findIndex((r) => r.id === previous?.id);
  select(initial >= 0 ? initial : available.length - 1);
  $("time-prev").onclick = () => select(n - 1);
  $("time-next").onclick = () => select(n + 1);
  slider.onkeydown = (ev) => {
    const next = {
      ArrowLeft: n - 1,
      ArrowRight: n + 1,
      ArrowDown: n - 1,
      ArrowUp: n + 1,
      Home: 0,
      End: available.length - 1,
    }[ev.key];
    if (next === undefined) return;
    ev.preventDefault();
    select(next);
  };
  const seek = (ev) => {
    const box = slider.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * 100;
    const dist = (i) => Math.abs(parseFloat(dots[i].style.left) - x);
    let closest = 0;
    for (let i = 1; i < dots.length; i++)
      if (dist(i) < dist(closest)) closest = i;
    if (closest !== n) select(closest);
  };
  slider.onpointerdown = (ev) => {
    if (!ev.isPrimary) return;
    slider.setPointerCapture(ev.pointerId);
    seek(ev);
  };
  slider.onpointermove = (ev) => {
    if (slider.hasPointerCapture(ev.pointerId)) seek(ev);
  };
}

// Month rows double as source links, with the same clock rules as Recent.
const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const stamp = (m) => monthFormat.format(new Date(m + "-01T12:00Z"));
const timed = (s) => s?.median != null;
function timeCell(type, month, part, s) {
  if (!s?.rows.length) return '<span class="clock-missing">—</span>';
  return `<button data-clock-source="${month}" data-period-key="${part}" data-clock-type="${type}" aria-label="${stamp(month)}, ${heading(type, part)}, ${s.rows.length} days">
    <b>${timed(s) ? fullTime(s.median) : "—"}</b>
    <small>${s.rows.length} ${s.rows.length === 1 ? "day" : "days"}</small>
  </button>`;
}
const rule = (
  type,
) => `<details class="time-method"><summary>Which times count?</summary>
  <p>First ${type} from 4 AM to noon. ${type === "pee" ? "Last" : "First"} ${type} from 4 PM to midnight. Only completed windows count.</p>
  <p>A monthly median takes seven days. We use precise, synced logs in San Francisco time. Imports, estimates and entries with a different local date stay out.</p></details>`;

export function clocksHTML(events, type, months) {
  const chart = monthlyTimes(events, type);
  const body = months
    .map((month) => {
      const series = chart.get(month);
      return `<div class="month-clocks"><span>${stamp(month)}</span>${timeCell(type, month, "morning", series?.morning)}${timeCell(type, month, "evening", series?.evening)}</div>`;
    })
    .join("");
  return `<section class="clock-table"><h2>His usual times</h2>
    <p class="fine">Tap a time to see the original logs.</p>
    <div class="month-clocks"><b>Month</b><b>Morning</b><b>Evening</b></div>
    ${body}${rule(type)}</section>`;
}

export function compareClocks(events, type, result) {
  const chart = monthlyTimes(events, type);
  const { a, b } = result;
  const parts = ["morning", "evening"]
    .map((part) => {
      const first = chart.get(a.month)?.[part],
        second = chart.get(b.month)?.[part];
      if (!first?.rows.length && !second?.rows.length) return "";
      const similar =
        timed(first) &&
        timed(second) &&
        result.comparable &&
        Math.abs(first.rows.length - second.rows.length) <= 5;
      const diff = similar ? second.median - first.median : null;
      const label = !similar
        ? ""
        : diff === 0
          ? "Same time"
          : durationLabel(Math.abs(diff)) + (diff > 0 ? " later" : " earlier");
      return `<section class="compare-time">
      <header><b>${heading(type, part)}</b><strong>${label}</strong></header>
      <div>${timeCell(type, a.month, part, first)}${timeCell(type, b.month, part, second)}</div>
    </section>`;
    })
    .join("");
  return parts ? `<div class="clock-table">${parts}${rule(type)}</div>` : "";
}
function openMonth(month, type, part) {
  const data = monthlyTimes(facts(), type).get(month)?.[part];
  const rows = data?.rows || [];
  openDialog(`<h2 id="dialog-title">${heading(type, part)}</h2><p>${stamp(month)}</p>
    ${timed(data) ? `<p class="fine">Median time was ${fullTime(data.median)}.</p>` : ""}
    ${
      rows.length
        ? `<div class="clock-list">${rows
            .map(
              (r) => `<button data-clock-log="${esc(r.id)}">
      <span>${short(r.day)}</span><strong>${fullTime(r.minute)}</strong>
      <small>${person(r.who)}</small>${icon("right", "ic sm")}</button>`,
            )
            .join("")}</div>`
        : "<p>No matching logs remain.</p>"
    }`);
  $("dialog").scrollTop = 0;
  for (const button of document.querySelectorAll("[data-clock-log]"))
    button.onclick = () => {
      const scroll = $("dialog").scrollTop;
      detail(button.dataset.clockLog, {
        label: "Back to " + stamp(month),
        open: () => {
          openMonth(month, type, part);
          $("dialog").scrollTop = scroll;
          $("dialog-close").focus({ preventScroll: true });
        },
      });
      $("dialog").scrollTop = 0;
    };
}
document.addEventListener("click", (ev) => {
  const button = ev.target.closest("[data-clock-source]");
  if (button)
    openMonth(
      button.dataset.clockSource,
      button.dataset.clockType,
      button.dataset.periodKey,
    );
});
