// Keep the evidence in the picker, one disclosure away from a new log.
import { icon } from "../icons.js?v=4.35";
import { careStamp } from "../care-context.js?v=4.35";
import { esc, person } from "./format.js?v=4.35";

function clock(minute) {
  const h = Math.floor(minute / 60);
  return (
    (h % 12 || 12) +
    ":" +
    String(minute % 60).padStart(2, "0") +
    (h < 12 ? " AM" : " PM")
  );
}
function byHour(title, typical, start, end) {
  if (!typical) return "";
  const counts = Array.from({ length: end - start }, () => 0);
  for (const row of typical.rows) counts[Math.floor(row.minute / 60) - start]++;
  const peak = Math.max(...counts);
  const label = (h) => (h % 12 || 12) + (h < 12 || h === 24 ? " AM" : " PM");
  const intervals = counts
    .map((count, i) => (count ? label(start + i) + " · " + count : ""))
    .filter(Boolean);
  const span = counts
    .map(
      (count, i) =>
        `<i style="--level:${Math.round((count / peak) * 100)}%" ${count === peak ? 'class="peak"' : ""}>${count ? `<span>${count}</span>` : ""}</i>`,
    )
    .join("");
  return `<section class="meal-dist">
    <h4>${title}<small>${typical.rows.length} days</small></h4>
    <p><b>${clock(typical.median)}</b> median</p>
    <div class="meal-bars" role="img" aria-label="Days by hour. ${intervals.join(", ")}">${span}</div>
    <div class="meal-axis" aria-hidden="true"><span>${label(start)}</span><span>${label((start + end) / 2)}</span><span>${label(end)}</span></div>
  </section>`;
}
export function mealHistory(r, now, away) {
  const n = r.today.length;
  const patterns = !!(r.morning || r.later);
  if (!patterns && n < 2) return "";
  const count = n
    ? n + (n === 1 ? " meal" : " meals") + " today"
    : "No meals logged today";
  const rows = r.today
    .map(
      (e) => `<button type="button" data-history-meal="${esc(e.id)}">
    <span>${careStamp(e, now, away)}</span><strong>${esc(e.foods?.join(" + ") || "Meal")}</strong>
    <span>${esc(person(e.loggedBy))}${e.pending ? " · Not sent" : ""}</span>${icon("right", "ic sm")}</button>`,
    )
    .join("");
  return `<summary><strong>${count}${away ? " in SF" : ""}</strong><span>${patterns ? "Usual times" : "View meals"}</span>${icon("right", "ic sm")}</summary>
    ${rows ? `<div class="meals-today">${rows}</div>` : ""}
    ${
      patterns
        ? `<section class="usual-meals">
    <h3>Last 28 days</h3>
    <p class="fine">First meal logged in each time window, by hour in SF. Only days with a precise time count.</p>
    ${byHour("Morning", r.morning, 4, 12)}${byHour("After noon", r.later, 12, 24)}
    </section>`
        : ""
    }`;
}
