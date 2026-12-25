// The annual reader reuses Wrapped from Insights and Timeline. It never
// changes the date or the selected chart in This week.
import { $ } from "./format.js?v=4.40";
import { setTab } from "./nav.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { sync } from "./services.js?v=4.40";
import { previewCard, openCard } from "./year-card.js?v=4.40";
import { html } from "./ui.js?v=4.40";

export const stories = {
  milestones: ["star", "Milestones"],
  walks: ["walk", "Time on walks"],
  food: ["meal", "What he ate"],
  ritual: ["earlier", "Morning order"],
  shift: ["history", "Changing times"],
  year: ["calendar", "Year in pixels"],
  together: ["heart", "Shared days"],
  spot: ["walk", "Morning spot"],
  album: ["photos", "Keepsakes"],
  places: ["trip", "Cities"],
  log: ["book", "Care totals"],
};
let previous = null,
  cover = null;
const split = () => getComputedStyle($("wrapped-view")).display === "grid";
export function openYear(trigger) {
  previous = {
    tab: state.tab,
    trigger,
    scroll: window.scrollY,
    session: sync.session,
  };
  $("annual-return").lastElementChild.textContent =
    state.tab === "today"
      ? "Today"
      : state.tab === "photos"
        ? "Timeline"
        : "Insights";
  setTab("wrapped");
  $("year-stage").scrollTop = $("annual-index").scrollTop = 0;
}
function back() {
  const target = previous;
  previous = null;
  if (!target || target.session !== sync.session) return setTab("today");
  setTab(target.tab);
  window.scrollTo(0, target.scroll);
  target.trigger.focus({ preventScroll: true });
}
$("annual-return").onclick = back;
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    state.tab === "wrapped" &&
    !document.querySelector("dialog[open]") &&
    !e.defaultPrevented
  )
    back();
});
$("annual-jump").onclick = () => {
  const h = $("annual-directory").querySelector("h2");
  h.focus({ preventScroll: true });
  h.scrollIntoView({ block: "start" });
};

export function paintYear(data, chapter, select) {
  if (state.tab !== "wrapped") return;
  const art = $("annual-cover");
  art.hidden = $("annual-card").hidden = $("annual-jump").hidden = !data;
  if (!data) {
    cover = null;
    html("annual-links", "<p>No recorded days in this edition.</p>");
    $("annual-links").onclick = null;
    return;
  }
  const count = data.keys.length;
  const year = data.edition;
  const ongoing = year === data.today.slice(0, 4);
  const outfit = sync.view().profile.roomOutfit || "bandanna";
  const card = { year, count, ongoing, outfit };
  const next = JSON.stringify(card);
  if (cover !== next) {
    cover = next;
    $("annual-dates").textContent = year + (ongoing ? " so far" : "");
    $("annual-days").textContent =
      count + (count === 1 ? " day" : " days") + " in his log";
    const canvas = art.querySelector("canvas");
    previewCard(canvas, card).catch(() => {
      if (next === cover) canvas.hidden = true;
    });
    art.onclick = $("annual-card").onclick = () => openCard(card);
  }
  const counts = {
    ritual: data.order?.percent + "%",
    shift:
      data.trends.length +
      (data.trends.length === 1 ? " routine" : " routines"),
    year: data.keys.length + (data.keys.length === 1 ? " day" : " days"),
    together: data.together?.days.length + " days",
    spot: data.spot?.records.length + " mornings",
    food: data.summary.named + " named",
    walks: data.summary.walks.rows.length + " timed",
    milestones: data.summary.milestones.length,
    album: data.photos.length,
    places: data.cities?.count,
    log: data.pixels.reduce((sum, n) => sum + n, 0).toLocaleString("en-US"),
  };
  html(
    "annual-links",
    data.chapters
      .map((key, index) => {
        const [symbol, label] = stories[key];
        return `<button data-chapter-index="${key}"><span class="annual-icon">${icon(symbol, "ic sm")}</span><span>${label}</span><small>${counts[key]}</small><span class="sr-only">${index + 1} of ${data.chapters.length}</span></button>`;
      })
      .join(""),
  );
  const list = $("annual-links");
  for (const b of list.children)
    b.setAttribute("aria-pressed", String(b.dataset.chapterIndex === chapter));
  list.onclick = (event) => {
    const hit = event.target.closest("[data-chapter-index]");
    if (!hit) return;
    select(hit.dataset.chapterIndex);
    $("year-stage").scrollTop = 0;
    if (!split()) window.scrollTo(0, 0);
    $("wrapped").querySelector("h2").focus({ preventScroll: true });
  };
}
