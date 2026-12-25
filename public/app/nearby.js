import { gapLabel } from "../paired-care.js?v=4.40";
import { quantile } from "../insights.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import { openReplay } from "./replay.js?v=4.40";
import {
  morningNearby,
  nearSpot,
  possibleWalk,
  radius,
} from "../nearby.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { $, TYPES, clock, esc } from "./format.js?v=4.40";
import { facts, sync } from "./services.js?v=4.40";
import { openDialog, closeDialog, html, toast } from "./ui.js?v=4.40";
import { editForm } from "./forms.js?v=4.40";
import { detail } from "./entries.js?v=4.40";

const typeLabel = (e) => TYPES[e.type][1];
import { clocks, shortDateAt, zoneName } from "../time-zone.js?v=4.40";
const stamp = (e) => shortDateAt(e.time) + " at " + clock(e.time);
let dismissed;
function card(id, action, ic, title, ...details) {
  return `<button class="spot-row" data-${action}="${esc(id)}"><span class="spot-glyph">${icon(ic)}</span>
 <span><b>${esc(title)}</b>${details.filter(Boolean).map((text) => `<small>${esc(text)}</small>`).join("")}</span>${icon("right", "ic sm")}</button>`;
}
export function nearbyButton(e) {
  const near = nearSpot(facts(), e, Date.now());
  if (!near) return "";
  return card(
    e.id,
    "nearby",
    "trip",
    "Last " + typeLabel(e).toLowerCase() + " nearby",
    stamp(near.rows[0]),
    `Logged on ${near.days} of the past 28 days`,
  );
}
const range = (i) => i * 5 + "–" + (i + 1) * 5;
const replayAttrs = (record) =>
  `data-spot-day="${record.day}" data-event="${esc(record.id)}"`;
const recordedDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function calendarDate(row) {
  return recordedDate.format(new Date(row.day + "T12:00:00Z"));
}

function medianGap({ records, hits }) {
  return hits >= 5
    ? gapLabel(quantile(records.map((r) => r.gap).filter(Number.isFinite), 0.5))
    : null;
}
export function spotChart(pattern) {
  const { records, hits, bins } = pattern;
  const median = medianGap(pattern);
  const top = Math.max(...bins.map((group) => group.length));
  const bars = bins
    .map((group, i) => {
      const sample = group.at(-1);
      const n = group.length;
      const value = top ? Math.max(1, Math.round((12 * n) / top)) : 0;
      return `<button ${sample ? replayAttrs(sample) : "disabled"} aria-label="${range(i)} minutes, ${n} ${n === 1 ? "morning" : "mornings"}${sample ? ", replay " + calendarDate(sample) : ""}">
    <span class="spot-bin"><b>${n}</b><i style="--steps:${sample ? value : 0}"></i></span>
    <span>${range(i)} min</span>
   </button>`;
    })
    .join("");
  const evidence = records
    .slice()
    .reverse()
    .map((row) => {
      const mins = Math.ceil(row.gap / 60000);
      const label =
        row.gap === null
          ? "No follow-up log"
          : (row.gap < 60000 ? "&lt;1" : mins) + " min later";
      return `<button ${replayAttrs(row)}><span>${calendarDate(row)}</span><small>${label}</small>${icon("play", "ic sm")}</button>`;
    })
    .join("");
  return `<section class="spot-pattern">
    <h3>Time from pee to poop</h3>
    <p>On <b>${hits} of ${records.length}</b> mornings here, a poop was logged within 20 minutes.${median ? ` The median gap on those ${hits} mornings was <b>${median.toLowerCase()}</b>.` : ""}</p>
    ${hits ? `<div class="spot-bars">${bars}</div><p class="spot-help">Tap a bar to replay a morning</p>` : ""}
    <details><summary>All ${records.length} mornings</summary><div class="spot-days">${evidence}</div></details>
  </section>`;
}
function showMorning(anchor) {
  const pattern = morningNearby(facts(), anchor, Date.now());
  if (!pattern) return showNearby(anchor);
  openDialog(`<h2 id="dialog-title">Mornings near this spot</h2>
    ${spotChart(pattern)}
    <p class="fine">We checked the first pee logged between 4 AM and noon in ${esc(zoneName(clocks.zone))} time over the previous 28 days, within ${radius} m of this pin. A missing log leaves the outcome unknown.</p>
    <button class="text-button" data-nearby="${esc(anchor.id)}">See all nearby pee logs</button>`);
}
function morningCard(anchor, pattern) {
  const median = medianGap(pattern);
  return card(
    anchor.id,
    "spot-morning",
    "poop",
    "Poop within 20 min of pee",
    `${pattern.hits} of ${pattern.records.length} mornings here`,
    median && `${median} median gap`,
  );
}

export function renderNearby(events, anchor, now) {
  const box = $("recent-place");
  let markup = "";
  if (
    anchor &&
    now - anchor.time <= 3600000 &&
    anchor.loggedBy === sync.session?.person
  ) {
    const walk =
      anchor.id !== dismissed &&
      possibleWalk(events, anchor, sync.session.person, now);
    const pattern = !walk && morningNearby(events, anchor, now);
    markup = walk
      ? card(
          anchor.id,
          "review-walk",
          "walk",
          "Possible walk",
          `${clock(walk.previous.time)} – ${clock(walk.anchor.time)}`,
          `Pins ${walk.meters} m apart`,
        )
      : pattern
        ? morningCard(anchor, pattern)
        : nearbyButton(anchor);
  }
  box.hidden = !markup;
  html("recent-place", markup);
}
function showNearby(anchor) {
  const near = nearSpot(facts(), anchor, Date.now());
  if (!near) return toast("No nearby logs found.");
  const { rows, days } = near;
  const row = (e) => {
    const quality = e.tags?.find((t) => ["firm", "soft", "loose"].includes(t));
    return `<button class="spot-log" data-open="${esc(e.id)}">${icon(e.type)}
      <span><b>${stamp(e)}</b><small>${quality ? `${esc(quality)} stool` : esc(typeLabel(e))}</small></span>
      ${e.photos?.length ? `<span class="spot-photo">${icon("photo", "ic sm")}<span class="sr-only">Photo</span></span>` : ""}
      ${icon("right", "ic sm")}</button>`;
  };
  openDialog(`<h2 id="dialog-title">${typeLabel(anchor)} near this spot</h2>
 <p class="spot-intro">${rows.length} earlier ${rows.length === 1 ? "log" : "logs"} across ${days} ${days === 1 ? "day" : "days"} within ${radius} m of the ${stamp(anchor)} pin.</p>
 <p class="fine">Only pins with accuracy within 50 m from the past 28 days are included.</p>
 <div class="spot-history">${rows.slice(0, 6).map(row).join("")}${rows.length > 6 ? `<details><summary>Show ${rows.length - 6} more</summary>${rows.slice(6).map(row).join("")}</details>` : ""}</div>
 <button class="text-button" id="spot-anchor">View original entry</button>`);
  $("spot-anchor").onclick = () => detail(anchor.id);
}
function reviewWalk(anchor) {
  const check = () =>
    possibleWalk(
      facts(),
      facts().find((e) => e.id === anchor.id),
      sync.session?.person,
      Date.now(),
    );
  const walk = check();
  if (!walk) return toast("These logs have changed.");
  const logs = [walk.previous, walk.anchor]
    .map(
      (e) =>
        `<div>${icon(e.type)}<b>${typeLabel(e)}</b><span>${stamp(e)}</span></div>`,
    )
    .join("");
  openDialog(`<h2 id="dialog-title">Possible walk</h2>
 <p class="spot-intro">Two potty logs have pins about ${walk.meters} m apart.</p>
 <div class="spot-pair">${logs}</div>
 <p class="fine">The pins only show where you logged. If this was a walk, check the start and end before saving.</p>
 <div class="button-row"><button class="primary" id="walk-times">Review times</button><button class="secondary" id="walk-dismiss">Dismiss</button></div>`);
  $("walk-dismiss").onclick = () => {
    track("walk_dismiss");
    dismissed = anchor.id;
    closeDialog();
    renderNearby(facts(), anchor, Date.now());
  };
  $("walk-times").onclick = () => {
    const latest = check();
    if (
      !latest ||
      latest.previous.id !== walk.previous.id ||
      latest.previous.time !== walk.previous.time ||
      latest.anchor.time !== walk.anchor.time
    ) {
      closeDialog();
      return toast("These logs have changed.");
    }
    track("walk_review");
    editForm("walk", null, {
      time: walk.previous.time,
      end_time: anchor.time,
      time_precision: "approx",
      suggestedFrom: anchor.id,
    });
  };
}
document.addEventListener("click", (ev) => {
  const frame = ev.target.closest("[data-spot-day]");
  if (frame)
    return openReplay(frame.dataset.spotDay, frame.dataset.event, frame);
  const b = ev.target.closest(
    "[data-nearby],[data-review-walk],[data-spot-morning]",
  );
  if (!b) return;
  const anchor = facts().find(
    (e) =>
      e.id ===
      (b.dataset.nearby || b.dataset.reviewWalk || b.dataset.spotMorning),
  );
  if (!anchor) return toast("Entry no longer available.");
  if (b.dataset.spotMorning) showMorning(anchor);
  else if (b.dataset.nearby) showNearby(anchor);
  else reviewWalk(anchor);
});
