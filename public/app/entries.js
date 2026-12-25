import { track } from "./activity.js?v=4.40";
import { bindEntryHistory } from "./entry-history-view.js?v=4.40";
import { recordDay } from '../lifetime.js?v=4.40';
import { isCarePhoto } from "../keepsakes.js?v=4.40";
import { createReactionPicker } from "./reaction-picker.js?v=4.40";
import { recollectionsHTML } from './recollections.js?v=4.40';
// Entry rows, reactions, the entry detail sheet, and photo loading.
import { overdue } from "../care-state.js?v=4.40";
import { QUALITY } from "../pantry.js?v=4.40";
import { placeLabel } from "../places.js?v=4.40";
import { icon, typeIcon, typeColor } from "../icons.js?v=4.40";
import { photoCaption } from "../everyday.js?v=4.40";
import { hydratePhotos } from "./photo-display.js?v=4.40";
export { hydratePhotos };
import { room, sync } from "./services.js?v=4.40";
import { $, TYPES, esc, person, face } from "./format.js?v=4.40";
import { closeDialog, openDialog, safe, toast } from "./ui.js?v=4.40";
import { nearbyButton } from "./nearby.js?v=4.40";
import { placeSummary } from "./forms.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { canAdjustTime, hasClock, samePhotoTarget } from "../care-context.js?v=4.40";
import { changeTime } from "./correction.js?v=4.40";

// A reaction or keepsake switch updates in place. Advance the displayed
// revision only if this was the sole change since the detail was opened.
function acknowledgedDetailAction(id, previous) {
  if (state.detailId !== id) return;
  const current = sync.view().events.find(e => e.id === id);
  if (!current || current.revision !== previous + 1) return;
  for (const b of $("dialog-content").querySelectorAll(".entry-detail [data-revision]")) {
    if (Number(b.dataset.revision) === previous) b.dataset.revision = String(current.revision);
  }
}

document.addEventListener("click", safe(async ev => {
  const button = ev.target.closest("[data-keep-photo]");
  if (!button) return;
  button.disabled = true;
  try {
    const event = sync.view().events.find(e => e.id === button.dataset.id);
    const photo = event?.photos?.find(p => p.id === button.dataset.keepPhoto);
    if (!photo) throw Error("This photo is no longer attached.");
    await sync.enqueue("keepPhoto", event.id, {photoId: photo.id, keep: !photo.keepsake});
    acknowledgedDetailAction(event.id, event.revision);
    button.textContent = photo.keepsake ? "Keep in Winnie" : "Kept in Winnie";
    button.setAttribute("aria-pressed", String(!photo.keepsake));
    toast(photo.keepsake ? "Removed from Winnie. Care photo kept." : "Kept in Winnie. Care photo stays attached.");
  } finally { button.disabled = false; }
}));
const pendingReactions = new Set();
const picker = createReactionPicker({
  choices: [
    ["❤️", "Love"],
    ["😂", "Laugh"],
    ["👏", "Clap"],
  ],
  getMine: (id) =>
    sync.view().events.find((e) => e.id === id)?.reactions?.[
      sync.session?.person
    ]?.emoji,
  choose: safe(async (id, emoji) => {
    if (pendingReactions.has(id)) return;
    pendingReactions.add(id);
    refreshReactions();
    try {
      const previous = sync.view().events.find(e => e.id === id)?.revision;
      await sync.enqueue("react", id, { emoji });
      acknowledgedDetailAction(id, previous);
      if (emoji) room.react("heart");
    } finally {
      pendingReactions.delete(id);
      refreshReactions();
    }
  }),
});
const reactionEmojis = ["❤️", "😂", "👏"];
function reactions(e) {
  if (e.deletedAt) return "";
  const groups = reactionEmojis
    .map((emoji) => ({
      emoji,
      people: Object.entries(e.reactions || {})
        .filter(([, r]) => r.emoji === emoji)
        .map(([p]) => person(p)),
    }))
    .filter((g) => g.people.length);
  const description = groups
    .map((g) => g.emoji + " " + g.people.join(" and "))
    .join(", ");
  return `<div class="entry-reactions" data-reactions-for="${esc(e.id)}"><button class="reaction-trigger ${groups.length ? "has-reactions" : ""}" data-reaction-picker="${esc(e.id)}" aria-expanded="false" ${pendingReactions.has(e.id) ? 'disabled aria-busy="true"' : ""} aria-label="${esc(description ? description + ". Add or change your reaction" : "React to this entry")}">${groups.length ? groups.map((g) => `<span class="reaction-total"><span aria-hidden="true">${g.emoji}</span><span>${g.people.length}</span></span>`).join("") : '<span aria-hidden="true">' + icon("heartOpen") + '</span><span class="sr-only">React</span>'}</button></div>`;
}
document.addEventListener("click", (ev) => {
  const trigger = ev.target.closest("[data-reaction-picker]");
  if (trigger && !pendingReactions.has(trigger.dataset.reactionPicker))
    picker.open(trigger);
});
let reactionView, reactionEntries;
export function refreshReactions() {
  picker.refresh();
  const nodes = document.querySelectorAll("[data-reactions-for]");
  if (!nodes.length) return;
  const view = sync.view();
  if (reactionView !== view) {
    reactionView = view;
    reactionEntries = new Map(view.events.map(e => [e.id, e]));
  }
  nodes.forEach((node) => {
    const e = reactionEntries.get(node.dataset.reactionsFor);
    if (!e || e.deletedAt) {
      node.remove();
      return;
    }
    const holder = document.createElement("div");
    holder.innerHTML = reactions(e);
    const next = holder.querySelector("button"),
      current = node.querySelector("button");
    if (!current) return;
    current.innerHTML = next.innerHTML;
    current.className = next.className;
    current.disabled = next.disabled;
    current.setAttribute("aria-label", next.getAttribute("aria-label"));
    current.setAttribute("aria-busy", String(next.disabled));
  });
  picker.refresh();
}

function entryFacts(e, duration) {
  const quality = (e.tags || []).filter((tag) => QUALITY.includes(tag));
  const tags = (e.tags || []).filter((tag) => !QUALITY.includes(tag));
  return [
    [
      "Consistency",
      quality.map((q) => q[0].toUpperCase() + q.slice(1)).join(", "),
    ],
    ["Place", placeLabel(e)],
    ["Food", e.foods?.join(" + ")],
    ["Duration", duration],
    ["Details", tags.join(", ")],
  ]
    .filter(([, value]) => value)
    .map(
      ([label, value]) =>
        `<span class="entry-fact"><span class="fact-label">${label}</span><span>${esc(value)}</span></span>`,
    )
    .join("");
}

import {
  clocks, PACIFIC as homeZone, dateAt, labelDay, timeAt, validZone, zoneName, zoneTag,
} from "../time-zone.js?v=4.40";
export const entryClock = (e, time = e.time, zone = e.timezone || homeZone) => {
  if (time === e.time && !hasClock(e)) return "Time not exact";
  const prefix = e.time_precision === "approx" ? "About " : "";
  return prefix + timeAt(time, validZone(zone) ? zone : homeZone);
};
const entryDay = (e) => labelDay(recordDay(e));
function recordedZone(e) {
  if (!hasClock(e)) return "";
  const recorded = validZone(e.timezone) ? e.timezone : homeZone;
  const zones = [...new Set([clocks.zone, clocks.other])].filter(z => z && z !== recorded);
  if (!zones.length) return "";
  const stamp = (time, z) => dateAt(time, z) + " at " + entryClock(e, time, z) + " " + zoneTag(z, time);
  return `<div class="fine record-zone">Recorded in ${esc(zoneName(recorded))} time${zones.map(z =>
    `<div>${esc(stamp(e.time, z))}${e.end_time ? " → " + esc(stamp(e.end_time,z)) : ""}</div>`
  ).join("")}</div>`;
}
function rowClock(e, today) {
  if (!hasClock(e)) return entryClock(e);
  const zone = today ? clocks.zone : validZone(e.timezone) ? e.timezone : homeZone;
  return entryClock(e, e.time, zone) +
    (zone !== clocks.zone || (today && clocks.other) ? " " + zoneTag(zone,e.time) : "");
}
function entryDate(e) {
  const start = entryDay(e);
  const end =
    e.end_time != null && entryDay({ time: e.end_time, timezone: e.timezone });
  return `<dl class="entry-dates"><div><dt>Date</dt><dd>${start}</dd></div><div><dt>${end ? "Started" : "Time"}</dt><dd>${entryClock(e)}</dd></div>${end ? `<div><dt>Ended</dt><dd>${end !== start ? end + "<br>" : ""}${entryClock(e, e.end_time)}</dd></div>` : ""}</dl>`;
}
function rowResult(e) {
  if (e.type === "poop") {
    const quality = (e.tags || []).filter((tag) => QUALITY.includes(tag));
    if (quality.length)
      return (
        quality.map((q) => q[0].toUpperCase() + q.slice(1)).join(", ") +
        " stool"
      );
  }
  if (e.type === "meal" && e.foods?.length) return e.foods.join(", ");
  if (e.end_time != null)
    return e.end_time < e.time
      ? "Time needs review"
      : `${Math.round((e.end_time - e.time) / 60000)} min`;
  if (["nap", "slumber", "walk"].includes(e.type)) return e.historical || overdue(e) ? "End not recorded" : "In progress";
  return "";
}

export function entry(e, { photoRecord = false, fullPhoto = false, today = false } = {}) {
  const result = rowResult(e);
  const author = person(e.loggedBy);
  const portrait = face(e.loggedBy, "record");
  const signature = portrait
    ? `<span class="record-author" aria-label="Logged by ${esc(author)}">${portrait}<span>${esc(author)}</span></span>`
    : `<span class="record-author"><span class="sq" style="--c:${typeColor(e.type)}" aria-hidden="true">${icon(typeIcon(e.type, e.careTitle), "ic sm")}</span></span>`;
  const photo = photoRecord && e.photos?.length ? e.photos[0] : null;
  return `<div class="feed-entry signed-entry${photo ? ` care-photo-record${fullPhoto ? " full-photo-record" : " compact-photo-record"}` : ""}${e.id === state.freshEntry ? " fresh" : ""}">
    <button class="entry" data-open="${esc(e.id)}"><span class="entry-body"><span class="entry-title">${esc(eventLabel(e))}</span>${result ? `<span class="entry-result">${esc(result)}</span>` : ""}${e.note && e.note !== eventLabel(e) ? `<span class="entry-note">${esc(e.note)}</span>` : ""}${signature}${e.pending ? '<span class="pending-dot">Not sent</span>' : ""}</span></button>
    ${photo ? `<button class="record-photo" data-open="${esc(e.id)}" aria-label="Open ${e.photos.length} ${e.photos.length === 1 ? "photo" : "photos"} from ${esc(eventLabel(e))}"><img data-photo="${esc(photo.id)}" alt="${esc(photoCaption(e))}" loading="lazy">${e.photos.length > 1 ? `<span>${e.photos.length} photos</span>` : ""}</button>` : ""}
    <div class="entry-footer"><time class="entry-time" datetime="${new Date(e.time).toISOString()}">${esc(rowClock(e,today))}</time>${!photo && e.photos?.length ? `<button class="entry-photo-link" data-open="${esc(e.id)}">${icon("photo", "ic sm")}<span>${e.photos.length} ${e.photos.length === 1 ? "photo" : "photos"}</span></button>` : ""}${reactions(e)}</div>
  </div>`;
}

// Keep the read-only sheet current without disturbing editors, picker sessions
// or the return button supplied by the source (meal, photos, recap or Replay).
const detailState = new WeakMap();
function removalSummary(e) {
  const who = person(e.loggedBy);
  return `<p class="remove-summary"><strong>${esc(eventLabel(e))}</strong>
    ${e.foods?.length ? `<span>${esc(e.foods.join(" + "))}</span>` : ""}
    ${who ? `<small>Logged by ${esc(who)}</small>` : ""}</p>`;
}
function detailContent(e, revision = e.revision) {
  const id = e.id;
  if (e.deletedAt) {
    return `<h2 id="dialog-title" role="status">Entry removed</h2>${removalSummary(e)}${entryDate(e)}<p class="fine">Restoring puts it back for both of you.</p><div class="button-row"><button class="secondary" data-restore="${esc(id)}" data-revision="${e.revision}">Restore entry</button></div><p id="form-error" class="error" role="alert"></p>`;
  }
  return `<div class="detail-intro">${face(e.loggedBy, "detail-portrait") || `<span class="sq" style="--c:${typeColor(e.type)}">${icon(typeIcon(e.type, e.careTitle), "ic sm")}</span>`}<div class="detail-intro-copy"><header class="detail-heading"><h2 id="dialog-title">${esc(eventLabel(e))}</h2><button class="text-button" data-edit="${esc(id)}">Edit entry</button></header><p class="detail-author">${person(e.loggedBy) ? `Logged by <strong>${esc(person(e.loggedBy))}</strong>` : "Person not recorded"}</p></div></div>
      <div class="detail-byline">${entryDate(e)}${reactions(e)}</div>
      ${recordedZone(e)}
      ${e.provenance ? `<details class="detail-section"><summary>Original note</summary><p>${esc(e.provenance.header || "")}</p><pre class="source-note">${esc(e.provenance.raw || e.provenance.text || "")}</pre><p class="fine">${esc((e.provenance.flags || []).join("; "))}</p>${!e.provenance.reviewed && e.provenance.flags?.length ? `<button class="text-button" data-review-note="${esc(e.id)}">Mark source question reviewed</button>` : ""}<p class="fine">${esc(e.provenance.file || "")} ${e.provenance.line ? "line " + e.provenance.line : ""}</p></details>` : ""}
      ${e.pending ? '<p class="pending-dot">Not sent yet</p>' : ""}
      ${e.end_time != null && e.end_time < e.time ? '<p class="error">This historical end time is before its start. Edit the entry to correct it; its original value has been preserved.</p>' : ""}
      ${e.note ? `<p class="detail-notes">${esc(e.note)}</p>` : ""}
      ${e.foods?.length || (e.who && e.who !== "us") || e.tags?.some((t) => !QUALITY.includes(t)) ? `<div class="detail-facts">${entryFacts({ foods: e.foods, tags: (e.tags || []).filter((t) => !QUALITY.includes(t)) }, "")}${e.who && e.who !== "us" ? `<span class="entry-fact"><span class="fact-label">Care by</span><span>${esc(e.who)}</span></span>` : ""}</div>` : ""}
      ${e.type === "poop" ? `<section class="detail-section"><h3>Consistency</h3><div class="signal-buttons">${QUALITY.map((q) => `<button aria-pressed="${e.tags?.includes(q) || false}" data-quality="${q}" data-id="${esc(id)}" class="${e.tags?.includes(q) ? "selected" : ""}">${q[0].toUpperCase() + q.slice(1)}</button>`).join("")}</div></section>` : ""}
      <section class="detail-section detail-place"><div class="detail-section-heading"><h3>Place</h3><button class="text-button" data-place="${esc(id)}">${placeLabel(e) ? "Edit place" : "Add place"}</button></div>${placeLabel(e) ? placeSummary(e) : '<p class="fine">No place recorded</p>'}${nearbyButton(e)}</section>
      <section class="detail-section"><div class="detail-section-heading"><h3>Photos${e.photos?.length ? ` <span class="fine">${e.photos.length}</span>` : ""}</h3><div class="detail-photo-add"><button class="text-button" data-photo-camera="${esc(id)}">Take photo</button><button class="text-button" data-photo-library="${esc(id)}">Choose photo</button></div></div>${(e.photos || []).map((p) => `<figure class="detail-image"><img class="detail-photo" data-photo="${esc(p.id)}" alt="${esc(photoCaption(e))}"><figcaption class="photo-actions">${isCarePhoto(e) ? `<button class="text-button" data-keep-photo="${esc(p.id)}" data-id="${esc(id)}" aria-pressed="${p.keepsake === true}">${p.keepsake ? "Kept in Winnie" : "Keep in Winnie"}</button>` : ""}<button class="text-button" data-edit-photo-meta="${esc(p.id)}" data-id="${esc(id)}">Date & place</button><button class="text-button" data-download-photo="${esc(p.id)}">Save photo</button><button class="text-button danger" data-remove-photo="${esc(p.id)}" data-id="${esc(id)}" data-revision="${revision}">Remove photo</button></figcaption></figure>`).join("")}${!e.photos?.length ? '<p class="fine">No photos attached</p>' : ""}</section>
      ${["pee", "poop"].includes(e.type) ? `<section class="detail-section"><h3>Who started it?</h3><div class="signal-buttons">${["He asked", "We took him out"].map((s) => `<button aria-pressed="${e.signal === s}" data-signal="${s}" data-id="${esc(id)}" class="${e.signal === s ? "selected" : ""}">${s}</button>`).join("")}</div></section>` : e.signal ? `<p>${esc(e.signal)}</p>` : ""}
      ${e.photos?.length || e.milestone ? `<section class="detail-section"><h3>Remembering this day</h3>${recollectionsHTML(e)}<button class="text-button" data-recollect="${esc(id)}">${e.recollections?.[sync.session?.person]?.text ? "Edit my recollection" : "Add a recollection"}</button></section>` : ""}
      <footer class="detail-section"><button class="text-button danger" data-delete="${esc(id)}" data-revision="${revision}">Remove entry</button></footer><p id="form-error" class="error" role="alert"></p>`;
}
function bindDetail(root, e, back) {
  const id = e.id;
  detailState.set(root, { entry: e, back });
  // A picture is the main reason to revisit many of these logs. Leave
  // empty attachment controls below the location when there isn't one.
  const photos = root.querySelector(".detail-image")?.closest("section");
  const place = root.querySelector(".detail-place");
  if (photos && place) place.before(photos);
  bindEntryHistory(root, e, back);
  if (canAdjustTime(e, sync.session?.person)) {
    const time = $("dialog-content").querySelector(
      ".entry-dates div:nth-child(2) dd",
    );
    const button = document.createElement("button");
    button.className = "time-link";
    button.id = "detail-time";
    button.setAttribute(
      "aria-label",
      "Change " + e.type + " time, " + time.textContent,
    );
    button.textContent = time.textContent;
    button.onclick = () => changeTime(id, () => detail(id, back));
    time.replaceChildren(button);
  }

  hydratePhotos();
}
function activeDetail() {
  return $("dialog-content").querySelector(".entry-detail");
}
export function detail(id, back = null) {
  const e = sync.view().events.find((e) => e.id === id);
  if (!e) {
    toast("This entry isn’t available yet. Refresh to try again.");
    return;
  }
  const returning = state.detailId === id && detailState.get(activeDetail());
  if (returning) back ??= returning.back;
  openDialog(
    '<article class="entry-detail">' + detailContent(e) + "</article>",
  );
  if (back?.open && back.label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button entry-return";
    button.innerHTML = icon("left", "ic sm") + esc(back.label);
    button.onclick = back.open;
    $("dialog-content").prepend(button);
    button.focus({ preventScroll: true });
  }
  state.detailId = id;
  bindDetail(activeDetail(), e, back);
  if (!returning) track("detail");
}

// Compare the facts shown here. Server receipts, background reactions and
// timestamp metadata alone must not scroll a photo away or dismiss its picker.
function detailFacts(e) {
  return {
    entry: [e.type, e.kind, e.careTitle, !!e.deletedAt],
    time: [e.time, e.end_time, e.time_precision, e.timezone || homeZone],
    caregiver: [e.loggedBy, e.who || "us"],
    food: e.foods || [],
    note: e.note || "",
    tags: e.tags || [],
    signal: e.signal || "",
    place: [e.location || "", e.placePin || null],
    photos: (e.photos || []).map((p) => [p.id, !!p.keepsake, p.metadata]),
    memories: [e.milestone, e.recollections],
    source: e.provenance,
  };
}
function updatedFacts(previous, entry) {
  const a = detailFacts(previous),
    b = detailFacts(entry);
  const changed = Object.keys(b).filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
  if (!changed.length) return "";
  if (previous.deletedAt && !entry.deletedAt) return "Entry restored.";
  if (changed.length > 2) return changed.length + " details updated.";
  const what = changed.join(" and ");
  return what[0].toUpperCase() + what.slice(1) + " updated.";
}
function controlKey(button) {
  if (button.id) return button.id;
  const { revision, ...keys } = button.dataset;
  return JSON.stringify(keys);
}
// A camera may stay open while the other phone corrects the log. A new
// destination needs a fresh choice. Tag changes can update in place.
function refreshQuickPhoto(original) {
  const dialog = $("dialog");
  if (
    !dialog.open ||
    dialog.querySelector("#undo-quick:disabled, [data-photo-camera]:disabled")
  )
    return;
  const row = sync.view().events.find((e) => e.id === original.id);
  if (!samePhotoTarget(original, row)) {
    $("toast").hidden = true;
    state.lastUndo = null;
    if (!row) {
      closeDialog();
      toast("This entry is no longer available.");
      return;
    }
    detail(row.id);
    if (!row.deletedAt) {
      const message = document.createElement("p");
      message.className = "changed-log";
      message.setAttribute("role", "status");
      message.textContent =
        "This entry changed. Check it before adding a photo.";
      $("dialog-content").prepend(message);
    }
    dialog.scrollTop = 0;
    $("dialog-close").focus({ preventScroll: true });
    return;
  }
  for (const button of dialog.querySelectorAll("[data-quality]")) {
    const pressed = row.tags?.includes(button.dataset.quality) || false;
    button.classList.toggle("selected", pressed);
    button.setAttribute("aria-pressed", String(pressed));
  }
}
export function refreshOpenEntry() {
  if (state.quickPhoto) return refreshQuickPhoto(state.quickPhoto);
  const id = state.detailId;
  if (!id || !$("dialog").open) return;
  const root = activeDetail(),
    prior = detailState.get(root);
  if (!prior || prior.entry.id !== id) return;
  const e = sync.view().events.find((row) => row.id === id);
  if (root.querySelector("[data-photo-camera]:disabled")) return;
  if (!e) {
    // An unsent entry can be withdrawn from a different window without
    // leaving a shared tombstone. Never offer Restore or a stale edit.
    if (!prior.missing) {
      root.innerHTML =
        '<h2 id="dialog-title" role="status">Entry unavailable</h2><p>This entry is no longer in the log on this phone.</p>';
      prior.missing = true;
      $("dialog").scrollTop = 0;
    }
    return;
  }
  // Another entry can change the neighbors even when this one is unedited.
  if (!prior.missing && !e.deletedAt) bindEntryHistory(root, e, prior.back);
  if (!prior.missing && (e === prior.entry || e.pending)) return;
  if (!e.pending) root.querySelector(".pending-dot")?.remove();
  const message = prior.missing
    ? "Entry available again."
    : updatedFacts(prior.entry, e);
  if (!message) {
    prior.entry = e;
    return;
  }
  const dialog = $("dialog"),
    scroll = dialog.scrollTop;
  const wasOpen = root.querySelector("details[open]");
  const focused = root.contains(document.activeElement)
    ? controlKey(document.activeElement)
    : null;
  // Keep the removal guard anchored to the version the reader actually
  // opened. The first tap after a change still asks them to check it.
  const revision =
    Number(root.querySelector("[data-delete]")?.dataset.revision) ||
    prior.entry.revision;
  root.innerHTML =
    (e.deletedAt
      ? ""
      : '<p role="status" class="changed-log">' + esc(message) + "</p>") +
    detailContent(e, revision);
  bindDetail(root, e, prior.back);
  if (wasOpen && root.querySelector("details"))
    root.querySelector("details").open = true;
  if (focused) {
    const target = [...root.querySelectorAll("button,summary,a")].find(
      (b) => controlKey(b) === focused,
    );
    (target || $("dialog-close")).focus({ preventScroll: true });
  }
  dialog.scrollTop = e.deletedAt ? 0 : scroll;
}
export function eventLabel(e) {
  if (e.careTitle) return e.careTitle;
  return e.type === "covered_gap" &&
    (e.kind === "trainer" || e.who === "trainer")
    ? "Trainer visit"
    : TYPES[e.type]?.[1] || e.type;
}

export function confirmRemoval(id, revision, photoId) {
  const session = sync.session;
  const current = () => sync.view().events.find((e) => e.id === id);
  const changed = () => {
    if (session !== sync.session) return;
    detail(id);
    const notice = document.createElement("p");
    notice.className = "changed-log";
    notice.setAttribute("role", "alert");
    notice.textContent =
      "This entry changed. Check it before removing anything.";
    $("dialog-content").prepend(notice);
    $("dialog").scrollTop = 0;
  };
  const e = current(),
    photo = photoId && e?.photos?.find((p) => p.id === photoId);
  if (!e || e.deletedAt || revision !== e.revision || (photoId && !photo))
    return changed();
  const count = e.photos?.length || 0;
  const subject = photo ? "photo" : "entry";
  openDialog(`<h2 id="dialog-title">Remove this ${subject}?</h2>
    ${removalSummary(e)}${entryDate(e)}
    ${photo ? `<div class="change-photo"><img data-photo="${esc(photoId)}" alt="Photo to remove"><button class="text-button" data-download-photo="${esc(photoId)}">Save a copy</button></div>` : e.note ? `<p class="remove-summary">${esc(e.note)}</p>` : ""}
    <p class="fine">${photo ? "This removes the photo for both of you. The entry stays." : count ? "This removes the entry and " + (count === 1 ? "its photo" : count + " photos") + " for both of you." : "This removes the entry for both of you."}</p>
    <div class="button-row"><button class="secondary" data-open="${esc(id)}">Keep it</button><button class="secondary danger" id="confirm-removal" data-confirm-delete="${esc(id)}">Remove ${subject}</button></div>
    <p id="form-error" class="error" role="alert"></p>`);
  if (photo) hydratePhotos();
  const button = $("confirm-removal");
  button.onclick = safe(async () => {
    if (session !== sync.session || button.disabled) return;
    if (current()?.revision !== revision) return changed();
    button.disabled = true;
    try {
      await sync.enqueue(
        photo ? "removePhoto" : "delete",
        id,
        photo ? { photoId } : {},
        revision,
      );
      if (session !== sync.session) return;
      if (button.isConnected) closeDialog();
      const undo = async () => {
        if (session !== sync.session) return false;
        if (!photo) return sync.enqueue("restore", id, {}, revision + 1);
        await sync.enqueue(
          "attach",
          id,
          { photoId, ...(photo.metadata ? { metadata: photo.metadata } : {}) },
          revision + 1,
        );
        if (photo.keepsake)
          await sync.enqueue(
            "keepPhoto",
            id,
            { photoId, keep: true },
            revision + 2,
          );
      };
      toast(
        photo ? "Photo removed" : "Entry removed",
        undo,
        photo ? [["View entry", () => detail(id)]] : [],
      );
    } finally {
      button.disabled = false;
    }
  });
}
