// Only the change shown here is authorized when the user picks a version.
import { includesNewPin, reviewEntry, separateCare } from "../sync.js?v=4.40";
import { $, clock, dateLabel, esc, face, person } from "./format.js?v=4.40";
import { eventLabel, hydratePhotos } from "./entries.js?v=4.40";
import { sync } from "./services.js?v=4.40";

function stamp(time, precision) {
  if (!Number.isFinite(time)) return "";
  const label = dateLabel(time);
  return ["date", "day", "unknown", "interval"].includes(precision)
    ? label
    : label + " at " + (precision === "approx" ? "about " : "") + clock(time);
}
function line(label, value) {
  return `<div><b>${esc(label)}</b>${esc(value || "None")}</div>`;
}
function differences(e, payload) {
  const has = (key) => Object.hasOwn(payload, key);
  return [
    has("type") && line("Entry", e.type && eventLabel(e)),
    (has("time") || has("time_precision")) &&
      line("Time", stamp(e.time, e.time_precision)),
    has("end_time") && line("Ended", stamp(e.end_time)),
    has("careTitle") && line("Title", e.careTitle),
    has("who") && line("Care by", e.who),
    has("foods") && line("Food", e.foods?.join(" + ")),
    has("tags") && line("Tags", e.tags?.join(", ")),
    has("note") && line("Note", e.note),
    has("location") && line("Place", e.location),
    has("placePin") && line("Location pin", e.placePin ? "Saved" : "None"),
    has("milestone") && line("Milestone", e.milestone),
    has("routine") && line("Routine", e.routine),
    has("goal") && line("Practicing", e.goal),
  ]
    .filter(Boolean)
    .join("");
}
function changeText(q, current, mine) {
  const { kind, payload: p } = q.command;
  if (!mine && current?.deletedAt) return "Entry removed";
  if (!mine && !current) return "No shared entry";
  const e = mine ? { ...current, ...p } : current;
  switch (kind) {
    case "delete":
      return mine
        ? "Remove this entry"
        : e.note
          ? line("Note", e.note)
          : "Keep this entry";
    case "restore":
      return mine ? "Restore this entry" : "Keep as is";
    case "attach":
      return mine ? "Add one photo" : "Keep photos as they are";
    case "removePhoto":
      return mine ? "Remove one photo" : "Keep this photo";
    case "keepPhoto":
      return mine
        ? p.keep
          ? "Show in Winnie"
          : "Hide from Winnie"
        : "Keep photo settings";
    case "recollect":
      return line("Memory", mine ? p.text : e.recollections?.[q.person]?.text);
    case "react":
      return line("Reaction", mine ? p.emoji : e.reactions?.[q.person]?.emoji);
    case "photoMetadata": {
      const m = mine
        ? p.metadata
        : e.photos?.find((x) => x.id === p.photoId)?.metadata;
      return (
        line("Photo time", m?.wall?.replace("T", " ")) +
        line("Place", m?.location || (m?.pin ? "Pin saved" : ""))
      );
    }
    case "create":
      if (separateCare(q))
        return differences(
          e,
          p.type === "meal"
            ? { time: true, foods: true }
            : { time: true, note: true },
        );
      return differences(e, p) || "New entry";
    default:
      return (
        differences(e, p) ||
        (mine ? "Apply the pending changes" : "Keep current details")
      );
  }
}
function version(q, current, mine) {
  const who = mine
    ? q.person
    : separateCare(q)
      ? current?.loggedBy
      : current?.editedBy || current?.loggedBy;
  const title = mine ? "This phone" : "Shared now";
  return `<section class="change-side ${mine ? "local" : "shared"}"><header>${face(who)}<strong>${title}</strong>${person(who) ? `<span>${esc(person(who))}</span>` : ""}</header>${changeText(q, current, mine)}</section>`;
}
function changeCard(q) {
  const { eventId, operationId, kind, payload } = q.command;
  const related = sync.data.queue.filter(
    (row) => row.command.eventId === eventId,
  );
  if (related[0] !== q)
    return `<p class="fine" data-waiting-choice role="status">The next change will be ready to review when your previous choice syncs.</p>`;
  const current = reviewEntry(sync.data, q);
  const source = current || payload;
  const title =
    kind === "profile"
      ? "Shared settings"
      : source.type
        ? eventLabel(source)
        : "Care entry";
  const subtitle = [
    stamp(source.time, source.time_precision),
    source.foods?.join(" + "),
    source.photos?.length
      ? source.photos.length +
        (source.photos.length === 1 ? " photo" : " photos")
      : "",
  ]
    .filter(Boolean)
    .map((value) => `<span>${esc(value)}</span>`)
    .join("");
  const separate = separateCare(q);
  const sameKind = separate && current.type === payload.type;
  const near =
    sameKind &&
    !current.deletedAt &&
    Math.abs(current.time - payload.time) <= 15 * 60000;
  const heading = near
    ? payload.type === "meal"
      ? "Is this a second meal?"
      : "Two medication entries?"
    : separate
      ? eventLabel(payload)
      : title;
  const why = !separate
    ? q.error
    : current.deletedAt
      ? "The other entry was removed. Yours is still on this phone."
      : !sameKind
        ? "The other entry changed to " + eventLabel(current) + "."
        : near
          ? "These times are within 15 minutes of each other."
          : "The shared log changed. Check both entries.";
  const canApply =
    (q.current || q.followUp) &&
    current &&
    (!current.deletedAt || kind === "restore" || separate) &&
    (!["create", "recover"].includes(kind) || separate);
  const destructive = ["delete", "removePhoto"].includes(kind);
  const localLabel = separate
    ? current.deletedAt
      ? "Log mine"
      : "Log separately"
    : kind === "delete"
      ? "Remove entry"
      : kind === "removePhoto"
        ? "Remove photo"
        : kind === "attach"
          ? "Attach photo"
          : kind === "restore"
            ? "Restore entry"
            : "Use my changes";
  const photo =
    payload.photoId &&
    ["attach", "removePhoto", "keepPhoto", "photoMetadata"].includes(kind);
  const button = `<button class="secondary small ${destructive ? "danger" : ""}" data-resolve="${esc(operationId)}" data-mine="yes">${localLabel}</button>`;
  const pin = includesNewPin(q, related[1]);
  const more = related.length - (pin ? 2 : 1);
  return `<article class="recovery change-card${separate ? " care-comparison" : ""}" data-choice="${esc(operationId)}" data-revision="${current?.revision || 0}">
    <h3>${esc(heading)}</h3>${separate ? "" : `<p class="fine change-summary">${subtitle}</p>`}
    ${photo ? `<div class="change-photo"><img data-photo="${esc(payload.photoId)}" alt="Photo to review"><button class="text-button" data-download-photo="${esc(payload.photoId)}">Save a copy</button></div>` : ""}
    <div class="change-pair">${version(q, current, false)}${version(q, current, true)}</div>
    <p class="fine">${esc(why)}</p>
    ${pin ? '<p class="fine">Your location pin stays with your entry only.</p>' : ""}
    ${more ? `<p class="fine">${more === 1 ? "One more change is" : more + " more changes are"} waiting. Review each one separately.</p>` : ""}
    <div class="button-row"><button class="primary small" data-resolve="${esc(operationId)}">${separate && current.deletedAt ? "Skip my entry" : "Keep shared version"}</button>
    ${canApply ? (destructive ? `<details><summary>Review removal</summary><p class="fine">${kind === "delete" ? "Remove this entry for both of you?" : "Remove this photo for both of you?"}</p>${button}</details>` : button) : ""}</div>
  </article>`;
}
export function changeReview(conflicts) {
  if (!conflicts.length) return "";
  return `<div id="change-review">${conflicts.map(changeCard).join("")}</div>`;
}

// Avoid moving an action under a fingertip when the shared version changes.
export function watchReview(reopen) {
  const root = $("change-review");
  if (!root) return;
  hydratePhotos();
  const refresh = () => {
    if (!root.isConnected) return;
    if (root.querySelector("[data-waiting-choice]")) {
      const stillWaiting = sync.data.queue.some(
        (q) =>
          q.error &&
          sync.data.queue.find(
            (x) => x.command.eventId === q.command.eventId,
          ) !== q,
      );
      if (!stillWaiting) {
        reopen();
        return;
      }
    }
    for (const card of root.querySelectorAll("[data-choice]")) {
      const item = sync.data.queue.find(
        (q) => q.command.operationId === card.dataset.choice,
      );
      if (
        item?.error &&
        Number(card.dataset.revision) ===
          (reviewEntry(sync.data, item)?.revision || 0)
      )
        continue;
      if (card.querySelector("[data-latest-choice]")) continue;
      card
        .querySelectorAll("[data-resolve]")
        .forEach((button) => (button.disabled = true));
      const warning = document.createElement("div");
      warning.setAttribute("role", "alert");
      warning.innerHTML =
        '<p>The shared log changed again.</p><button class="secondary" data-latest-choice>Review latest</button>';
      warning.querySelector("button").onclick = () => reopen();
      card.append(warning);
    }
  };
  sync.addEventListener("change", refresh);
  document.addEventListener(
    "winnie:surface-change",
    () => sync.removeEventListener("change", refresh),
    { once: true },
  );
}
