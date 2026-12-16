import { entryHistory } from "../entry-history.js?v=4.38";
import { durationLabel } from "../insights.js?v=4.38";
import { recordDay } from "../lifetime.js?v=4.38";
import { icon } from "../icons.js?v=4.38";
import { facts } from "./services.js?v=4.38";
import { $, esc } from "./format.js?v=4.38";
import { detail, entryClock } from "./entries.js?v=4.38";
import { compareLog } from "./photo-history-view.js?v=4.38";
import { openReplay } from "./replay.js?v=4.38";
import { track } from "./activity.js?v=4.38";

const date = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
function neighbor(entry, other, ahead) {
  if (!other) return "";
  const label = ahead ? "Next" : "Previous",
    gap = Math.abs(entry.time - other.time) / 60000;
  const dateText = date.format(new Date(recordDay(other) + "T12:00Z"));
  const clock = entryClock(other);
  const precise = [entry, other].every((e) => e.time_precision !== "approx");
  const short =
    precise && gap >= 1 && gap < 24 * 60
      ? durationLabel(gap) + (ahead ? " later" : " earlier")
      : recordDay(other) === recordDay(entry)
        ? clock
        : dateText;
  return `<button data-neighbor="${esc(other.id)}" aria-label="${label} ${entry.type}, ${esc(dateText)} at ${esc(clock)}">
    <strong>${!ahead ? icon("left", "ic sm") : ""}${label}${ahead ? icon("right", "ic sm") : ""}</strong>
    <span>${esc(short)}</span></button>`;
}

const markup = new WeakMap();
export function bindEntryHistory(root, entry, back) {
  const intro = root.querySelector(".detail-byline");
  if (!intro) return;
  const context = entryHistory(facts(), entry);
  let nav = root.querySelector(".entry-history");
  if (!context) {
    nav?.remove();
    return;
  }
  const { previous, next, compare, day } = context;
  const photo = entry.photos?.[0]?.id;
  const canCompare = compare && photo && !back?.photoReader;
  const content = [
    neighbor(entry, previous, false),
    day
      ? `<button data-replay-log="${day}">${icon("play", "ic sm")} Replay</button>`
      : "",
    canCompare
      ? `<button data-compare-log="${esc(photo)}" data-with="${esc(compare)}">${icon("photos", "ic sm")} Compare</button>`
      : "",
    neighbor(entry, next, true),
  ].filter(Boolean);
  if (!content.length) {
    nav?.remove();
    return;
  }
  const html = content.join("");
  if (nav && markup.get(nav) === html) return;
  if (!nav) {
    nav = document.createElement("nav");
    nav.className = "entry-history";
    nav.setAttribute("aria-label", entry.type + " history");
    intro.after(nav);
  }
  const focused = nav.contains(document.activeElement);
  nav.innerHTML = html;
  markup.set(nav, html);
  if (focused) nav.querySelector("button").focus({ preventScroll: true });
  nav.onclick = (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const {
      neighbor,
      compareLog: photoId,
      with: otherId,
      replayLog,
    } = button.dataset;
    if (neighbor) {
      track("log_neighbor");
      detail(neighbor, back);
      $("dialog").scrollTop = 0;
      const buttons = document.querySelectorAll(
        ".entry-history [data-neighbor]",
      );
      [...buttons]
        .find((b) => b.dataset.neighbor === entry.id)
        ?.focus({ preventScroll: true });
    } else if (photoId) {
      const scroll = $("dialog").scrollTop;
      compareLog(entry.id, photoId, otherId, () => {
        detail(entry.id, back);
        $("dialog").scrollTop = scroll;
        document
          .querySelector("[data-compare-log]")
          ?.focus({ preventScroll: true });
      });
    } else if (replayLog) {
      track("log_replay");
      openReplay(replayLog, entry.id, button);
    }
  };
}
