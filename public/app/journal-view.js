import { journalGrid, journalMonths } from "../journal.js?v=4.36";
import { ageAt } from "../lifetime.js?v=4.36";
import { icon, typeColor, typeIcon } from "../icons.js?v=4.36";
import { bay } from "./bay.js?v=4.36";
import { facts } from "./services.js?v=4.36";
import {
  detail,
  entryClock,
  eventLabel,
  hydratePhotos,
} from "./entries.js?v=4.36";
import { openReplay } from "./replay.js?v=4.36";
import { html, openDialog } from "./ui.js?v=4.36";
import { $, esc, dateLabel, person } from "./format.js?v=4.36";

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const title = (month) => monthFormat.format(new Date(month + "-01T12:00Z"));
const date = (day) => dateLabel(new Date(day + "T12:00").getTime());
const paint = ["pee", "poop", "meal"];
const dayTypes = { pee: "Pee", poop: "Poop", meal: "Meal" };
let source,
  months,
  month,
  showing,
  dayContent,
  nextChange = 0;

function cell(day, days) {
  if (!day) return "<span></span>";
  const group = days.get(day),
    number = Number(day.slice(-2));
  if (!group) return `<span class="journal-blank">${number}</span>`;
  const cover = group.photos[0];
  const types = paint.filter((type) => group.types.has(type));
  const label = [
    date(day),
    group.title,
    cover && "Photo",
    ...types.map((type) => dayTypes[type]),
  ]
    .filter(Boolean)
    .join(", ");
  return `<button data-journal-day="${day}" aria-label="${esc(label)}" class="${cover ? "illustrated" : ""}">
    ${cover ? `<img loading="lazy" alt="" data-photo="${esc(cover.photo.id)}">` : ""}
    <span>${number}</span>${group.title ? icon("star", "journal-star") : ""}
    <i>${types.map((type) => `<b style="background:var(--${type})"></b>`).join("")}</i>
  </button>`;
}

function calendar() {
  const keys = [...months.keys()].reverse(),
    index = keys.indexOf(month);
  const days = months.get(month);
  if (!days) return "";
  const stamps = [...days.values()].filter((d) => d.photos.length).length;
  return `<section class="journal-page" aria-label="Winnie's calendar">
    <header><button id="journal-older" aria-label="Previous recorded month" ${index === keys.length - 1 ? "disabled" : ""}>${icon("left")}</button>
    <select id="journal-month" aria-label="Browse a month">${keys.map((key) => `<option value="${key}" ${key === month ? "selected" : ""}>${title(key)}</option>`).join("")}</select>
    <button id="journal-newer" aria-label="Next recorded month" ${index === 0 ? "disabled" : ""}>${icon("right")}</button></header>
    ${bay(month)}
    <div class="journal-grid">${["S", "M", "T", "W", "T", "F", "S"].map((d) => `<span aria-hidden="true" class="weekday">${d}</span>`).join("")}${journalGrid(
      month,
    )
      .map((day) => cell(day, days))
      .join("")}</div>
    <footer>${paint
      .filter((t) => [...days.values()].some((g) => g.types.has(t)))
      .map(
        (t) =>
          `<span><i style="background:var(--${t})"></i>${dayTypes[t]}</span>`,
      )
      .join(
        "",
      )}${stamps ? `<span>${icon("photos", "ic sm")}${stamps} ${stamps === 1 ? "day" : "days"}</span>` : ""}</footer>
  </section>`;
}

function changeMonth(next, focus) {
  if (!months.has(next)) return;
  month = next;
  renderJournal();
  const target = $(focus);
  (target && !target.disabled ? target : $("journal-month")).focus({
    preventScroll: true,
  });
  hydratePhotos();
}

export function renderJournal() {
  const rows = facts(),
    now = Date.now();
  if (rows !== source || now >= nextChange) {
    const latest = !months || month === [...months.keys()].at(-1);
    months = journalMonths(rows, now);
    if (latest || !months.has(month)) month = [...months.keys()].at(-1);
    source = rows;
    nextChange = rows.reduce(
      (at, e) => (e.time > now ? Math.min(at, e.time) : at),
      now + 60000,
    );
  }
  html("journal-index", calendar());
  const keys = [...months.keys()],
    i = keys.indexOf(month);
  if (i < 0) return;
  $("journal-month").onchange = (ev) =>
    changeMonth(ev.target.value, "journal-month");
  $("journal-older").onclick = () => changeMonth(keys[i - 1], "journal-older");
  $("journal-newer").onclick = () => changeMonth(keys[i + 1], "journal-newer");
  $("journal-index").onclick = (ev) => {
    const day = ev.target.closest("[data-journal-day]")?.dataset.journalDay;
    if (day) dayPage(day);
  };
  if ($("dialog").open && $("journal-day")) dayPage(showing, true);
}

function dayEntry(e) {
  const summary = e.foods?.join(" + ") || e.milestone || e.note;
  const who = person(e.loggedBy);
  return `<button data-journal-source="${esc(e.id)}">
    <span class="sq" style="--c:${typeColor(e.type)}">${icon(typeIcon(e.type, e.careTitle), "ic sm")}</span>
    <span><strong>${esc(eventLabel(e))}</strong>${summary ? `<span>${esc(summary)}</span>` : ""}
    ${e.pending ? '<span class="pending-dot">Not sent</span>' : ""}</span>
    <span><time>${esc(entryClock(e))}</time>${who ? `<small>${esc(who)}</small>` : ""}</span>
  </button>`;
}
function dayHTML(g) {
  if (!g) return '<h2 id="dialog-title">This day has no entries left</h2>';
  const photos = g.photos
    .map(
      ({ photo }) =>
        `<button data-browse-photo="${esc(photo.id)}" data-print-day="${g.day}" aria-label="Open photo from ${date(g.day)}"><img loading="lazy" data-photo="${esc(photo.id)}" alt=""></button>`,
    )
    .join("");
  return `<article id="journal-day">
    <header><div><h2 id="dialog-title">${date(g.day)}</h2><p class="fine">${ageAt(g.day)}</p></div>
    ${g.replay ? `<button class="secondary" id="journal-play">${icon("play", "ic sm")} Replay</button>` : ""}</header>
    ${g.title ? `<h3>${esc(g.title)}</h3>` : ""}
    ${photos ? `<div class="journal-roll">${photos}</div>` : ""}
    <div class="journal-list">${g.entries.map(dayEntry).join("")}</div>
  </article>`;
}

export function dayPage(day, refresh = false) {
  const g = months.get(day.slice(0, 7))?.get(day),
    content = dayHTML(g);
  if (refresh && dayContent === content) return;
  showing = day;
  dayContent = content;
  const scroll = refresh ? $("dialog").scrollTop : 0;
  openDialog(content);
  $("dialog").scrollTop = scroll;
  if (!g) return;
  if ($("journal-play"))
    $("journal-play").onclick = (ev) =>
      openReplay(day, g.replay, ev.currentTarget);
  for (const button of $("journal-day").querySelectorAll(
    "[data-journal-source]",
  )) {
    button.onclick = () => {
      const scroll = $("dialog").scrollTop;
      detail(button.dataset.journalSource, {
        label: "Back to " + date(day),
        open: () => {
          dayPage(day);
          $("dialog").scrollTop = scroll;
          $("dialog-close").focus({ preventScroll: true });
        },
      });
      $("dialog").scrollTop = 0;
    };
  }
  hydratePhotos();
}

$("day-replay").addEventListener("close", () =>
  queueMicrotask(() => {
    if ($("dialog").open && $("journal-day")) dayPage(showing, true);
  }),
);
