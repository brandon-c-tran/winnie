import { activityDay } from "./lifetime.js?v=4.40";
import { clocks, zoneName, labelDay } from "./time-zone.js?v=4.40";
import { clockMinute, durationLabel as duration } from "./insights.js?v=4.40";
import { icon } from "./icons.js?v=4.40";
import { activities, recentProfile } from "./recent.js?v=4.40";
import { recentChart } from "./recent-chart.js?v=4.40";
import { esc } from "./app/format.js?v=4.40";

const date = (day) =>
  new Date(day + "T12:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const span = (a, b) => `${date(a)} – ${date(b)}`;
const evidence = (key, label) =>
  `<button class="text-button evidence-link" data-evidence="${key}">${label} ${icon("right", "ic sm")}</button>`;
const roundTime = (minute) => clockMinute(Math.round(minute / 5) * 5);
const band = (range) => `${roundTime(range.low)}–${roundTime(range.high)}`;

function mealGap(a) {
  if (!a.meals && !a.waiting) return "";
  const useful = a.enough && a.representative;
  const title = useful
    ? `${duration(a.low)}–${duration(a.high)} after a meal`
    : "Meals and the next poop";
  const match = a.meals
    ? `${a.pairs.length} of ${a.meals} ${a.meals === 1 ? "meal" : "meals"} had a poop logged within four hours.`
    : "The four-hour window for the latest meal is still open.";
  const times = a.enough
    ? `<div class="lag-scale" role="img" aria-label="Middle half from ${duration(a.low)} to ${duration(a.high)}, median ${duration(a.median)}">
    <span style="left:${(a.low / 240) * 100}%;width:${Math.max(1, ((a.high - a.low) / 240) * 100)}%"></span>
    <i style="left:${(a.median / 240) * 100}%"></i></div>
    <div class="rhythm-axis"><span>Meal</span><span>2h</span><span>4h</span></div>`
    : "";
  const text = a.enough
    ? `The middle half of matched gaps fell between ${duration(a.low)} and ${duration(a.high)}.${useful ? "" : " Most meals have no matching poop log, so this is too patchy to plan around."}`
    : "A range needs at least eight pairs on five days.";
  const contents = `<p>${match} ${text}</p>${times}
    ${a.pairs.length ? evidence("meals", `See ${a.pairs.length} matched ${a.pairs.length === 1 ? "pair" : "pairs"}`) : ""}`;
  return useful
    ? `<section class="rhythm-question"><h3>${title}</h3>${contents}</section>`
    : `<details class="rhythm-question rhythm-unready"><summary>${title}</summary>${contents}</details>`;
}
function pottyView(d, topic) {
  const p = d.potty[topic],
    old = d.pastPotty[topic];
  let below = topic === "poop" ? mealGap(d.afterMeals) : "";
  if (!p.gapEnough) return below;
  const difference = old.gapEnough
    ? Math.round(p.gap.median - old.gap.median)
    : null;
  const comparison =
    difference === null
      ? ""
      : ` The median is ${Math.abs(difference) < 15 ? "close to" : `${duration(Math.abs(difference))} ${difference > 0 ? "longer" : "shorter"} than`} the previous ${d.days} days (${duration(old.gap.median)}).`;
  return (
    below +
    `<section class="rhythm-question"><h3>Daytime gaps</h3>
    <p>Half of the ${p.gaps.length} gaps in the log were between ${duration(p.gap.low)} and ${duration(p.gap.high)}. The median was ${duration(p.gap.median)}.${comparison}</p>
    <p class="fine">An unlogged break can make a gap look longer.</p>${evidence("gaps", "See the gaps")}</section>`
  );
}
function nightView(d) {
  const n = d.night,
    old = d.oldNight;
  if (!n.enough) return "";
  const comparison = (s, key, label, start, end) =>
    `<div><span>${span(start, end)}</span><strong>${roundTime(s.bed.median)} → ${roundTime(s.wake.median)}</strong><small>${s.count} completed entries</small>${evidence(key, label)}</div>`;
  return `<section class="rhythm-question"><h3>Bedtime and wake-up</h3>
    <div class="night-range"><div><span>Bedtime</span><strong>${band(n.bed)}</strong></div>
    <div><span>Wake-up</span><strong>${band(n.wake)}</strong></div></div>
    <p class="fine">The middle half of recorded start and end times. Night logs describe recorded intervals. Naps stay separate.</p>
    ${evidence("nights", "Explore nights")}</section>
    ${
      old.enough || d.pastNight.enough
        ? `<section class="rhythm-question"><h3>Median bedtime and wake-up</h3>
      <div class="night-comparison">
        ${d.pastNight.enough ? comparison(d.pastNight, "past-nights", "Previous nights", d.previousStart, d.previousEnd) : comparison(old, "early-nights", "Earliest nights", d.first, d.firstEnd)}
        ${comparison(n, "nights", "Recent nights", d.start, d.end)}
      </div>
      ${old.enough && d.pastNight.enough && d.first !== d.previousStart ? evidence("early-nights", "Earliest recorded nights") : ""}
      </section>`
        : ""
    }`;
}
function breakdown(p) {
  const meals = p.topic === "meal";
  const groups = meals ? p.summary.foods : p.summary.grooming;
  if (!groups.length) return "";
  const n = meals
    ? p.summary.named
    : groups.reduce((sum, g) => sum + g.rows.length, 0);
  const rows = groups.map(({ label, rows }, i) => {
    const last = activityDay(rows.at(-1));
    return `<button data-evidence="group-${i}"><span>${esc(label)}<small>Latest ${date(last)}</small></span>
      <b>${rows.length}</b>${icon("right", "ic sm")}<i style="--size:${(rows.length / groups[0].rows.length) * 100}%"></i></button>`;
  });
  return `<section class="recent-groups ${meals ? "logged-foods" : "groomed"}">
    <h3>${meals ? "What he ate" : "Grooming log"}</h3>
    <p>${n} of ${p.rows.length} ${meals ? (p.rows.length === 1 ? "meal" : "meals") + " with food names. A mix counts as one dish." : (p.rows.length === 1 ? "entry" : "entries") + " with a type of care."}</p>
    ${rows.slice(0, 5).join("")}
    ${rows.length > 5 ? `<details><summary>${rows.length - 5} more</summary>${rows.slice(5).join("")}</details>` : ""}
  </section>`;
}
function longestWalk(p) {
  const { longest, rows } = p.summary.walks;
  if (!longest || rows.length < 2) return "";
  return `<section class="rhythm-question"><h3>Longest timed walk</h3>
    <p>${duration(longest.minutes)} on ${labelDay(longest.day)}. ${rows.length} of ${p.rows.length} walks had a known duration.</p>
    ${evidence("walks", "See timed walks")}</section>`;
}
const notes = {
  nights: (d) =>
    `${d.night.omitted} night logs left out of duration totals because of missing or uncertain times or an invalid interval. Each bar shows the longest completed interval by start date. The median includes all valid intervals. Starts before noon belong to the previous night when counting distinct nights.`,
  walk: () =>
    "Timed walks need a synced start and finish within 24 hours. Each bar shows the longest timed walk by start date. The total adds all timed walks.",
  grooming: () =>
    "Each entry counts once. Named entries also appear under the type of care you logged.",
  meal: () =>
    "Time of day uses logs with a known clock. Food names are grouped without regard to case or order.",
};
function method(d, topic) {
  const text =
    notes[topic]?.(d) ||
    "Daytime spacing uses consecutive logs on the same date from 6am to 10pm. Gaps under 15 minutes or over 8 hours stay out.";
  return `<details class="rhythm-method"><summary>What goes into these insights</summary>
    <p>${d.total} ${d.total === 1 ? "entry" : "entries"} across ${d.activeDays} of ${d.days} days. Days without logs are left blank. Future, deleted and uncertain activities stay out.</p>
    <p>${text}</p>
    <p>When a previous period is shown, short lines mark its entry counts. On a daily chart, each date lines up with the same position in the previous period.</p>
    ${d.potty[topic] || topic === "meal" ? "<p>Time of day includes timed imports and estimates. A highlighted window needs 10 logs across 5 days and a unique peak with at least 30% of timed entries. Comparisons use the same logging era.</p>" : ""}
    ${topic === "poop" ? `<p>Each meal can pair with the first poop before the next meal within four hours. Meals need a complete window (${d.afterMeals.waiting} waiting). An unmatched meal leaves the outcome unknown.</p>` : ""}
    </details>`;
}

export function insightsView(
  d,
  topic,
  extra = "",
  profile = recentProfile(d, topic),
  mode,
) {
  const activity = Object.entries(activities)
    .map(
      ([key, label]) =>
        `<option value="${key}" ${topic === key ? "selected" : ""}>${label}</option>`,
    )
    .join("");
  const period = [7, 28, 90]
    .map(
      (n) =>
        `<option value="${n}" ${n === d.days ? "selected" : ""}>${n} days</option>`,
    )
    .join("");
  let supporting = "";
  if (profile.rows.length) {
    if (d.potty[topic]) supporting = pottyView(d, topic);
    if (topic === "nights") supporting = nightView(d);
    if (topic === "walk") supporting = longestWalk(profile);
    if (topic === "meal" || topic === "grooming")
      supporting = breakdown(profile);
  }
  return `<div class="recent-insights">
    <div class="rhythm-toolbar">
      <label>Activity<select id="insight-activity">${activity}</select></label>
      <label>Period<select id="pattern-window">${period}</select></label>
    </div>
    <div class="rhythm-period"><span>${span(d.start, d.end)}</span>
      <button data-clock-settings class="text-button">${icon("earlier", "ic sm")}${esc(zoneName(clocks.zone))} time</button></div>
    <div id="recent-chart">${recentChart(profile, d, mode)}</div>
    ${["poop", "pee", "meal"].includes(topic) ? '<div id="routine-times"></div>' : ""}
    <div class="rhythm-content">${supporting}${extra}</div>
    ${method(d, topic)}
    <div class="rhythm-footer"><span>${d.allCount.toLocaleString()} ${d.allCount === 1 ? "entry" : "entries"} in his history</span>
    ${profile.rows.length || profile.window ? `<button class="text-button" data-act="all-history">All entries ${icon("right", "ic sm")}</button>` : ""}</div>
  </div>`;
}
