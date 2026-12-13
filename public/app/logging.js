// Logging: one-tap logs, sleep and walks, grooming, Earlier, meals, More, press-and-hold.
import { track } from "./activity.js?v=4.34";
import { careStates, completionId } from "../care-plans.js?v=4.34";
import { elapsed, openTimer, overdue } from "../care-state.js?v=4.34";
import { icon, GROOMING, typeIcon, typeColor } from "../icons.js?v=4.34";
import { durationLabel } from "../insights.js?v=4.34";
import {
  sleepContext,
  foodChoices,
  normalizeFood,
} from "../everyday.js?v=4.34";
import {
  autoPlace,
  autoPlaceEnabled,
  facts,
  room,
  sync,
} from "./services.js?v=4.34";
import {
  $,
  TYPES,
  clock,
  dateLabel,
  dayKey,
  dateTime,
  esc,
  uid,
} from "./format.js?v=4.34";
import {
  closeDialog,
  retainDialogDraft,
  resumeDialogDraft,
  markDialogDirty,
  draftFields,
  applyDraftFields,
  openDialog,
  safe,
  toast,
} from "./ui.js?v=4.34";
import { detail } from "./entries.js?v=4.34";
import { editForm } from "./forms.js?v=4.34";
import { render } from "./today.js?v=4.34";
import { state } from "./state.js?v=4.34";
import { rotation, lastEaten, QUALITY } from "../pantry.js?v=4.34";
import { pantryNow, savePantry } from "./pantry-view.js?v=4.34";

let mealSubmitting = false;
let pressTimer = 0;
document.addEventListener("pointerdown", (ev) => {
  const b = ev.target.closest("#care-actions [data-log], #log-row [data-log]");
  if (!b) return;
  state.longPressed = false;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    state.longPressed = true;
    earlierSheet({ type: b.dataset.log });
  }, 480);
});
for (const name of ["pointerup", "pointercancel", "pointerleave"])
  document.addEventListener(name, () => clearTimeout(pressTimer));
document.addEventListener("contextmenu", (ev) => {
  if (ev.target.closest("[data-log]")) ev.preventDefault();
});
export async function log(type, extra = {}) {
  if (type === "meal" && !extra.foods) return mealPicker();
  if (type === state.lastLogType && Date.now() - state.actionLock < 600) return;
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
    time = Date.now();
  state.freshEntry = eventId;
  await sync.enqueue("create", eventId, {
    type,
    time,
    end_time: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    who: "us",
    tags: [],
    note: "",
    time_precision: "exact",
    ...extra,
  });
  const timer = ["nap", "slumber", "walk"].includes(type);
  if (!timer)
    room.react(["pee", "poop", "meal"].includes(type) ? type : "heart");
  if (["pee", "poop"].includes(type)) {
    state.flashEntry = eventId;
    render();
    setTimeout(() => {
      if (state.flashEntry !== eventId) return;
      state.flashEntry = null;
      render();
    }, 1100);
  }
  const label = TYPES[type][1];
  toast(
    `${timer ? label + " started" : label + " logged"} · ${clock(time)}`,
    async () => {
      autoPlace.cancel(eventId);
      await sync.enqueue("delete", eventId);
      if (!timer) room.react("undo");
    },
    timer
      ? []
      : [
          ["Add photo", () => pottyPhoto(eventId, type), "photo"],
          ...(type === "poop"
            ? []
            : [["Add note", () => editForm(null, eventId), "note"]]),
        ],
  );
  if (type === "poop" && !$("dialog").open) pottyPhoto(eventId, type);
  void autoPlace.attach(eventId);
  return eventId;
}
export function correctTimer(id) {
  const entry = facts().find((e) => e.id === id);
  if (!entry || entry.end_time != null) return detail(id);
  const label = TYPES[entry.type][1];
  openDialog(`<h2 id="dialog-title">Correct ${label.toLowerCase()} time</h2>
    <p>Started ${dateLabel(entry.time)} at ${clock(entry.time)}</p>
    <form id="timer-form">
      <label>Ended<input type="datetime-local" name="end_time" min="${dateTime(entry.time)}" max="${dateTime(Date.now())}" required></label>
      <p class="error" id="form-error" role="alert"></p>
      <div class="button-row"><button class="primary" type="submit">Save end time</button>
        <button type="button" class="text-button" data-open="${esc(id)}">Review entry</button></div>
    </form>`);
  const form = $("timer-form");
  form.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const end = Date.parse(form.elements.end_time.value);
    if (!Number.isFinite(end) || end < entry.time || end > Date.now())
      throw Error("Choose an end time between the start and now.");
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try {
      await sync.enqueue("edit", id, { end_time: end }, entry.revision);
      closeDialog();
      toast(`${label} corrected · ${clock(end)}`);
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
    `${label} · ${durationLabel(Math.max(1, Math.round((now - e.time) / 60000)))}`,
    () => sync.enqueue("edit", e.id, { end_time: null }, e.revision + 1),
  );
}
export async function logCare(type, title, approx = false) {
  const eventId = uid();
  await sync.enqueue("create", eventId, {
    type,
    time: Date.now(),
    end_time: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
    `${type === "grooming" ? title : TYPES[type][1]} logged${approx ? " for today" : " · " + clock(Date.now())}`,
    () => sync.enqueue("delete", eventId),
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
  let timing = restored?.timing || (initialTime ? "date" : "now");
  if (initialTime) form.elements.time.value = dateTime(initialTime);
  applyDraftFields(form, restored?.fields);
  $("routine-date").hidden = timing !== "date";
  for (const b of form.querySelectorAll("[data-routine-time]"))
    b.setAttribute("aria-pressed", String(b.dataset.routineTime === timing));
  retainDialogDraft(draftKey, undefined, undefined, () => ({
    kind: "routine",
    title,
    planId,
    timing,
    candidates,
    fields: draftFields(form),
  }));
  for (const button of form.querySelectorAll("[data-routine-time]"))
    button.onclick = () => {
      timing = button.dataset.routineTime;
      const time = new Date();
      if (timing === "yesterday") time.setDate(time.getDate() - 1);
      if (timing !== "date") form.elements.time.value = dateTime(+time);
      $("routine-date").hidden = timing !== "date";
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
          : new Date(form.elements.time.value).getTime();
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
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
      toast(title + " saved", () => sync.enqueue("delete", id));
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
  const types = ["pee", "poop", "meal", "walk", "sleep", "grooming"],
    name = (t) =>
      t === "sleep" ? "Sleep" : t === "grooming" ? "Bath" : TYPES[t][1];
  openDialog(
    `<h2 id="dialog-title">Log earlier</h2><section class="sheet-section"><h3>What</h3><div class="offsets">${types.map((t) => `<button class="px" style="--c:${t === "sleep" ? "var(--sleep)" : typeColor(t)}" aria-pressed="${t === state.early.type}" data-early-type="${t}">${name(t)}</button>`).join("")}</div></section><section class="sheet-section"><h3>When</h3><div class="offsets">${[5, 15, 30, 60, 120, 180].map((m) => `<button class="px" aria-pressed="${m === state.early.ago}" data-early-ago="${m}">${m < 60 ? m + " min" : m / 60 + (m === 60 ? " hour" : " hours")} ago</button>`).join("")}</div></section><div class="button-row"><button class="px btn ink" data-early-save>Log ${name(state.early.type).toLowerCase()}${day} at ${clock(time)}</button><button class="text-button" data-early-form>Pick an exact time</button></div><p id="form-error" class="error" role="alert"></p>`,
  );
}
export async function saveEarlier() {
  const time = state.early.time,
    eventId = uid(),
    type =
      state.early.type === "sleep" ? sleepContext(time).type : state.early.type;
  if (type === "grooming") return routineSheet("Bath", null, time);
  if (["walk", "nap", "slumber"].includes(type) && openTimer(facts(), type))
    throw Error(
      "A timer is already open. Pick an exact time to record a completed entry.",
    );
  await sync.enqueue("create", eventId, {
    type,
    time,
    end_time: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    who: "us",
    tags: [],
    note: "",
    time_precision: "approx",
    retroactive: true,
    ...(type === "grooming" ? { careTitle: "Bath" } : {}),
    ...(type === "meal" ? { foods: [] } : {}),
  });
  track("early_saved");
  closeDialog();
  room.react("heart");
  toast(
    `${type === "grooming" ? "Bath" : TYPES[type][1]} logged for ${clock(time)}`,
    () => sync.enqueue("delete", eventId),
  );
}
function pottyPhoto(id, type) {
  state.quickPhotoId = id;
  const quick = type === "poop" && facts().find((e) => e.id === id);
  openDialog(
    `<h2 id="dialog-title">${type === "grooming" ? "Photo" : TYPES[type][1] + " photo"}</h2>${quick ? `<p class="quick-saved">${icon("check", "ic sm")}Poop logged at ${clock(quick.time)}<button id="undo-quick" class="text-button">Undo log</button></p>` : ""}<div class="photo-choice"><button class="px" data-photo-camera="${id}">${icon("photo", "ic lg")}Take photo</button><button class="px" data-photo-library="${id}">${icon("photos", "ic lg")}Choose photo</button></div>${
      type === "poop"
        ? `<section class="detail-section"><h3>Consistency</h3><div class="signal-buttons">${QUALITY.map(
            (quality) =>
              `<button data-quality="${quality}" data-id="${esc(id)}" aria-pressed="${
                facts()
                  .find((event) => event.id === id)
                  ?.tags?.includes(quality) || false
              }">${quality[0].toUpperCase() + quality.slice(1)}</button>`,
          ).join("")}</div></section>`
        : ""
    }<p class="fine" id="auto-place-status" data-event="${esc(id)}" role="status">${autoPlaceEnabled() ? "Location is added when this phone allows it." : "Automatic location is off on this phone."}</p><button class="text-button" data-act="close">Not now</button><p id="form-error" class="error" role="alert"></p>`,
  );
  // The modal makes the toast inaccessible, and a photo decision can take
  // longer than the toast lasts. Bind this Undo to this specific entry.
  if (quick) {
    const undo = $("undo-quick");
    undo.onclick = safe(async () => {
      undo.disabled = true;
      autoPlace.cancel(id);
      try {
        const current = facts().find((e) => e.id === id);
        if (!current || current.photos?.length) return detail(id);
        await sync.enqueue("delete", id, {}, current.revision);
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
// In-stock foods first, preserving rotation order (eaten longest ago first) within each group.
function mealOptions() {
  const events = facts(),
    pantry = pantryNow(),
    names = foodChoices(events, sync.view().profile.pantry || {});
  const used = names.filter(
    (n) =>
      pantry.foods.some((f) => f.name.toLowerCase() === n.toLowerCase()) ||
      lastEaten(n, events),
  );
  const rest = names.filter((n) => !used.includes(n));
  const inStock = new Set(
    pantry.foods.filter((f) => f.left > 0).map((f) => f.name.toLowerCase()),
  );
  const ordered = [...rotation(used, events), ...rest].sort(
    (a, b) =>
      Number(inStock.has(b.toLowerCase())) -
      Number(inStock.has(a.toLowerCase())),
  );
  return ordered.map((food) => {
    const t = lastEaten(food, events),
      stock = pantry.foods.find(
        (f) => f.name.toLowerCase() === food.toLowerCase(),
      ),
      d = t ? Math.floor((Date.now() - t) / 86400000) : null;
    const parts = [
      d === null ? "" : d === 0 ? "today" : `${d}d ago`,
      stock ? `${Math.round(stock.left)} left` : "",
    ].filter(Boolean);
    return { food, notes: parts };
  });
}
function mealPicker() {
  track("meal_picker");
  const options = mealOptions();
  openDialog(
    `<div class="card-head"><h2 id="dialog-title">Meal</h2><button class="text-button" id="manage-foods">Manage foods</button></div>${
      options.length
        ? `<div class="food-grid">${options
            .map(
              ({ food, notes }) =>
                `<button class="px" style="--c:var(--meal)" data-food="${esc(food)}">${esc(food)}${notes.map((note) => `<small>${esc(note)}</small>`).join("")}</button>`,
            )
            .join("")}</div>`
        : '<p class="fine">Foods you log will appear here for next time.</p>'
    }<form id="custom-food"><label>${options.length ? "Other food" : "Food"}<input name="food" maxlength="40" required placeholder="Food name" autocomplete="off"></label><div class="button-row"><button class="px btn ink" type="submit">Log meal</button><button class="text-button" type="button" data-food-unknown>Log without a food</button></div></form><p id="form-error" class="error" role="alert"></p>`,
  );
  $("manage-foods").onclick = foodOptionsSheet;
  $("custom-food").onsubmit = safe(async (ev) => {
    ev.preventDefault();
    const food = normalizeFood(new FormData(ev.target).get("food"));
    if (!food) throw Error("Enter a food name.");
    const button = ev.target.querySelector("button");
    button.disabled = true;
    try {
      await saveMeal(food);
    } finally {
      button.disabled = false;
    }
  });
}
function foodOptionsSheet() {
  const pantry = sync.view().profile.pantry || {},
    hidden = new Set((pantry.hiddenFoods || []).map(normalizeFood)),
    names = [
      ...new Set([
        ...foodChoices(facts(), { ...pantry, hiddenFoods: [] }),
        ...hidden,
      ]),
    ].sort(
      (a, b) =>
        Number(hidden.has(a)) - Number(hidden.has(b)) || a.localeCompare(b),
    );
  openDialog(
    `<h2 id="dialog-title">Manage foods</h2><p class="fine">Remove foods from the meal picker. Past meals and food stock stay saved.</p><div id="food-options-list">${names.map((name) => `<div class="food-row"><div class="food-main"><b>${esc(name)}</b>${hidden.has(name) ? "<small>Removed from picker</small>" : ""}</div><button class="text-button" data-food-option="${esc(name)}" aria-label="${hidden.has(name) ? "Restore" : "Remove"} ${esc(name)}">${hidden.has(name) ? "Restore" : "Remove"}</button></div>`).join("") || "<p>No saved food options yet.</p>"}</div><div class="button-row"><button class="secondary" id="food-options-done">Back to meal</button></div><p id="form-error" class="error" role="alert"></p>`,
  );
  $("food-options-done").onclick = mealPicker;
  $("food-options-list").onclick = safe(async (event) => {
    const button = event.target.closest("[data-food-option]");
    if (!button) return;
    button.disabled = true;
    const name = button.dataset.foodOption,
      restoring = hidden.has(name);
    try {
      await savePantry((p) => {
        const next = new Set((p.hiddenFoods || []).map(normalizeFood));
        if (restoring) next.delete(name);
        else next.add(name);
        p.hiddenFoods = [...next];
      });
      foodOptionsSheet();
      const replacement = [
        ...$("food-options-list").querySelectorAll("[data-food-option]"),
      ].find((b) => b.dataset.foodOption === name);
      replacement?.focus();
      toast(`${name} ${restoring ? "restored" : "removed from picker"}`);
    } finally {
      button.disabled = false;
    }
  });
}
export async function saveMeal(food) {
  if (mealSubmitting) return;
  mealSubmitting = true;
  try {
    state.actionLock = 0;
    const id = await log("meal", { foods: food ? [food] : [] });
    if (id) closeDialog();
  } finally {
    mealSubmitting = false;
  }
}
const roomActionsHTML = `<details class="room-actions"><summary>Explore the room</summary><div class="button-row">${[
  ["winnie", "Pet Winnie"],
  ["toy", "Play with toy"],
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
  const start = walk
    ? "Start walk"
    : sleepContext().type === "nap"
      ? "Start nap"
      : "Start night sleep";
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
    `<h2 id="dialog-title">More</h2><section class="sheet-section"><h3>Grooming</h3><div class="type-grid">${GROOMING.map(([t, i]) => `<button class="px" style="--c:var(--groom)" data-groom="${t}">${icon(i)}${t}<small>${lastOf((x) => x.type === "grooming" && (x.careTitle || "").toLowerCase() === t.toLowerCase())}</small></button>`).join("")}</div></section><section class="sheet-section"><h3>Walks and sleep</h3><div class="type-grid">${timerButton("walk")}${timerButton("sleep")}<button class="px" style="--c:var(--walk)" data-new-type="outing">${icon("walk")}Outing</button></div></section><section class="sheet-section"><h3>Health and training</h3><div class="type-grid">${["medication", "enrichment", "appointment", "vomit", "episode", "travel", "covered_gap", "note"].map((t) => `<button class="px" style="--c:${typeColor(t)}" data-new-type="${t}">${icon(typeIcon(t))}${TYPES[t][1]}</button>`).join("")}<button class="px" style="--c:var(--care)" data-act="trainer">${icon("whistle")}Trainer visit</button></div></section>${roomActionsHTML}`,
  );
}
