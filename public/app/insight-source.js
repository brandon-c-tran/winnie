// A selection can contain single logs or matched pairs. Hold the selected
// IDs stable while scrolling, and look up current entries before reopening.
import {
  clocks,
  labelDay,
  timeAt,
  shortDateAt,
  partsAt,
  zoneName,
  zoneTag,
} from "../time-zone.js?v=4.40";
import { usable, activityDay } from "../lifetime.js?v=4.40";
import { hasClock } from "../care-context.js?v=4.40";
import { durationLabel } from "../insights.js?v=4.40";
import { icon, typeColor, typeIcon } from "../icons.js?v=4.40";
import { mealName } from "../log-summary.js?v=4.40";
import { $, esc } from "./format.js?v=4.40";
import { facts, sync } from "./services.js?v=4.40";
import { detail, eventLabel } from "./entries.js?v=4.40";
import { openReplay } from "./replay.js?v=4.40";
import { openDialog } from "./ui.js?v=4.40";

function sourceTitle(e) {
  if (e.type === "meal") return mealName(e) || "Meal";
  return eventLabel(e);
}
function sourceTime(e, groupDay, zone) {
  const at = (time, relativeTo) => {
    const day = partsAt(time, zone).day;
    return (
      (day === relativeTo ? "" : shortDateAt(time, zone) + ", ") +
      timeAt(time, zone)
    );
  };
  const start = at(e.time, groupDay);
  const end =
    Number.isFinite(e.end_time) && e.end_time > e.time
      ? " → " + at(e.end_time, partsAt(e.time, zone).day)
      : "";
  return start + end;
}
function sourceEntry(e, groupDay) {
  const known = hasClock(e);
  const clock = !known
    ? "Time unknown"
    : (e.time_precision === "approx" ? "About " : "") +
      sourceTime(e, groupDay, clocks.zone);
  const other =
    known && clocks.other
      ? sourceTime(e, groupDay, clocks.other) +
        " " +
        zoneTag(clocks.other, e.time)
      : "";
  return `<div class="source-log">
    <button class="evidence-entry" data-source-entry="${esc(e.id)}">
      <span class="wrap-glyph" style="--c:${typeColor(e.type)}">${icon(typeIcon(e.type, e.careTitle), "ic sm")}</span>
      <span><b>${esc(sourceTitle(e))}</b>${esc(clock)}${other ? `<small>${esc(other)}</small>` : ""}</span>
      ${icon("right", "ic sm")}
    </button>
    <button data-source-replay="${esc(e.id)}" aria-label="Replay ${esc(sourceTitle(e))}, ${labelDay(activityDay(e))}, ${esc(clock)}">${icon("play", "ic sm")}</button>
  </div>`;
}
export function openSources(title, description, selection) {
  const session = sync.session;
  let limit = 30;
  function show(scroll = 0, restore = null) {
    if (session !== sync.session) return;
    const now = Date.now();
    const events = new Map(
      facts()
        .filter((e) => usable(e) && e.time <= now)
        .map((e) => [e.id, e]),
    );
    const groups = selection
      .map((row) => {
        const ids = typeof row === "string" ? [row] : row.ids;
        const entries = ids.map((id) => events.get(id));
        if (!entries.length || !entries.every(Boolean)) return null;
        return { entries, date: entries[0].time, gap: row.gap };
      })
      .filter(Boolean)
      .sort((a, b) => b.date - a.date);
    const list = groups
      .slice(0, limit)
      .map(
        ({ entries, gap }) =>
          `<div class="source-group">
      <p>${labelDay(activityDay(entries[0]))}${gap != null ? `<b>${durationLabel(gap)} apart</b>` : ""}</p>
      ${entries.map((e) => sourceEntry(e, activityDay(entries[0]))).join("")}</div>`,
      )
      .join("");
    openDialog(`<section class="insight-sources">
      <h2 id="dialog-title">${esc(title)}</h2>
      <p class="fine">${esc(description)} Times in ${esc(zoneName(clocks.zone))} time.</p>
      <div class="evidence-list">${list || "<p>No matching entries remain.</p>"}</div>
      ${groups.length > limit ? `<button class="secondary" data-source-more>Show more (${groups.length - limit} left)</button>` : ""}
    </section>`);
    const dialog = $("dialog");
    dialog.scrollTop = scroll;
    const panel = dialog.querySelector(".insight-sources");
    const buttons = [...panel.querySelectorAll("[data-source-entry]")];
    if (restore != null)
      (
        buttons.find((b) => b.dataset.sourceEntry === restore) ||
        $("dialog-close")
      ).focus({ preventScroll: true });
    panel.onclick = (ev) => {
      const button = ev.target.closest("button");
      if (!button || session !== sync.session) return;
      if (button.hasAttribute("data-source-more")) {
        const next = groups[limit].entries[0].id;
        limit += 30;
        return show(dialog.scrollTop, next);
      }
      const { sourceReplay, sourceEntry } = button.dataset;
      if (sourceReplay) {
        const e = events.get(sourceReplay);
        if (e) openReplay(activityDay(e), e.id, button);
      } else if (sourceEntry) {
        const offset = dialog.scrollTop;
        detail(sourceEntry, {
          label: "Back to entries",
          open: () => show(offset, sourceEntry),
        });
        dialog.scrollTop = 0;
      }
    };
  }
  show();
}
