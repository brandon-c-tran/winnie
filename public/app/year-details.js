import { ageAt, BIRTHDAY, activityDay } from "../lifetime.js?v=4.40";
import { durationLabel } from "../insights.js?v=4.40";
import { labelDay, shortDateAt } from "../time-zone.js?v=4.40";
import { icon, typeColor, typeIcon, TYPES } from "../icons.js?v=4.40";
import { esc } from "./format.js?v=4.40";

const pretty = (n) => n.toLocaleString("en-US");
const count = (n, one, many = one + "s") =>
  pretty(n) + " " + (n === 1 ? one : many);
const age = (day) => (day >= BIRTHDAY ? ageAt(day) : "");
const shortDay = (day) => shortDateAt(Date.parse(day + "T12:00Z"), "UTC");
const month = (value) =>
  new Date(value + "-01T12:00Z").toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });
export function heading(title, caption) {
  return `<div class="wrap-hero">
    <h3>${esc(title)}</h3><p>${esc(caption)}</p>
    <canvas class="year-scene" width="224" height="80" aria-hidden="true"></canvas>
  </div>`;
}

export function example({ day, id }, label = "Replay", total = "") {
  return `<button class="wrap-example" data-replay-day="${day}" data-event="${esc(id)}">${icon("play", "ic sm")}<span>${esc(label)} ${labelDay(day)}</span>${total ? `<small>${esc(total)}</small>` : ""}</button>`;
}
export function stepper(n, length, label, center) {
  if (length < 2) return center;
  const position =
    label === "keepsake"
      ? `Photo ${n + 2} of ${length + 1}`
      : ["milestone", "walk"].includes(label)
        ? `${label === "walk" ? "Walk" : "Milestone"} ${n + 1} of ${length}`
        : "";
  return `<div class="year-step">
    <button data-year-step="-1" aria-label="Previous ${label}">${icon("left", "ic sm")}</button>
    ${center}
    <button data-year-step="1" aria-label="Next ${label}">${icon("right", "ic sm")}</button>
    <span class="${position ? "year-position" : "sr-only"}">${position || `${n + 1} of ${length}`}</span>
  </div>`;
}
function playRow({ day, id }, title, meta, iconName, type) {
  return `<button class="year-record" data-replay-day="${day}" data-event="${esc(id)}">
    <span class="wrap-glyph" style="--c:${typeColor(type)}">${icon(iconName, "ic sm")}</span>
    <span>${esc(title)}<small>${esc(meta)}</small></span>${icon("play", "ic sm")}
  </button>`;
}
// Make the real image node only when this page is visible. The private
// photo loader owns its src and fetches no more than this spread.
function frame(p, day) {
  return `<span class="year-picture" data-year-photo="${esc(p.photo)}" data-label="Winnie on ${labelDay(day)}">
    <span>${icon("photo")}<small>Loading photo…</small></span>
  </span>`;
}
export function mountSpread(root) {
  for (const el of root.querySelectorAll(".year-picture")) {
    if (el.querySelector("img")) continue;
    const img = new Image();
    img.dataset.photo = el.dataset.yearPhoto;
    img.alt = el.dataset.label;
    img.onload = () => {
      el.dataset.ready = "true";
    };
    img.onerror = () => {
      el.querySelector("small").textContent = "Photo unavailable";
    };
    el.append(img);
  }
}
function photo(data, p, label) {
  const original = data.days.get(p.day).find((e) => e.id === p.id);
  return `<button class="year-photo" data-replay-day="${p.day}" data-event="${esc(p.id)}" data-frame-photo="${esc(p.photo)}"
    aria-description="Replay ${label}, ${labelDay(p.day)}">
    ${frame(p, p.day)}
    <b>${shortDay(p.day)}</b>
    <small>${age(p.day)}</small>
    ${original?.type === "moment" && original.note ? `<span>${esc(original.note)}</span>` : ""}
  </button>`;
}
export function album(data, n) {
  const { photos } = data;
  const current = photos[n + 1];
  const caption = new Set(photos.map((p) => p.day)).size;
  return (
    heading(
      count(photos.length, "keepsake"),
      `Photos from ${count(caption, "day")} in ${data.edition}.${n === photos.length - 2 ? " The first and last in the log." : ""}`,
    ) +
    `<div class="year-photos">${photo(data, photos[0], "first keepsake")}${photo(data, current, "keepsake")}</div>` +
    (photos.length > 2
      ? stepper(
          n,
          photos.length - 1,
          "keepsake",
          `<button class="year-play" data-replay-day="${current.day}" data-event="${esc(current.id)}" data-frame-photo="${esc(current.photo)}">${icon("play", "ic sm")}${labelDay(current.day)}</button>`,
        )
      : "") +
    `<details><summary>Photos in this edition</summary><p>Winnie photos and care photos marked Keep in Winnie, grouped by the day of their log. Each photo counts once.</p></details>`
  );
}
export function milestones(data, n) {
  const marks = data.summary.milestones;
  const row = marks[n];
  const day = activityDay(row);
  const pic = data.photos.find((p) => p.id === row.id);
  return (
    heading(
      count(marks.length, "milestone"),
      "From the dates you marked in " + data.edition + ".",
    ) +
    `<div class="year-milestone">
      ${pic ? frame(pic, day) : ""}
      <div><strong>${esc(row.milestone)}</strong><small>${age(day)}</small>
        ${row.note && row.note !== row.milestone ? `<p>${esc(row.note)}</p>` : ""}
      </div></div>` +
    stepper(n, marks.length, "milestone", example({ day, id: row.id }))
  );
}
export function walks(data, n) {
  const { rows, median, longest, duration } = data.summary.walks;
  const selected = rows[n];
  const days = new Set(rows.map((r) => r.day)).size;
  const byMonth = new Map();
  for (const walk of rows) {
    const key = walk.day.slice(0, 7);
    const group = byMonth.get(key) || { duration: 0, count: 0 };
    group.duration += walk.minutes;
    group.count++;
    byMonth.set(key, group);
  }
  const which = selected.day.slice(0, 7);
  const group = byMonth.get(which);
  const monthList = [...byMonth.keys()]
    .map(
      (key) =>
        `<option value="${key}"${which === key ? " selected" : ""}>${month(key)}</option>`,
    )
    .join("");
  const max = Math.max(...[...byMonth.values()].map((g) => g.duration));
  const chart = Array.from({ length: 12 }, (_, i) => {
    const key = data.edition + "-" + String(i + 1).padStart(2, "0");
    const name = month(key);
    const item = byMonth.get(key);
    const title =
      name +
      (item
        ? ", " + count(item.count, "walk") + ", " + durationLabel(item.duration)
        : ", no timed walks");
    const target = item ? ` data-walk-month="${key}"` : "";
    return `<span title="${title}"${target}${key === which ? ' class="chosen"' : ""}>
      <i style="--level:${item ? (item.duration / max) * 100 : 0}%"></i><b>${name[0]}</b>
    </span>`;
  }).join("");
  return (
    heading(
      durationLabel(duration) + " on walks",
      `${count(rows.length, "timed walk")} across ${count(days, "day")}. The median was ${durationLabel(median)}.`,
    ) +
    `<div class="year-walk-chart" aria-hidden="true">${chart}</div>
    <div class="wrap-month-row"><select id="walk-month" aria-label="Month with timed walks">${monthList}</select>
      <span class="walk-total">${count(group.count, "walk")}<b>${durationLabel(group.duration)}</b></span>
    </div>
    ${stepper(n, rows.length, "walk", example(selected, "Replay", durationLabel(selected.minutes)))}
    <details><summary>Longest recorded walk</summary>
    ${playRow(longest, durationLabel(longest.minutes), labelDay(longest.day), "walk", "walk")}
    <p>Only synced walks with a known start and end of up to 24 hours count. A walk belongs to its start date.</p></details>`
  );
}
export function food(data, n) {
  const { foods, named, types } = data.summary;
  const first = foods[0],
    top = first.rows.length;
  const tie = foods[1]?.rows.length === top;
  const title =
    !tie && top > 1 && first.label.length <= 24
      ? first.label
      : count(named, "named meal");
  const intro =
    title === first.label
      ? `The most logged dish. ${pretty(top)} of ${count(named, "meal")} with food names.`
      : `${count(foods.length, "food combination")} in ${count(named, "meal")} with food names.`;
  const dish = foods[n],
    last = dish.rows.at(-1);
  const choices = foods.map(
    (d, i) =>
      `<button data-dish="${i}" aria-pressed="${i === n}"><span>${esc(d.label)}</span><b>${pretty(d.rows.length)}</b><i style="width:${(d.rows.length / top) * 100}%"></i></button>`,
  );
  return (
    heading(title, intro) +
    `<div class="year-foods">${choices.slice(0, 4).join("")}${choices.length > 4 ? `<details><summary>${choices.length - 4} more</summary>${choices.slice(4).join("")}</details>` : ""}</div>
    <p class="wrap-caption">Latest ${esc(dish.label)} log</p>` +
    example({ day: activityDay(last), id: last.id }) +
    `<details><summary>How meals count</summary><p>${pretty(named)} of ${count(types.get("meal").length, "meal")} had food names. A mix counts as one dish, in any order. These counts describe the log, not a preference.</p></details>`
  );
}
export function totals(data) {
  const { keys, summary, days } = data;
  const total = keys.reduce((n, d) => n + days.get(d).length, 0);
  const sorted = [...summary.types].sort((a, b) => b[1].length - a[1].length);
  const rows = sorted.map(([type, group]) => {
    const last = group.at(-1);
    const d = activityDay(last);
    return playRow(
      { day: d, id: last.id },
      TYPES[type]?.[1] || type,
      count(group.length, "entry", "entries") + ", latest on " + shortDay(d),
      typeIcon(type),
      type,
    );
  });
  return (
    heading(
      count(keys.length, "recorded day"),
      count(total, "entry", "entries") +
        " from " +
        shortDay(keys[0]) +
        (keys.length > 1 ? " to " + shortDay(keys.at(-1)) : "") +
        ", " +
        data.edition +
        ".",
    ) +
    `<div class="year-totals">${rows.slice(0, 4).join("")}</div>` +
    (rows.length > 4
      ? `<details><summary>${rows.length - 4} more activities</summary>${rows.slice(4).join("")}</details>`
      : "") +
    example({ day: keys[0] }, "First log on") +
    (summary.rows.length < total
      ? "<p class='wrap-caption'>Entries with an uncertain activity stay out of the breakdown.</p>"
      : "")
  );
}
