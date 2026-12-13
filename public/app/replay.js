import { track } from "./activity.js?v=4.34";
import { placeLabel } from "../places.js?v=4.34";
import { $, esc, face, person } from "./format.js?v=4.34";
import { icon, typeColor, typeIcon } from "../icons.js?v=4.34";
import { createRoom } from "../room.js?v=4.34";
import {
  illustration,
  orderedDay,
  replayDays,
  replayPhoto,
  untimed,
} from "../replay.js?v=4.34";
import {
  facts,
  room,
  roomSprite,
  harnessSprite,
  shirtSprite,
} from "./services.js?v=4.34";
import { detail, eventLabel, hydratePhotos } from "./entries.js?v=4.34";

const clock = new Intl.DateTimeFormat([], {
  timeZone: "America/Los_Angeles",
  hour: "numeric",
  minute: "2-digit",
});
const date = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const modal = $("day-replay");
let stage,
  days,
  keys,
  day,
  records = [],
  index = 0,
  timer,
  source,
  trigger;

function time(e) {
  if (untimed(e)) return "Time unknown";
  return (e.time_precision === "approx" ? "About " : "") + clock.format(e.time);
}
function context(e) {
  const parts = [];
  if (e.type === "meal" && Array.isArray(e.foods) && e.foods.length)
    parts.push(e.foods.join(", "));
  if (e.end_time > e.time && !untimed(e) && e.end_time <= Date.now())
    parts.push(Math.round((e.end_time - e.time) / 60000) + " min");
  const place = placeLabel(e);
  if (place) parts.push(place);
  if (e.note && e.note !== eventLabel(e)) parts.push(e.note);
  if (person(e.loggedBy)) parts.push("Logged by " + person(e.loggedBy));
  if (e.pending) parts.push("Not sent");
  return parts.join(" · ");
}

function stop() {
  clearTimeout(timer);
  timer = null;
  $("play-pause").innerHTML = icon("play", "ic sm") + "Play";
  $("play-pause").setAttribute("aria-label", "Play replay");
}
function play() {
  track("play");
  if (records.length < 2) return;
  if (index === records.length - 1) select(0);
  $("play-pause").innerHTML = icon("pause", "ic sm") + "Pause";
  $("play-pause").setAttribute("aria-label", "Pause replay");
  const step = () => {
    if (!modal.open || document.hidden || $("dialog").open) return stop();
    select(index + 1);
    if (index === records.length - 1) return stop();
    timer = setTimeout(step, 3500);
  };
  timer = setTimeout(step, 3500);
}
function select(i) {
  index = Math.min(Math.max(0, i), records.length - 1);
  const e = records[index];
  if (!e) return;
  $("rewind").disabled = !index;
  $("forward").disabled = index === records.length - 1;
  $("scrub").value = index;
  $("scrub").setAttribute("aria-valuetext", time(e) + " " + eventLabel(e));
  $("replay-position").innerHTML =
    `<strong>${esc(eventLabel(e))}</strong><span>${esc(time(e))}</span><small>${index + 1} / ${records.length}</small>`;
  const list = $("replay-list"),
    selected = list.children[index];
  list.querySelector('[aria-current="step"]')?.removeAttribute("aria-current");
  selected.setAttribute("aria-current", "step");
  const area = list.getBoundingClientRect(),
    box = selected.getBoundingClientRect();
  if (box.top < area.top || box.bottom > area.bottom)
    list.scrollTop += box.top - area.top - (area.height - box.height) / 2;
  stage.set(illustration(e), { instant: true });
  const photo = $("replay-photo"),
    id = replayPhoto(e, trigger?.dataset?.framePhoto);
  photo.hidden = true;
  photo.removeAttribute("data-photo");
  photo.removeAttribute("src");
  photo.alt = "";
  if (id) {
    photo.dataset.photo = id;
    photo.alt = "Winnie · " + eventLabel(e);
    photo.onload = () => {
      if (photo.dataset.photo === id && photo.naturalWidth)
        photo.hidden = false;
    };
    hydratePhotos();
  }
}

function showDay(key, keepId) {
  stop();
  day = key;
  records = orderedDay(days.get(day));
  const n = keys.indexOf(day);
  $("replay-prev").disabled = n === 0;
  $("replay-next").disabled = n === keys.length - 1;
  $("replay-date").textContent = date.format(Date.parse(day + "T12:00Z"));
  $("scrub").max = records.length - 1;
  $("scrub").disabled = $("play-pause").disabled = records.length < 2;
  const list = $("replay-list");
  const focused = list.contains(document.activeElement);
  list.innerHTML = records
    .map(
      (e, i) => `<button data-frame="${i}" style="--c:${typeColor(e.type)}">
    <span class="replay-icon">${icon(typeIcon(e.type, e.careTitle))}</span>
    <span class="scene-copy"><b>${esc(eventLabel(e))}</b><small>${esc(context(e))}</small></span>
    <span class="scene-time">${esc(time(e))}</span>${face(e.loggedBy, "record")}
  </button>`,
    )
    .join("");
  select(keepId ? records.findIndex((e) => e.id === keepId) : 0);
  if (focused) list.children[index].focus({ preventScroll: true });
}

export function refreshReplay(events) {
  if (!modal.open || source === events) return;
  const id = records[index]?.id;
  source = events;
  days = replayDays(events, Date.now());
  keys = [...days.keys()].sort();
  if (!days.has(day)) return modal.close();
  showDay(day, id);
}
export function openReplay(requested, entryId, from) {
  source = facts();
  days = replayDays(source, Date.now());
  keys = [...days.keys()].sort();
  if (!keys.length) return;
  trigger = from || document.activeElement;
  modal.showModal();
  track("replay");
  room.pause(true);
  stage ??= createRoom($("replay-room"), {
    sprite: roomSprite,
    harnessSprite,
    shirtSprite,
    still: true,
  });
  showDay(
    days.has(requested)
      ? requested
      : keys.filter((k) => k < requested).at(-1) || keys[0],
    entryId,
  );
}
$("play-day").onclick = () =>
  openReplay($("play-day").dataset.day, null, $("play-day"));
$("replay-selected").onclick = () =>
  openReplay($("day-picker").value, null, $("replay-selected"));
$("replay-close").onclick = () => modal.close();
modal.addEventListener("close", () => {
  stop();
  records = [];
  source = days = keys = null;
  $("replay-list").replaceChildren();
  $("replay-photo").removeAttribute("data-photo");
  $("replay-photo").removeAttribute("src");
  if (!$("dialog").open) room.pause(false);
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  trigger = null;
});
$("replay-list").onclick = (ev) => {
  const row = ev.target.closest("[data-frame]");
  if (row) {
    stop();
    select(Number(row.dataset.frame));
  }
};
$("play-pause").onclick = () => (timer ? stop() : play());
$("rewind").onclick = () => {
  stop();
  select(index - 1);
};
$("forward").onclick = () => {
  stop();
  select(index + 1);
};
$("replay-prev").onclick = () => showDay(keys[keys.indexOf(day) - 1]);
$("replay-next").onclick = () => showDay(keys[keys.indexOf(day) + 1]);
$("scrub").oninput = (ev) => {
  stop();
  select(Number(ev.target.value));
};
$("replay-source").onclick = () => {
  stop();
  detail(records[index].id);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && modal.open) stop();
});
$("dialog").addEventListener("close", () => {
  if (modal.open) room.pause(true);
});
