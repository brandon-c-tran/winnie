// Tabs and day navigation.
import { icon } from "../icons.js?v=4.40";
import { viewDay as careDay } from "../time-zone.js?v=4.40";
import { advanceDay } from "../care-plans.js?v=4.40";
import { $ } from "./format.js?v=4.40";
import { render } from "./today.js?v=4.40";
import { state } from "./state.js?v=4.40";
import {bindMenu,opened} from "./menu.js?v=4.40";

let selectedDay = null;
let historySection = "care",
  photosSection = "memories",
  photoCollection = "moments";
let insightReturn = null;
// Keep the chart and the selected period together on a phone. With two
// pages, the year reader can stay on the left beside the current chart.
const spread = matchMedia("(min-width:640px) and (orientation:landscape)");
function placeYear() {
  const frame = $("story-frame");
  const host = state.tab === "insights" && !spread.matches
    ? $("history-view") : $("journal-index").parentElement;
  if (frame.parentElement !== host) host.append(frame);
}
spread.addEventListener("change", placeYear);
document.addEventListener("winnie:calendar", () => {
  setTab("calendar");
});

document
  .querySelectorAll(".tab-ic, [data-icon]")
  .forEach((s) => (s.innerHTML = icon(s.dataset.icon)));
export function setTab(next) {
  document.querySelectorAll('.timeline-tools[open]').forEach(el => { el.open = false; });
  if (next === "logbook") {
    historySection = "care";
    next = "history";
  }
  document.dispatchEvent(new Event("winnie:surface-change"));
  if (state.tab !== next) state.limit = 60;
  state.tab = next;
  const calendar = next === "calendar";
  if (calendar) {
    next = "history";
    state.tab = "history";
  }
  const inStory = !calendar && ["history", "photos"].includes(next);
  $("today-view").hidden = next !== "today";
  $("wrapped-view").hidden = next !== "wrapped";
  // Reuse the active story, including its year and replay position.
  const host = $(next === "wrapped" ? "annual-slot" : "story-frame");
  if ($("wrapped").parentElement !== host) host.append($("wrapped"));
  $("plans-view").hidden = next !== "plans";
  $("story-view").hidden = !inStory && next !== "insights" && !calendar;
  $("history-view").hidden = !["history", "insights"].includes(next);
  $("photos-view").hidden = next !== "photos";
  // Each view's search and filters live beside the navigation, outside the view itself.
  $("history-index").hidden = $("history-view").hidden;
  $("photos-index").hidden = $("photos-view").hidden;
  $("timeline-index").hidden = !(next === "photos" && photosSection === "memories");
  $("journal-index").hidden = $("timeline-index").hidden;
  $("story-view").classList.toggle("is-insights", next === "insights");
  placeYear();
  if (state.tab === "history")
    state.filter = calendar ? "calendar" : historySection;
  if (state.tab === "photos") state.filter = photosSection;
  if (next === "insights") state.filter = "patterns";
  opened(next,state.filter);
  const timeline = next === "history" && !calendar;
  $("story-title").textContent = calendar
    ? "Calendar"
    : next === "insights"
      ? "Insights"
      : "Logbook";
  $("story-navigation").hidden = next === "insights" || calendar;
  $("story-add").hidden = next === "insights" || calendar;
  $("story-add").textContent =
    next === "history" ? "Add entry" : photosSection === "care-photos"
      ? "Attach photos"
      : "Add photos";
  $("insights-navigation").hidden = next !== "insights";
  $("story-back").hidden =
    !calendar && !(timeline && (historySection === "lifetime" || insightReturn));
  $("story-back-button").textContent = calendar
    ? "Back to Plans"
    : historySection === "lifetime" ? "Back to Timeline" : "Back to Insights";
  $("story-back-button").onclick = () => {
    if (calendar) setTab("plans");
    else if (historySection === "lifetime") showPhotos("memories");
    else if (insightReturn) {
      const position = insightReturn.scroll;
      insightReturn = null;
      setTab("insights");
      window.scrollTo(0, position);
    }
  };
  $("photo-collection").value = photoCollection;
  document
    .querySelector('[data-story="care"]')
    .setAttribute("aria-pressed", String(timeline && historySection !== "lifetime"));
  document
    .querySelectorAll("[data-history]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(
          !calendar &&
            next === "history" &&
            b.dataset.history === historySection,
        ),
      ),
    );
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String((next === "photos" && b.dataset.filter === photosSection) || (timeline && historySection === "lifetime" && b.dataset.filter === "memories")),
      ),
    );
  $("places-home").setAttribute(
    "aria-pressed",
    String(
      next === "photos" && ["moments", "care-photos"].includes(photosSection),
    ),
  );
  window.scrollTo(0, 0);
  render();
  const heading =
    inStory || calendar || next === "insights"
      ? $("story-title")
      : $(next + "-view").querySelector("h1");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
// Open a photo-led view inside the logbook, preserving the selected collection.
export function showPhotos(section) {
  insightReturn = null;
  if (["moments", "care-photos"].includes(section) || section.startsWith("collection:")) photoCollection = section;
  photosSection = section.startsWith("collection:") ? "moments" : section;
  state.limit = 60;
  setTab("photos");
}
$("places-home").onclick = () => showPhotos(photoCollection);
$("photo-collection").onchange = (e) => showPhotos(e.target.value);
document
  .querySelectorAll("[data-filter]")
  .forEach((b) => (b.onclick = () => showPhotos(b.dataset.filter)));
// Open the History log with no filters, optionally narrowed to one type.
export function openHistory({ type = "", from = "", to = "" } = {}) {
  insightReturn = state.tab === "insights" ? {scroll:window.scrollY} : null;
  historySection = "care";
  $("history-type").value = type;
  $("story-search").value = "";
  $("with-photos").setAttribute("aria-pressed","false");
  for (const id of ["history-from", "history-to"]) {
    $(id).value = id === "history-from" ? from : to;
    $(id).dispatchEvent(new Event("change"));
  }
  setTab("history");
}
document
  .querySelectorAll("[data-tab]")
  .forEach((b) => (b.onclick = () => { insightReturn = null; setTab(b.dataset.tab); }));
bindMenu(destination=>{
  insightReturn=null;
  if(destination==="timeline")return showPhotos("memories");
  if(destination==="places")return showPhotos("places");
  if(destination==="photos")return showPhotos(photoCollection);
  setTab(destination);
});
document.addEventListener("click", (event) => {
  const b=event.target.closest('[data-history]'); if(!b)return;
  insightReturn=null;
  if(b.dataset.history==='calendar')setTab('calendar');
  else {historySection=b.dataset.history;setTab('history');}
});
document.addEventListener("click", event => {
  document.querySelectorAll('.timeline-tools[open]').forEach(el => {
    if (!el.contains(event.target) || event.target.closest('button')) el.open = false;
  });
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const menu = document.querySelector('.timeline-tools[open]');
  if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
});

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-care-nav]");
  if (!b) return;
  if (b.dataset.careNav === "upcoming") setTab("plans");
  else {
    const insights = b.dataset.careNav === "patterns";
    if (insights && b.dataset.insightTopic) {
      state.insightView = "recent";
      state.insightTopic = b.dataset.insightTopic;
    }
    if (!insights) historySection = "care";
    setTab(insights ? "insights" : "history");
  }
});
export function followToday() {
  selectedDay = null;
}
// A null selection follows Today through midnight and after a phone wakes.
export function daySelection(today) {
  const picker = $("day-picker");
  picker.max = today;
  if (selectedDay >= today) selectedDay = null;
  picker.value = selectedDay || today;
  return picker.value;
}
function selectDay(day) {
  selectedDay = day && day < careDay() ? day : null;
  render();
}
$("day-picker").onchange = e => selectDay(e.target.value);
$("day-week").onclick = (ev) => {
  const day = ev.target.closest("[data-week-date]")?.dataset.weekDate;
  if (!day) return;
  selectDay(day);
  $("day-week").querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
};
const shiftDay = n => selectDay(advanceDay($("day-picker").value || careDay(), n, "day"));
$("day-reset").onclick = () => {
  selectDay(null);
  $("day-title").focus({ preventScroll: true });
};
$("day-jump").onclick = () => {
  selectDay(null);
  $("day-title").focus({ preventScroll: true });
  $("day-title").closest(".daylog").scrollIntoView({ block: "start" });
};
$("day-prev").onclick = () => shiftDay(-1);
$("day-next").onclick = () => shiftDay(1);
