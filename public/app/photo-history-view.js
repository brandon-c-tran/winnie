import {
  photoHistory,
  dateMatches,
  photoPeriod,
  previousMeal,
} from "../photo-history.js?v=4.41";
import { ageAt, recordDay, usable } from "../lifetime.js?v=4.41";
import { isCarePhoto } from "../keepsakes.js?v=4.41";
import { localParts } from "../insights.js?v=4.41";
import { placeLabel } from "../places.js?v=4.41";
import { QUALITY } from "../pantry.js?v=4.41";
import { icon } from "../icons.js?v=4.41";
import { $, esc, face, person } from "./format.js?v=4.41";
import {
  detail,
  entryClock,
  eventLabel,
  hydratePhotos,
} from "./entries.js?v=4.41";
import { openReplay } from "./replay.js?v=4.41";
import { dayPage } from "./journal-view.js?v=4.41";
import { facts, sync } from "./services.js?v=4.41";
import { html, openDialog, closeDialog, toast } from "./ui.js?v=4.41";
import { entryFrames } from "../entry-history.js?v=4.41";
import { track } from "./activity.js?v=4.41";
import { state } from "./state.js?v=4.41";
import {
  discoveryMatch,
  collectionPhotoIds,
} from "./photo-discovery-view.js?v=4.41";

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthName = (key) => monthFormat.format(new Date(key + "-01T12:00Z"));
import { labelDay as date } from "../time-zone.js?v=4.41";
const dayNumber = (day) => Number(day.slice(-2));
const careName = (e) => {
  if (e.type === "poop") {
    const quality = QUALITY.find((q) => e.tags?.includes(q));
    if (quality) return quality[0].toUpperCase() + quality.slice(1);
  }
  return eventLabel(e);
};

let month = "",
  origin = "",
  visible = [],
  focused = "",
  fixed = "",
  fromDay = "";
const isCare = () => state.filter === "care-photos";
let direct = null;
const careReader = () => !!direct || isCare();
const byId = (id) =>
  (direct?.rows || visible).find((row) => row.photo.id === id);
const currentRows = () =>
  direct
    ? direct.rows.filter((row) => row.event.id !== direct.id)
    : visible.filter((row) => row.photo.id !== fixed);

// Separate from the album and its filters, including when a caregiver opens
// a log from Timeline. Keep both photo IDs stable through a sync or edit.
export function compareLog(id, photo, other, done) {
  const events = facts(),
    type = events.find((e) => e.id === id)?.type;
  const rows = entryFrames(events, id, type);
  const first = rows.find(
    (row) => row.photo.id === photo && row.event.id === id,
  );
  const second = rows.find(
    (row) => row.photo.id === other && row.event.id !== id,
  );
  if (!first || !second) {
    toast("The photos changed. Reopen this log to compare.");
    return;
  }
  track("log_compare");
  direct = { id, type, rows, done, session: sync.session };
  fromDay = "";
  fixed = first.photo.id;
  show(second);
}
function updateDirect() {
  if (direct)
    direct.rows =
      direct.session === sync.session
        ? entryFrames(facts(), direct.id, direct.type)
        : [];
}

function calendarPicker(months, redraw) {
  const root = $("photo-dates");
  root.hidden = !month && months.length < 2;
  const choices =
    month && !months.includes(month)
      ? [...months, month].sort().reverse()
      : months;
  const index = choices.indexOf(month);
  html(
    "photo-dates",
    `<button aria-label="Older month" id="photo-older" ${index === choices.length - 1 ? "disabled" : ""}>${icon("left")}</button>
    <select aria-label="Photo month" id="photo-month"><option value="">All months</option>${choices.map((key) => `<option value="${esc(key)}">${monthName(key)}</option>`).join("")}</select>
    <button aria-label="Newer month" id="photo-newer" ${index <= 0 ? "disabled" : ""}>${icon("right")}</button>`,
  );
  $("photo-month").value = month;
  const change = (key) => {
    month = key || "";
    state.limit = 60;
    redraw();
    window.scrollTo(0, 0);
  };
  $("photo-month").onchange = (ev) => change(ev.target.value);
  $("photo-older").onclick = () => change(choices[index + 1]);
  $("photo-newer").onclick = () => change(choices[index - 1]);
}

export function clearPhotoMonth() {
  month = "";
}

export function timelinePhotos(rows) {
  visible = rows
    .flatMap((day) => day.photos)
    .sort((a, b) => b.day.localeCompare(a.day) || b.time - a.time);
  refreshReader();
}

function tile({ event: e, photo: p, day, location }) {
  const care = isCare();
  const headline = care
    ? careName(e)
    : (!isCarePhoto(e) && e.note) || location || "";
  // Voice control matches the visible day, caption, time and pending state in
  // that order. Keep the complete date available even outside its month group.
  const context = (care ? eventLabel(e) : "Winnie") + ", " + date(day);
  const contextAttribute = headline || care || e.pending
    ? "aria-description"
    : "aria-label";
  return `<button class="memory-card${care ? " care-photo-record" : ""}" data-browse-photo="${esc(p.id)}" ${contextAttribute}="${esc(context)}">
    <span class="print-image"><img data-photo="${esc(p.id)}" alt="" loading="lazy">
    <time datetime="${esc(day)}">${dayNumber(day)}</time></span>
    <span class="photo-caption">${headline ? `<strong>${esc(headline)}</strong>` : ""}${care ? `<small>${esc(entryClock(e))}</small>` : ""}${e.pending ? '<span class="pending-dot">Not sent</span>' : ""}</span>
  </button>`;
}

function prints(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.day.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups]
    .map(([key, batch]) => {
      const album = !isCare();
      const collage = album && batch.length >= 3 && batch.length % 2;
      const cover = collage ? batch.slice(0, 3) : [];
      const other = batch.slice(cover.length);
      return `<section class="print-month">
      <header><h2 class="photo-month">${monthName(key)}</h2>
      ${album ? `<span>${esc(ageAt(batch[0].day))}</span>` : ""}</header>
      ${collage ? `<div class="print-cover">${cover.map(tile).join("")}</div>` : ""}
      ${other.length ? `<div class="photo-grid prints${album && other.length === 1 ? " single-print" : ""}">${other.map(tile).join("")}</div>` : ""}
    </section>`;
    })
    .join("");
}

export function renderPhotoHistory(matches, redraw) {
  const care = isCare(),
    type = $("photo-album").value;
  const collection = $("photo-collection").value;
  if (origin !== collection) {
    month = "";
    if (origin) $("photo-search").value = "";
    origin = collection;
  }
  const query = $("photo-search").value.toLowerCase().trim();
  const all = photoHistory(facts(), {
    care,
    type,
    collection: collectionPhotoIds(),
  });
  const { rows, months } = photoPeriod(all, month);
  calendarPicker(months, redraw);
  visible = rows.filter(
    ({ event, photo, day }) =>
      !query ||
      dateMatches(day, query) ||
      matches(event, query) ||
      (!care && discoveryMatch(event, photo, query)),
  );
  const count = visible.length;
  const filters = !!(month || query || (care && type !== "all"));
  $("photo-clear").hidden = !filters;
  $("photo-count").textContent =
    count.toLocaleString() + (count === 1 ? " photo" : " photos");
  $("photo-more").hidden = count <= state.limit;
  const empty = filters
    ? "No matching photos"
    : collection.startsWith("collection:")
      ? "No photos in this collection"
      : care
        ? "No care photos yet"
        : "Add a photo of Winnie";
  html(
    "photo-items",
    count
      ? prints(visible.slice(0, state.limit))
      : `<div class="album-empty">${icon(care ? "poop" : "photo", "ic")}<h3>${empty}</h3>
      ${
        filters
          ? '<button class="secondary" data-reset-album>Show all dates and clear filters</button>'
          : collection.startsWith("collection:")
            ? '<button class="secondary" data-all-memories>All memory photos</button>'
            : `<button class="px btn ink" data-add-photos>${care ? "Attach to entry" : "Choose photos"}</button>`
      }</div>`,
  );
  refreshReader();
  hydratePhotos();
}

function picture(row, comparison) {
  const { event: e, photo: p, day, location } = row;
  const care = careReader(),
    who = person(e.loggedBy),
    meal = care && previousMeal(facts(), e);
  const title = care ? eventLabel(e) : ageAt(day);
  const place = care ? placeLabel(e) : location;
  const quality =
    care && e.type === "poop" && QUALITY.find((q) => e.tags?.includes(q));
  const caption = care && e.foods?.length ? e.foods.join(" + ") : "";
  const replay =
    usable(e) && e.time <= Date.now() && localParts(e.time).day === day;
  return `<figure class="print-detail">
    <img class="detail-photo" data-photo="${esc(p.id)}" alt="${esc(title)}, ${date(day)}" draggable="false">
    <figcaption><time datetime="${esc(day)}">${date(day)}</time>
    ${
      care
        ? `<div class="print-log"><strong>${icon(e.type, "ic sm")}${esc(title)}</strong><span>${esc(entryClock(e))}</span></div>
    ${who ? `<span class="print-who">${face(e.loggedBy)}${esc(who)}</span>` : ""}`
        : `<strong>${esc(title)}</strong>`
    }
    ${quality ? `<b class="print-quality">${esc(careName(e))}</b>` : ""}
    ${caption ? `<p>${esc(caption)}</p>` : ""}
    ${place && place !== "Location saved" ? `<span>${esc(place)}</span>` : ""}
    ${e.note && (care || !isCarePhoto(e)) ? `<p>${esc(e.note)}</p>` : ""}
    ${e.pending ? '<span class="pending-dot">Not sent</span>' : ""}
    ${meal ? `<button class="print-meal" data-source-entry="${esc(meal.id)}"><small>Previous meal log</small><b>${esc(meal.foods.join(" + "))}</b><span>${date(recordDay(meal))}</span><span>${esc(entryClock(meal))}</span></button>` : ""}
    <button class="secondary print-entry" data-source-entry="${esc(e.id)}">Open entry</button>
    ${replay && !comparison ? `<button class="text-button" data-photo-replay="${esc(e.id)}" data-frame-photo="${esc(p.id)}">${icon("play", "ic sm")} Replay day</button>` : ""}
    </figcaption></figure>`;
}

function comparisonChoices(list, selected) {
  const labels = list.map(
    ({ day, event }) =>
      date(day) + (careReader() ? " at " + entryClock(event) : ""),
  );
  const totals = new Map(),
    index = new Map();
  for (const label of labels) totals.set(label, (totals.get(label) || 0) + 1);
  return labels
    .map((label, i) => {
      const count = totals.get(label);
      const position = (index.get(label) || 0) + 1;
      index.set(label, position);
      const extra = count > 1 ? " (" + position + " of " + count + ")" : "";
      return `<option value="${i}" ${i === selected ? "selected" : ""}>${esc(label)}${extra}</option>`;
    })
    .join("");
}

function readerHTML(row, pinned) {
  const { event: e, photo: p } = row;
  const list = currentRows(),
    n = list.indexOf(row);
  const title = pinned
    ? "Compare photos"
    : careReader()
      ? "Care photo"
      : "Winnie's album";
  return `<article class="print-reader">
    ${fromDay ? `<button class="text-button" id="print-return">${icon("left", "ic sm")}Back to ${date(fromDay)}</button>` : ""}
    <header><h2 id="dialog-title">${title}</h2>
    ${pinned || list.length > 1 ? `<button class="text-button" id="print-compare" aria-pressed="${!!pinned}">${pinned ? "Done" : "Compare"}</button>` : ""}</header>
    ${
      list.length > 1
        ? `<nav aria-label="${pinned ? "Second photo" : "Photos"}">
      <button id="print-prev" aria-label="Previous photo" ${n <= 0 ? "disabled" : ""}>${icon("left")}</button>
      ${pinned ? `<select aria-label="Compare with" id="print-choose">${comparisonChoices(list, n)}</select>` : `<span role="status">${n + 1} of ${list.length}</span>`}
      <button id="print-next" aria-label="Next photo" ${n >= list.length - 1 ? "disabled" : ""}>${icon("right")}</button>
    </nav>`
        : ""
    }
    <div class="print-pair${pinned ? " comparing" : ""}">${pinned ? picture(pinned, true) : ""}${picture(row, !!pinned)}</div>
    ${
      pinned
        ? ""
        : `<footer>${isCarePhoto(e) ? `<button class="text-button" data-keep-photo="${esc(p.id)}" data-id="${esc(e.id)}" aria-pressed="${!!p.keepsake}">${p.keepsake ? "Kept in Winnie" : "Keep in Winnie"}</button>` : ""}
    <button class="text-button" data-edit-photo-meta="${esc(p.id)}" data-id="${esc(e.id)}">Date &amp; place</button>
    <button class="text-button" data-download-photo="${esc(p.id)}">Save photo</button></footer>`
    }
    </article>`;
}

let readerKey = "";
function refreshReader() {
  if (!$("dialog").open || !document.querySelector(".print-reader")) return;
  updateDirect();
  const row = byId(focused),
    pinned = byId(fixed);
  if (!row || (fixed && !pinned)) {
    const careOnly =
      !careReader() &&
      facts().some(
        (e) =>
          isCarePhoto(e) &&
          e.photos?.some((p) => p.id === focused && !p.keepsake),
      );
    openDialog(
      direct
        ? '<h2 id="dialog-title">Comparison changed</h2><p role="status">One of these photos is no longer part of this comparison.</p>'
        : careOnly
          ? '<h2 id="dialog-title">Removed from memories</h2><p role="status">The photo is still attached to its care entry.</p>'
          : '<h2 id="dialog-title">Photo no longer in this view</h2><p role="status">Close to see the updated album.</p>',
    );
    $("dialog-close").focus();
    return;
  }
  const content = readerHTML(row, pinned);
  if (readerKey !== content) show(row, document.activeElement?.id, true);
}

function show(row, focusId, preserve = false) {
  if (!row) return;
  const dialog = $("dialog"),
    top = dialog.scrollTop;
  focused = row.photo.id;
  readerKey = readerHTML(row, byId(fixed));
  openDialog(readerKey);
  dialog.scrollTop = preserve ? top : 0;
  const el = document.querySelector(".print-reader");
  if ($("print-return")) $("print-return").onclick = () => dayPage(fromDay);
  const move = (d) => {
    const live = currentRows();
    const index = live.findIndex((item) => item.photo.id === focused);
    if (index >= 0) show(live[index + d], d > 0 ? "print-next" : "print-prev");
  };
  el.onkeydown = (ev) => {
    if (
      ev.target.closest("select") ||
      !["ArrowLeft", "ArrowRight"].includes(ev.key)
    )
      return;
    ev.preventDefault();
    move(ev.key === "ArrowRight" ? 1 : -1);
  };
  if ($("print-next")) {
    $("print-prev").onclick = () => move(-1);
    $("print-next").onclick = () => move(1);
  }
  const choose = $("print-choose");
  if (choose) {
    choose.oninput = (ev) => ev.stopPropagation();
    choose.onchange = (ev) => {
      ev.stopPropagation();
      show(currentRows()[Number(choose.value)], "print-choose");
    };
  }
  if ($("print-compare"))
    $("print-compare").onclick = () => {
      if (direct) {
        const { done } = direct;
        direct = null;
        return done();
      }
      if (fixed) {
        const first = byId(fixed);
        fixed = "";
        show(first, "print-compare");
      } else {
        const live = currentRows();
        const index = live.findIndex((item) => item.photo.id === focused);
        if (index < 0 || live.length < 2) return;
        fixed = focused;
        show(live[index + 1] || live[index - 1], "print-compare");
      }
    };
  const pair = el.querySelector(".print-pair");
  let down;
  pair.onpointerdown = (ev) => {
    down =
      ev.isPrimary && ev.target.matches("img")
        ? [ev.clientX, ev.clientY]
        : null;
  };
  pair.onpointercancel = () => {
    down = null;
  };
  pair.onpointerup = (ev) => {
    if (!down || !ev.isPrimary) return;
    const dx = ev.clientX - down[0],
      dy = ev.clientY - down[1];
    down = null;
    if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.6)) move(dx < 0 ? 1 : -1);
  };
  for (const b of el.querySelectorAll("[data-source-entry]"))
    b.onclick = () => {
      detail(b.dataset.sourceEntry, {
        photoReader: true,
        label: fixed ? "Back to comparison" : "Back to photo",
        open: () => {
          updateDirect();
          if (byId(focused) && (!fixed || byId(fixed))) show(byId(focused));
          else closeDialog();
        },
      });
      dialog.scrollTop = 0;
    };
  const replay = el.querySelector("[data-photo-replay]");
  if (replay) replay.onclick = () => openReplay(row.day, row.event.id, replay);
  hydratePhotos();
  const focus = focusId && $(focusId);
  (focus && !focus.disabled
    ? focus
    : $("print-compare") || $("dialog-close")
  ).focus({ preventScroll: true });
}

$("day-replay").addEventListener("close", () => queueMicrotask(refreshReader));
$("dialog").addEventListener("close", () => {
  if (!$("dialog").open && !$("day-replay").open) direct = null;
});
export function refreshComparison() {
  if (direct) refreshReader();
}

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-browse-photo]");
  if (b) {
    direct = null;
    fixed = "";
    fromDay = b.dataset.printDay || "";
    show(byId(b.dataset.browsePhoto));
  }
  if (ev.target.closest("[data-reset-album]")) $("photo-clear").click();
  if (ev.target.closest("[data-all-memories]")) {
    $("photo-collection").value = "moments";
    $("photo-collection").dispatchEvent(new Event("change"));
  }
});
