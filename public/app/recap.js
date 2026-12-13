// The room greeting is temporary. The recap belongs to this person on this
// device and stays on Today until opened, even if a sync arrived offscreen.
import {
  partnerLog,
  partnerOf,
  createRecapPosition,
  careStamp,
} from "../care-context.js?v=4.35";
import { icon, typeIcon, typeColor } from "../icons.js?v=4.35";
import { $, esc, face, person } from "./format.js?v=4.35";
import { detail, eventLabel } from "./entries.js?v=4.35";
import { openDialog, html } from "./ui.js?v=4.35";
import { state } from "./state.js?v=4.35";
import { track } from "./activity.js?v=4.35";
import { facts, sync } from "./services.js?v=4.35";

const away =
  Intl.DateTimeFormat().resolvedOptions().timeZone !== "America/Los_Angeles";
let session,
  position,
  recent = [],
  visibleIds = null,
  review;
const newest = (rows) => rows.reduce((t, e) => Math.max(t, e.created), 0);
function label(row) {
  return row.type === "meal" && row.foods?.length
    ? "Meal · " + row.foods.join(" + ")
    : eventLabel(row);
}
function glyph(row) {
  return `<span class="sq" style="--c:${typeColor(row.type)}">${icon(typeIcon(row.type, row.careTitle), "ic sm")}</span>`;
}
function paintRow() {
  const card = $("partner-catchup"),
    history = $("partner-history");
  const who = person(partnerOf(session?.person));
  const since = position?.read() || 0;
  const unread = recent.filter((row) => row.created > since);
  history.hidden = !recent.length || !$("day-reset").hidden;
  if (recent.length)
    html(
      "partner-history",
      `From ${esc(who)} · Last 24 hours ${icon("right", "ic sm")}`,
    );
  card.hidden = !unread.length;
  if (!unread.length) {
    delete card.dataset.recap;
    html("partner-catchup", "");
    return;
  }
  const row = unread[0];
  card.dataset.recap = String(newest(unread));
  html(
    "partner-catchup",
    `${face(row.loggedBy, "recap-face")}
    <span class="recap-copy"><strong>From ${esc(who)}<span class="recap-count">${unread.length} new</span></strong>
      <span>${esc(label(row))} · ${careStamp(row, Date.now(), away)}</span></span>${icon("right", "ic sm")}`,
  );
}

function rowHTML(row, since) {
  const meta = [];
  if (row.who && !["us", "unknown"].includes(row.who)) meta.push(row.who);
  if (row.photos?.length)
    meta.push(
      row.photos.length === 1 ? "Photo" : row.photos.length + " photos",
    );
  if (row.pending) meta.push("Not sent");
  if (row.retroactive) meta.push("Logged later");
  const stamp = careStamp(row, Date.now(), away);
  return `<button class="recap-entry" data-recap-entry="${esc(row.id)}">
    ${glyph(row)}
    <span class="recap-copy"><strong>${esc(label(row))}${row.created > since ? '<span class="recap-count">New</span>' : ""}</strong>
    ${row.note && row.note !== eventLabel(row) ? `<span class="recap-note">${esc(row.note)}</span>` : ""}
    ${meta.length ? `<small>${esc(meta.join(" · "))}</small>` : ""}</span>
    <span class="recap-clock">${stamp}</span>${icon("right", "ic sm")}</button>`;
}

function refreshSheet() {
  const sheet = $("recap-sheet");
  if (!sheet || !review || !$("dialog").open) return;
  const rows = recent.filter((row) => row.created <= review.until);
  const more = recent.filter((row) => row.created > review.until).length;
  const message = $("recap-new");
  message.hidden = !more;
  if (more)
    message.textContent = `Show ${more} new ${more === 1 ? "entry" : "entries"}`;
  const unreadCount = rows.filter((r) => r.created > review.since).length;
  $("recap-summary").textContent =
    "Last 24 hours" + (unreadCount ? " · " + unreadCount + " new" : "");
  const content =
    rows
      .map((row) =>
        rowHTML(row, unreadCount === rows.length ? Infinity : review.since),
      )
      .join("") ||
    '<p class="fine">No entries left from the last 24 hours.</p>';
  if (content !== review.markup) {
    const active = document.activeElement?.dataset.recapEntry;
    $("recap-list").innerHTML = review.markup = content;
    if (active)
      Array.from($("recap-list").children)
        .find((b) => b.dataset.recapEntry === active)
        ?.focus({ preventScroll: true });
  }
}
function showRecap(previous) {
  if (!session || session !== sync.session) return;
  recent = partnerLog(facts(), session.person);
  const who = person(partnerOf(session.person));
  const snapshot = previous || {
    since: position.read(),
    until: newest(recent),
  };
  openDialog(`<section id="recap-sheet">
    <header>${face(partnerOf(session.person), "recap-face")}
      <div><h2 id="dialog-title">From ${esc(who)}</h2><p id="recap-summary"></p></div>
    </header>
    <button id="recap-new" class="text-button" hidden></button>
    <div id="recap-list"></div>
  </section>`);
  if (state.dialogReturn === $("partner-catchup"))
    state.dialogReturn = $("day-jump");
  $("dialog").scrollTop = 0;
  review = { ...snapshot, markup: null };
  refreshSheet();
  if (!previous) {
    track("recap_open");
    position.open(recent);
    paintRow();
    $("partner-box").hidden = true;
  }
  $("recap-new").onclick = () => showRecap();
  $("recap-list").onclick = (ev) => {
    const b = ev.target.closest("[data-recap-entry]");
    if (!b) return;
    const from = session;
    const scroll = $("dialog").scrollTop;
    track("recap_detail");
    detail(b.dataset.recapEntry, {
      label: "Back to " + who + "’s entries",
      open: () => {
        if (session !== from) return;
        showRecap(snapshot);
        $("dialog").scrollTop = scroll;
        Array.from($("recap-list").children)
          .find((item) => item.dataset.recapEntry === b.dataset.recapEntry)
          ?.focus({ preventScroll: true });
      },
    });
  };
}
$("partner-catchup").onclick = () => showRecap();
$("partner-history").onclick = () => showRecap();
window.addEventListener("storage", (ev) => {
  if (position && ev.key === position.key) paintRow();
});

export function updateRecap(active, events, now) {
  if (active !== session) {
    session = active;
    visibleIds = null;
    review = null;
    position = null;
    $("partner-box").hidden = true;
    if (active) {
      let storage;
      try {
        storage = localStorage;
      } catch {
        /* Page-local position. */
      }
      position = createRecapPosition(storage, active);
    }
  }
  recent = session ? partnerLog(events, session.person, now) : [];
  paintRow();
  refreshSheet();
  const fresh = visibleIds
    ? recent.filter((row) => !visibleIds.has(row.id))
    : [];
  visibleIds = new Set(recent.map((row) => row.id));
  return fresh;
}
