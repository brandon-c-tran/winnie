// Logging: one-tap logs, sleep and walks, grooming, Earlier, meals, More, press-and-hold.
import { tileMark } from "./camera-option.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import { advanceDay, careStates, completionId } from "../care-plans.js?v=4.40";
import { elapsed, openTimer, overdue } from "../care-state.js?v=4.40";
import { clocks, partsAt, validZone, wallInstants, wallTime, zoneTag, convertedTime } from "../time-zone.js?v=4.40";
import { bindTimeField } from "./time-field.js?v=4.40";
import { icon, GROOMING, typeIcon, typeColor } from "../icons.js?v=4.40";
import { durationLabel } from "../insights.js?v=4.40";
import { sleepContext } from "../everyday.js?v=4.40";
import {
  autoPlace,
  autoPlaceEnabled,
  undoCreated,
  facts,
  room,
  sync,
} from "./services.js?v=4.40";
import {
  $,
  TYPES,
  clock,
  dateLabel,
  dayKey,
  dateTime,
  esc,
  uid,
} from "./format.js?v=4.40";
import {
  closeDialog,
  retainDialogDraft,
  resumeDialogDraft,
  renderedHTML,
  markDialogDirty,
  draftFields,
  applyDraftFields,
  openDialog,
  safe,
  toast,
} from "./ui.js?v=4.40";
import { detail } from "./entries.js?v=4.40";
import { editForm } from "./forms.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { QUALITY } from "../pantry.js?v=4.40";
import { mealPicker } from "./meal.js?v=4.40";
import { canUndoLog } from "../care-context.js?v=4.40";
import { changeTime } from "./correction.js?v=4.40";

function loggedAt(time, approximate) {
  const today = dayKey(time) === dayKey(Date.now());
  const prefix = today ? "" : dateLabel(time) + " at ";
  return prefix + (approximate ? (today ? "About " : "about ") : "") + clock(time);
}
function timeAction(id,type){
  return ["pee","poop","meal"].includes(type) ? {
    label:"Change "+type+" time",
    run:()=>changeTime(id),
  }:null;
}
async function undoLog(original) {
  const e=sync.view().events.find(x=>x.id===original.id);
  if(!canUndoLog(e,original,sync.session?.person)){
    $("toast").hidden=true;
    if(e){
      detail(e.id);
      const p=document.createElement("p");
      p.className="changed-log";
      p.setAttribute("role","alert");
      p.textContent="This log changed. Review it before removing it.";
      $("dialog-content").prepend(p);
    }else toast("This entry is no longer available.");
    track("undo_changed");
    return false;
  }
  autoPlace.cancel(e.id);
  await sync.enqueue("delete", e.id, {}, e.revision, { quickUndo: true });
  clearQuickLock(e.id);
  return true;
}
// A hold belongs to one gesture on one tile. A drag, cancelled touch, or
// release after opening Earlier must never consume the next tap or keypress.
let hold, suppressClick;
function cancelHold() {
  if (hold) clearTimeout(hold.timer);
  hold = null;
}
document.addEventListener("pointerdown", (ev) => {
  cancelHold();
  suppressClick = null;
  if (!ev.isPrimary || ev.button !== 0) return;
  const tile = ev.target.closest("#care-actions [data-log], #log-row [data-log]");
  if (!tile) return;
  hold = {tile, pointer: ev.pointerId, x: ev.clientX, y: ev.clientY};
  hold.timer = setTimeout(() => {
    cancelHold();
    if (!tile.isConnected || document.hidden || $("dialog").open) return;
    suppressClick = tile;
    earlierSheet({ type: tile.dataset.log });
  }, 480);
});
document.addEventListener("pointermove", (ev) => {
  if (ev.pointerId !== hold?.pointer) return;
  if (Math.hypot(ev.clientX - hold.x, ev.clientY - hold.y) > 12) {
    suppressClick = hold.tile;
    cancelHold();
  }
},{passive:true});
document.addEventListener("click", (ev) => {
  if (ev.detail && suppressClick?.contains(ev.target)) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  suppressClick = null;
}, true);
for (const name of ["pointerup", "pointercancel", "pointerleave"])
  document.addEventListener(name, cancelHold);
window.addEventListener("blur",cancelHold);
document.addEventListener("visibilitychange",cancelHold);
document.addEventListener("contextmenu", (ev) => {
  if (ev.target.closest("[data-log]")) ev.preventDefault();
});
function clearQuickLock(id) {
  if (state.freshEntry !== id) return;
  state.lastLogType = null;
  state.actionLock = 0;
  state.freshEntry = null;
  if (state.flashEntry === id) state.flashEntry = null;
}
export async function log(type, extra = {}, capture = null) {
  if (type === "meal" && !extra.foods) return mealPicker();
  const elapsed = Date.now() - state.actionLock;
  if (type === state.lastLogType && elapsed >= 0 && elapsed < 600) return;
  state.actionLock = Date.now();
  state.lastLogType = type;
  if (["walk", "sleep", "nap", "slumber"].includes(type)) {
    const current = openTimer(facts(), type);
    if (current) {
      if (overdue(current)) return correctTimer(current.id);
      // A partner may have started the timer while More was still open.
      return detail(current.id);
    }
    if (type === "sleep") type = sleepContext().type;
  }
  const eventId = uid(),
    time = extra.time ?? Date.now();
  state.freshEntry = eventId;
  const flash = type === "pee" || type === "poop";
  // The local commit already triggers a render. Include the feedback in it.
  if (flash) state.flashEntry = eventId;
  const saved = sync.enqueue("create", eventId, {
    type,
    time,
    end_time: null,
    timezone: clocks.zone,
    who: "us",
    tags: [],
    note: "",
    time_precision: "exact",
    ...extra,
  });
  // A file chooser needs the original tap. Start the local write before
  // asking for a photo and let both paths finish independently.
  if (capture && type === "poop" && !extra.retroactive) {
    try {
      capture(eventId, saved, {id:eventId, type, time, loggedBy:sync.session.person});
    }
    catch { /* The regular photo prompt below is still available. */ }
  }
  try {
    await saved;
  } catch (err) {
    clearQuickLock(eventId);
    throw err;
  }
  const timer = ["nap", "slumber", "walk"].includes(type);
  if (!timer)
    room.react(["pee", "poop", "meal"].includes(type) ? type : "heart");
  if (flash) {
    setTimeout(() => {
      if (state.flashEntry !== eventId) return;
      state.flashEntry = null;
      const tile = $("care-actions").querySelector(".tile.logged");
      if (!tile) return;
      renderedHTML.delete("care-actions");
      tile.classList.remove("logged");
      tile.querySelector(".act").innerHTML = tileMark(type);
    }, 1100);
  }
  const label = extra.repeatOf ? extra.foods[0] : TYPES[type][1];
  const original = {id:eventId,time,type,foods:extra.foods};
  toast(
    {
      title: label + (timer ? " started" : " logged"),
      detail: loggedAt(time, extra.time_precision === "approx"),
    },
    async () => {
      if(!await undoLog(original))return false;
      if (!timer) room.react("undo");
    },
    timer
      ? []
      : [
          ["Add photo", () => pottyPhoto(eventId, type, time), "photo"],
          ...(type === "poop"
            ? []
            : [["Add note", () => editForm(null, eventId), "note"]]),
        ],
    timeAction(eventId,type),
  );
  if (type === "poop" && !$("dialog").open) pottyPhoto(eventId, type,time);
  if (!extra.retroactive) void autoPlace.attach(eventId);
  return eventId;
}
export function correctTimer(id) {
  const entry = facts().find((e) => e.id === id);
  if (!entry || entry.end_time != null) return detail(id);
  const label = TYPES[entry.type][1];
  openDialog(`<h2 id="dialog-title">Correct ${label.toLowerCase()} time</h2>
    <p>Started ${dateLabel(entry.time)} at ${clock(entry.time)}</p>
    <form id="timer-form">
      <label>Ended<input type="datetime-local" name="end_time" required></label>
      <p class="error" id="form-error" role="alert"></p>
      <div class="button-row"><button class="primary" type="submit">Save end time</button>
        <button type="button" class="text-button" data-open="${esc(id)}">Review entry</button></div>
    </form>`);
  const form = $("timer-form");
  const endClock = bindTimeField(form.elements.end_time, clocks.zone, { pastOnly: true, earliest: entry.time });
  form.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const end = endClock.read();
    if (!Number.isFinite(end) || end < entry.time || end > Date.now())
      throw Error("Choose an end time between the start and now.");
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try {
      await sync.enqueue("edit", id, { end_time: end }, entry.revision);
      closeDialog();
      toast({ title: label + " corrected", detail: loggedAt(end) });
    } finally {
      button.disabled = false;
    }
  });
}

export async function finishTimer(kind, id) {
  const now = Date.now(),
    e = openTimer(facts(), kind, now);
  if (!e || (id && e.id !== id))
    return toast("This timer has changed. Check Today.");
  if (overdue(e, now)) return correctTimer(e.id);
  await sync.enqueue("edit", e.id, { end_time: now }, e.revision);
  track("timer_end");
  const label = kind === "walk" ? "Walk finished" : TYPES[e.type][1] + " ended";
  toast(
    { title: label, detail: durationLabel(Math.max(1, Math.round((now - e.time) / 60000))) },
    () => sync.enqueue("edit", e.id, { end_time: null }, e.revision + 1),
  );
}
export async function logCare(type, title, approx = false) {
  const eventId = uid();
  await sync.enqueue("create", eventId, {
    type,
    time: Date.now(),
    end_time: null,
    timezone: clocks.zone,
    who: "us",
    tags: [],
    note: "",
    time_precision: approx ? "approx" : "exact",
    ...(type === "grooming" ? { careTitle: title } : {}),
  });
  room.react(
    type !== "grooming" ? "heart" : /^bath$/i.test(title) ? "bath" : "groom",
  );
  toast(
    {
      title: (type === "grooming" ? title : TYPES[type][1]) + (approx ? " logged for today" : " logged"),
      detail: approx ? "" : clock(Date.now()),
    },
    undoCreated(eventId),
    [["Add photo", () => pottyPhoto(eventId, type), "photo"]],
  );
  if (!approx) void autoPlace.attach(eventId);
}
export function routineSheet(
  title,
  planId = null,
  initialTime = null,
  restored = null,
) {
  const draftKey = `routine:${sync.session?.home}:${title}:${planId || ""}`;
  if (!restored && resumeDialogDraft(draftKey)) return;
  const candidates =
    restored?.candidates ||
    careStates(sync.view().profile, sync.view().events).filter(
      (s) =>
        !s.paused &&
        s.due &&
        s.plan.type === "grooming" &&
        s.plan.title.trim().toLowerCase() === title.toLowerCase(),
    );
  const selected =
    planId || (candidates.length === 1 ? candidates[0].plan.id : "");
  openDialog(
    `<h2 id="dialog-title">${esc(title)}</h2><form id="routine-form"><fieldset class="routine-when"><legend>When was it done?</legend><div class="button-row"><button type="button" class="px btn" data-routine-time="now" aria-pressed="true">Now</button><button type="button" class="px btn" data-routine-time="yesterday" aria-pressed="false">Yesterday</button><button type="button" class="px btn" data-routine-time="date" aria-pressed="false">Pick date</button></div><label id="routine-date" hidden>Done at<input type="datetime-local" name="time" value="${dateTime(Date.now())}" required></label></fieldset>${candidates.length ? `<label>Reminder to complete<select name="plan"><option value="">Just record care</option>${candidates.map((s) => `<option value="${esc(s.plan.id)}" ${s.plan.id === selected ? "selected" : ""}>${esc(s.plan.title)} — due ${s.due}</option>`).join("")}</select></label>` : ""}<label>Note <span class="fine">(optional)</span><textarea name="note" maxlength="2000"></textarea></label><p id="form-error" class="error" role="alert"></p><div class="button-row"><button class="primary" type="submit">Save ${title.toLowerCase()}</button><button type="button" class="secondary" data-act="close">Cancel</button></div></form>`,
  );
  const form = $("routine-form");
  const zone = validZone(restored?.zone) ? restored.zone : clocks.zone;
  let timing = restored?.timing || (initialTime ? "date" : "now");
  if (initialTime) form.elements.time.value = dateTime(initialTime);
  applyDraftFields(form, restored?.fields);
  $("routine-date").hidden = timing !== "date";
  const field = bindTimeField(form.elements.time, zone, { initial: initialTime });
  for (const b of form.querySelectorAll("[data-routine-time]"))
    b.setAttribute("aria-pressed", String(b.dataset.routineTime === timing));
  retainDialogDraft(draftKey, undefined, undefined, () => ({
    kind: "routine",
    zone,
    title,
    planId,
    timing,
    candidates,
    fields: draftFields(form),
  }));
  for (const button of form.querySelectorAll("[data-routine-time]"))
    button.onclick = () => {
      timing = button.dataset.routineTime;
      const now = Date.now();
      if (timing === "now") form.elements.time.value = wallTime(now, zone);
      if (timing === "yesterday") {
        const day = advanceDay(partsAt(now, zone).day, -1, "day");
        const wall = day + wallTime(now, zone).slice(10);
        form.elements.time.value = wallInstants(wall, zone).length ? wall : day + "T12:00";
      }
      $("routine-date").hidden = timing !== "date";
      field.refresh(now);
      for (const b of form.querySelectorAll("[data-routine-time]"))
        b.setAttribute("aria-pressed", String(b === button));
      if (timing === "date") form.elements.time.focus();
      markDialogDirty();
    };
  form.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const time =
        timing === "now"
          ? Date.now()
          : timing === "yesterday"
            ? wallInstants(form.elements.time.value, zone)[0]
            : field.read();
      if (!Number.isFinite(time) || time > Date.now() || time <= 0)
        throw Error("Choose when this actually happened.");
      const linked = candidates.find(
        (s) => s.plan.id === form.elements.plan?.value,
      );
      if (linked?.done && time <= linked.done.time)
        throw Error(
          "This is before the last reminder completion. Choose Just record care to save older care.",
        );
      const id = linked ? completionId(linked.plan, linked.due) : uid();
      const payload = {
        type: "grooming",
        careTitle: title,
        time,
        end_time: null,
        note: form.elements.note.value.trim(),
        who: "us",
        tags: [],
        time_precision: timing === "yesterday" ? "approx" : "exact",
        retroactive: timing !== "now",
        timezone: timing === "now" ? clocks.zone : zone,
        ...(linked ? { carePlanId: linked.plan.id, careDue: linked.due } : {}),
      };
      const previous = sync.view().events.find((e) => e.id === id);
      if (previous?.deletedAt) {
        const current = careStates(
          sync.view().profile,
          sync.view().events,
        ).find((s) => s.plan.id === linked.plan.id);
        if (!current || current.paused || current.due !== linked.due)
          throw Error("This reminder changed. Reopen Care to review it.");
        await sync.enqueue("restore", id, {}, previous.revision);
        await sync.enqueue(
          "edit",
          id,
          payload,
          sync.view().events.find((e) => e.id === id).revision,
        );
      } else await sync.enqueue("create", id, payload);
      closeDialog();
      room.react(/^bath$/i.test(title) ? "bath" : "groom");
      toast(title + " saved", undoCreated(id));
      if (timing === "now") void autoPlace.attach(id);
    } finally {
      button.disabled = false;
    }
  });
}
document.addEventListener("winnie:resume-draft", ({ detail: data }) => {
  if (data?.kind === "routine")
    routineSheet(data.title, data.planId, null, data);
});
export function earlierSheet(next = {}) {
  const reset =
    !$("dialog").open || !$("dialog").querySelector("[data-early-save]");
  if (reset) track("early");
  state.early = { ...state.early, ...next };
  if (reset || next.ago || !state.early.time)
    state.early.time = Date.now() - state.early.ago * 60000;
  const time = state.early.time;
  const day = dayKey(time) === dayKey(Date.now()) ? "" : " yesterday";
  const zone = clocks.other ? " " + zoneTag(clocks.zone,time) : "";
  const types = ["pee", "poop", "meal", "walk", "nap", "slumber", "grooming"],
    name = (t) =>
      t === "grooming" ? "Bath" : TYPES[t][1];
  openDialog(
    `<h2 id="dialog-title">Log earlier</h2><section class="sheet-section"><h3>What</h3><div class="offsets">${types.map((t) => `<button class="px" style="--c:${typeColor(t)}" aria-pressed="${t === state.early.type}" data-early-type="${t}">${name(t)}</button>`).join("")}</div></section><section class="sheet-section"><h3>When</h3><div class="offsets">${[5, 15, 30, 60, 120, 180].map((m) => `<button class="px" aria-pressed="${m === state.early.ago}" data-early-ago="${m}">${m < 60 ? m + " min" : m / 60 + (m === 60 ? " hour" : " hours")} ago</button>`).join("")}</div></section><div class="button-row"><button class="px btn ink" data-early-save>${state.early.type === "meal" ? "Choose food for meal" : "Log " + name(state.early.type).toLowerCase()}${day} at ${clock(time)}${zone}</button><button class="text-button" data-early-form>Pick an exact time</button></div>${clocks.other?`<p class="fine earlier-clock">${esc(convertedTime(time,clocks.other))}</p>`:""}<p id="form-error" class="error" role="alert"></p>`,
  );
}
export async function saveEarlier() {
  const time = state.early.time,
    eventId = uid(),
    type = state.early.type;
  if (type === "meal") return mealPicker({ time, precision: "approx" });
  if (type === "grooming") return routineSheet("Bath", null, time);
  if (["walk", "nap", "slumber"].includes(type) && openTimer(facts(), type))
    throw Error(
      "A timer is already open. Pick an exact time to record a completed entry.",
    );
  await sync.enqueue("create", eventId, {
    type,
    time,
    end_time: null,
    timezone: clocks.zone,
    who: "us",
    tags: [],
    note: "",
    time_precision: "approx",
    retroactive: true,
  });
  track("early_saved");
  closeDialog();
  room.react("heart");
  toast(
    { title: TYPES[type][1] + " logged for", detail: loggedAt(time, true) },
    () => undoLog({id:eventId,type,time}),
    ["pee","poop"].includes(type) ? [["Add photo", () => pottyPhoto(eventId,type,time), "photo"]] : [],
    timeAction(eventId,type),
  );
}
function pottyPhoto(id, type, originalTime) {
  const row = facts().find((e) => e.id === id);
  if (!row || row.type !== type)
    return toast("This log changed. Check the shared entry.");
  const quick = type === "poop" && row;
  openDialog(
    `<h2 id="dialog-title">${type === "grooming" ? "Photo" : TYPES[type][1] + " photo"}</h2>${quick ? `<p class="quick-saved">${icon("check", "ic sm")}<button id="quick-time" class="time-link" aria-label="Change poop time, ${clock(quick.time)}">Poop logged at <span>${quick.time_precision === "approx" ? "about " : ""}${clock(quick.time)}</span></button><button id="undo-quick" class="text-button">Undo log</button></p>` : ""}<p id="photo-progress" role="status" class="fine" hidden></p><div class="photo-choice"><button class="px" data-photo-camera="${id}">${icon("photo", "ic lg")}Take photo</button><button class="px" data-photo-library="${id}">${icon("photos", "ic lg")}Choose photo</button></div>${
      type === "poop"
        ? `<section class="detail-section"><h3>Consistency</h3><div class="signal-buttons">${QUALITY.map(
            (quality) =>
              `<button data-quality="${quality}" data-id="${esc(id)}" aria-pressed="${row.tags?.includes(quality) || false}" class="${row.tags?.includes(quality) ? "selected" : ""}">${quality[0].toUpperCase() + quality.slice(1)}</button>`,
          ).join("")}</div></section>`
        : ""
    }<p class="fine" id="auto-place-status" data-event="${esc(id)}" role="status">${row.placePin ? "Location saved with this entry." : row.retroactive ? "No new location added for an earlier log." : autoPlaceEnabled() ? "Location is added when this phone allows it." : "Automatic location is off on this phone."}</p><button class="text-button" data-act="close">Not now</button><p id="form-error" class="error" role="alert"></p>`,
  );
  state.quickPhoto = row;
  // The modal makes the toast inaccessible, and a photo decision can take
  // longer than the toast lasts. Bind this Undo to this specific entry.
  if (quick) {
    $("quick-time").onclick = () => {
      $("toast").hidden = true;
      state.lastUndo = null;
      changeTime(id, (time) => pottyPhoto(id, type, time));
    };
    const undo = $("undo-quick");
    undo.onclick = safe(async () => {
      undo.disabled = true;
      try {
        if (!(await undoLog({ id, type, time: originalTime }))) return;
        closeDialog();
        room.react("undo");
        track("undo");
        toast("Undone");
      } finally {
        undo.disabled = false;
      }
    });
  }
}
const roomActionsHTML = `<details class="room-actions"><summary>Explore the room</summary><div class="button-row">${[
  ["winnie", "Pet Winnie"],
  ["toy", "Play with toy"],
  ["fetch", "Play fetch"],
  ["design", "Change room"],
  ["photo", "Change wall photo"],
  ["fridge", "Leave a note"],
  ["calendar", "Open plans"],
  ["bowl", "Log meal"],
  ["bed", "Sleep timer"],
  ["door", "Walk timer"],
  ["window", "Weather and daylight"],
  ["shelf", "Open memories"],
  ["ribbon", "Training ribbon"],
  ["closet", "Winnie's closet"],
]
  .map(
    ([action, label]) =>
      `<button class="text-button" data-room-action="${action}">${label}</button>`,
  )
  .join("")}</div></details>`;
export function exploreRoom() {
  const actions = [
    ["winnie", "Pet Winnie", "happy"],
    ["toy", "Snuggle Puppy", "carry"],
    ["closet", "Change outfit", "sit"],
  ];
  openDialog(`<h2 id="dialog-title">Winnie’s room</h2>
    <div class="room-play">${actions
      .map(
        ([action, label, pose]) =>
          `<button class="px" data-room-action="${action}"><span class="outfit-preview ${pose}" aria-hidden="true"></span>${label}</button>`,
      )
      .join("")}</div>
    <div class="room-links">${[
      ["design", "Change room", "home"],
      ["fetch", "Play fetch", "star"],
      ["photo", "Wall photo", "photos"],
      ["ribbon", "Training ribbon", "star"],
      ["fridge", "Fridge notes", "note"],
      ["shelf", "Timeline", "heart"],
      ["calendar", "Plans", "calendar"],
      ["window", "Weather and daylight", "sun"],
    ]
      .map(
        ([action, label, glyph]) =>
          `<button data-room-action="${action}">${icon(glyph)}${label}${icon("right", "ic sm")}</button>`,
      )
      .join("")}</div>`);
}
function timerButton(kind) {
  const entry = openTimer(facts(), kind);
  const walk = kind === "walk";
  if (!walk && !entry) return `<button class="px" style="--c:var(--sleep)" data-act="start-nap">${icon("sleep")}Start nap</button>
    <button class="px" style="--c:var(--sleep)" data-act="start-sleep">${icon("moon")}Start night sleep</button>`;
  const start = "Start walk";
  const finish = walk
    ? "Finish walk"
    : entry?.type === "nap"
      ? "End nap"
      : "End sleep";
  const action = entry ? (walk ? "finish-walk" : "end-sleep") : `start-${kind}`;
  const label = overdue(entry)
    ? `Correct ${kind} time`
    : entry
      ? finish
      : start;
  return `<button class="px" style="--c:var(--${kind})" data-act="${action}" data-timer="${esc(entry?.id)}">${icon(kind)}${label}</button>`;
}

export function moreCare() {
  const events = facts(),
    lastOf = (pred) => {
      const e = events.find((x) => x.time <= Date.now() && pred(x));
      return e ? elapsed(e.time) : "Not yet";
    };
  openDialog(
    `<h2 id="dialog-title">More</h2><section class="sheet-section"><h3>Grooming</h3><div class="type-grid">${GROOMING.map(([t, i]) => `<button class="px" style="--c:var(--groom)" data-groom="${t}">${icon(i)}${t}<small>${lastOf((x) => x.type === "grooming" && (x.careTitle || "").toLowerCase() === t.toLowerCase())}</small></button>`).join("")}</div></section><section class="sheet-section"><h3>Walks and sleep</h3><div class="type-grid${openTimer(events,"sleep") ? "" : " sleep-options"}">${timerButton("walk")}${timerButton("sleep")}<button class="px" style="--c:var(--walk)" data-new-type="outing">${icon("walk")}Outing</button></div></section><section class="sheet-section"><h3>Health and training</h3><div class="type-grid">${["medication", "enrichment", "appointment", "vomit", "episode", "travel", "covered_gap", "note"].map((t) => `<button class="px" style="--c:${typeColor(t)}" data-new-type="${t}">${icon(typeIcon(t))}${TYPES[t][1]}</button>`).join("")}<button class="px" style="--c:var(--care)" data-act="trainer">${icon("whistle")}Trainer visit</button></div></section>${roomActionsHTML}`,
  );
}
