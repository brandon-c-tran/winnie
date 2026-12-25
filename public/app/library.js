import { track } from "./activity.js?v=4.40";
import { renderRoutineTimes } from "./routine-view.js?v=4.40";
import { lifeInsightsHTML, bindLifeInsights } from './life-insights-view.js?v=4.40';
import { bindChanges } from "./compare-view.js?v=4.40";
import { renderLifetime, changesHTML } from './lifetime-view.js?v=4.40';
import { recordDay } from '../lifetime.js?v=4.40';
import { clearPhotoMonth, renderPhotoHistory } from "./photo-history-view.js?v=4.40";
import { renderMemories } from "./memories-view.js?v=4.40";
import { foodPoopStats } from "../pantry.js?v=4.40";
// History, Trends, and Photos: search, filters, counters, charts, evidence.
import { placeLabel } from "../places.js?v=4.40";
import { elapsed } from "../care-state.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { rhythmInsights } from "../insights.js?v=4.40";
import { recentProfile } from "../recent.js?v=4.40";
import { bindRecent, chartMode } from "./recent-view.js?v=4.40";
import { insightsView } from "../insight-view.js?v=4.40";
import { html } from "./ui.js?v=4.40";
import { labelDay } from "../time-zone.js?v=4.40";
import { $, TYPES, esc, person } from "./format.js?v=4.40";
import { facts, places } from "./services.js?v=4.40";
import { entry, eventLabel, hydratePhotos } from "./entries.js?v=4.40";
import { addPhotos } from "./photos.js?v=4.40";
import { earlierSheet } from "./logging.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { renderCalendarHistory } from './calendar-view.js?v=4.40';
import { renderPhotoDiscovery } from './photo-discovery-view.js?v=4.40';

let patternDays = 28;

// On an open book the search page has room for recent care beside the
// results. Keep the same single disclosure at the end of the phone list.
const bookLayout = matchMedia("(min-width: 640px) and (min-height: 520px) and (orientation: landscape)");
function placeLastCare() {
  const panel = $("last-care");
  $(bookLayout.matches ? "history-index" : "history-library").append(panel);
  panel.open = bookLayout.matches;
}
bookLayout.addEventListener("change",placeLastCare);
placeLastCare();

export function renderLastTimes(events) {
  const now = Date.now(),
    title = (t) => (e) =>
      e.type === "grooming" &&
      (e.careTitle || "").toLowerCase() === t.toLowerCase();
  const items = [
    ["Bath", title("Bath"), "bath", "groom"],
    ["Nails", title("Nails"), "nails", "groom"],
    ["Brush", title("Brush"), "brush", "groom"],
    ["Vet", (e) => e.type === "appointment", "vet", "care"],
    ["Meds", (e) => e.type === "medication", "pill", "care"],
    ["Training", (e) => e.type === "enrichment", "star", "care"],
  ];
  html(
    "last-times",
    items
      .map(([label, pred, ic, col]) => {
        const e = events.find((x) => x.time <= now && pred(x));
        return e
          ? `<button class="last" data-open="${esc(e.id)}" aria-label="Last ${label.toLowerCase()} ${elapsed(e.time)}"><span class="sq" style="--c:var(--${col})">${icon(ic, "ic sm")}</span><b>${label}</b><small>${elapsed(e.time)}</small></button>`
          : "";
      })
      .join(""),
  );
}
export function renderStory() {
  const isPhotos = state.tab === "photos";
  if (isPhotos) return renderGallery();
  const lifetime = state.filter === "lifetime";
  const patterns = state.filter === "patterns" || lifetime || state.filter === 'calendar';
  $("story-tools").hidden = patterns;
  const withPhotos = $("with-photos").getAttribute("aria-pressed") === "true";
  $("last-care").hidden = patterns || !$("last-times").children.length;
  $("history-clear").hidden =
    patterns ||
    !withPhotos && !["story-search", "history-type", "history-from", "history-to"].some(
      (id) => $(id).value,
    );
  $("story-count").hidden = patterns;
  $("story-count").parentElement.hidden = patterns;
  if (state.filter === 'calendar') return renderCalendarHistory();
  if (lifetime) return renderLifetime();
  if (patterns) return renderPatterns();
  for (const button of document.querySelectorAll("[data-log-filter]"))
    button.setAttribute("aria-pressed",String(button.dataset.logFilter === $("history-type").value));
  const query = $("story-search").value.toLowerCase().trim();
  let events = facts().filter((e) => matches(e, query));
  if (withPhotos) events = events.filter(e=>e.photos?.length);
  if ($("history-type").value)
    events = events.filter((e) => e.type === $("history-type").value);
  if ($("history-from").value)
    events = events.filter((e) => recordDay(e) >= $("history-from").value);
  if ($("history-to").value)
    events = events.filter((e) => recordDay(e) <= $("history-to").value);
  const count = events.length;
  $("story-count").textContent =
    count.toLocaleString() + (count === 1 ? " entry" : " entries");
  $("load-more").hidden = count <= state.limit;
  html(
    "story-items",
    count
      ? events
          .slice(0, state.limit)
          .map(
            (e, i, a) =>
              `${i === 0 || recordDay(e) !== recordDay(a[i - 1]) ? '<h2 class="history-day">' + labelDay(recordDay(e)) + "</h2>" : ""}${entry(e, { photoRecord: withPhotos || e.type === "moment" })}`,
          )
          .join("")
      : '<div class="empty"><h3>' +
          ($("history-clear").hidden
            ? "Nothing logged yet"
            : "No matching entries") +
          "</h3></div>",
  );
  hydratePhotos();
}
function matches(e, query) {
  return (
    !query ||
    [
      e.note,
      eventLabel(e),
      placeLabel(e),
      (e.tags || []).join(" "),
      (e.foods || []).join(" "),
      person(e.loggedBy),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query)
  );
}
function renderGallery() {
  const care = state.filter === "care-photos",
    gallery = state.filter === "moments" || care,
    map = state.filter === "places";
  $("photos-view").classList.toggle("is-places", map);
  $("photo-kinds").hidden = !gallery;
  $("photos-library").hidden = map;
  $("photo-tools").hidden = !gallery;
  $("album-label").hidden = !care;
  $("photo-tools").classList.toggle("care-tools", care);
  $("photo-dates").hidden = true;
  $("photo-count").hidden = !gallery;
  $("photo-count").parentElement.hidden = !gallery;
  $("photo-items").hidden = map;
  $("places-view").hidden = !map;
  $("photo-more").hidden = true;
  renderPhotoDiscovery(gallery && !care);
  if (map) {
    places.render(facts());
    return;
  }
  if (!gallery) {
    renderMemories();
    return;
  }
  renderPhotoHistory(matches, renderStory);
}
for(const button of document.querySelectorAll("[data-log-filter]")) {
  button.onclick=()=>{
    const field=$("history-type"),type=button.dataset.logFilter;
    track("filter");
    field.value=field.value===type?"":type;
    field.dispatchEvent(new Event("change"));
  };
}
$("with-photos").onclick=()=>{
  const button=$("with-photos");
  button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));
  state.limit=60;
  renderStory();
};
$("history-clear").onclick = () => {
  $("with-photos").setAttribute("aria-pressed","false");
  for (const id of [
    "story-search",
    "history-type",
    "history-from",
    "history-to",
  ])
    $(id).value = "";
  for (const id of ["history-from", "history-to"])
    $(id).dispatchEvent(new Event("change"));
  state.limit = 60;
  renderStory();
};
$("photo-search").oninput = () => {
  state.limit = 60;
  renderStory();
};
$("photo-more").onclick = () => {
  state.limit += 60;
  renderStory();
};
for (const [type, [, label]] of Object.entries(TYPES))
  $("history-type").insertAdjacentHTML(
    "beforeend",
    `<option value="${type}">${label}</option>`,
  );
for (const id of ["history-from", "history-to"])
  $(id).addEventListener("change", () => {
    const v = $(id).value,
      label = id === "history-from" ? "From" : "To";
    document.querySelector(`[data-date-text="${id}"]`).textContent = v
      ? `${label}: ${new Date(v + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" })}`
      : `${label}: any day`;
  });
for (const id of ["story-search", "history-type", "history-from", "history-to"])
  $(id).addEventListener(id === "story-search" ? "input" : "change", () => {
    state.limit = 60;
    renderStory();
  });
$("photo-album").onchange = () => {
  state.limit = 60;
  renderStory();
};
$("load-more").onclick = () => {
  state.limit += 60;
  renderStory();
};
$("story-add").onclick = () => state.tab === "history" ? earlierSheet() : addPhotos(state.filter === "care-photos");
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-add-photos]"))
    addPhotos(state.filter === "care-photos");
});
$("photo-clear").onclick = () => {
  clearPhotoMonth();
  $("photo-search").value = "";
  $("photo-album").value = "all";
  state.limit = 60;
  renderStory();
};
export function renderPatterns() {
  $("story-count").textContent = "";
  $("load-more").hidden = true;
  document.querySelectorAll("[data-insights-view]").forEach(b => {
    b.setAttribute("aria-pressed", String(b.dataset.insightsView === state.insightView));
    b.onclick = () => {
      state.insightView = b.dataset.insightsView;
      renderPatterns();
      b.focus({preventScroll:true});
    };
  });
  if (state.insightView === "compare") {
    html("story-items",changesHTML(facts()));
    return bindChanges();
  }
  if (state.insightView === "lifetime") {
    html("story-items",lifeInsightsHTML());
    return bindLifeInsights(renderPatterns);
  }
  const d = rhythmInsights(facts(),patternDays);
  const topic = state.insightTopic;
  const profile = recentProfile(d,topic);
  const quality = topic==="poop" ? foodPoopStats(d.recent,{sources:true}) : [];
  const extra = quality.length ? foodPoopHTML(quality) : "";
  html("story-items",insightsView(d,topic,extra,profile,chartMode(profile,d)));
  if ($("routine-times")) renderRoutineTimes(facts(),topic,patternDays);
  const changeDays = days => {
    patternDays = days;
    renderPatterns();
    $("pattern-window").focus({preventScroll:true});
  };
  bindRecent(profile,d,quality,changeDays);
  $("insight-activity").onchange = e => {
    state.insightTopic = e.target.value;
    renderPatterns();
    $("insight-activity").focus({preventScroll:true});
  };
  $("pattern-window").onchange = e => changeDays(Number(e.target.value));
}

function foodPoopHTML(rows) {
  const total = new Set(rows.flatMap(r=>r.pairs.map(p=>p.ids[1]))).size;
  if (total < 3) return "";
  const body = rows.map((r,i) => {
    const pct = n => n/r.tagged*100;
    return `<button data-evidence="quality-${i}" class="by-food"><b>${esc(r.food)}</b><span class="q-bar" role="img" aria-label="${esc(r.food)}, ${r.firm} firm, ${r.soft} soft, ${r.loose} loose"><i class="firm" style="width:${pct(r.firm)}%"></i><i class="soft" style="width:${pct(r.soft)}%"></i><i class="loose" style="width:${pct(r.loose)}%"></i></span><span class="muted">${r.soft+r.loose} of ${r.tagged} soft or loose</span>${icon("right","ic sm")}</button>`;
  }).join("");
  return `<section class="rhythm-question"><h3>Poop by food</h3>
    <p class="fine">The first poop before the next meal, within 24 hours. Both logs must be in this period. Mixed meals appear under each food.</p>
    ${body}<div class="legend"><span><i class="firm"></i>Firm</span><span><i class="soft"></i>Soft</span><span><i class="loose"></i>Loose</span></div></section>`;
}
