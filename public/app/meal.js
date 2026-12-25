import { sharedStatus } from "../sync-status.js?v=4.40";
import {
  careStamp,
  foodAge,
  hasClock,
  mealContext,
  mealMedLogs,
} from "../care-context.js?v=4.40";
import { elapsed } from "../care-state.js?v=4.40";
import { mealHistory } from "./meal-history.js?v=4.40";
import { mealRhythm } from "../meal-rhythm.js?v=4.40";
import { normalizeFood, foodChoices } from "../everyday.js?v=4.40";
import { rotation, lastEaten } from "../pantry.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { $, esc, face, person, dateTime, careClock } from "./format.js?v=4.40";
import { closeDialog, openDialog, safe, toast } from "./ui.js?v=4.40";
import { facts, sync } from "./services.js?v=4.40";
import { pantryNow, savePantry } from "./pantry-view.js?v=4.40";
import { state } from "./state.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import { log } from "./logging.js?v=4.40";
import { detail } from "./entries.js?v=4.40";
import { review as reviewChanges } from "./settings.js?v=4.40";

import { bindTimeField } from "./time-field.js?v=4.40";
import { clocks } from "../time-zone.js?v=4.40";

function repeatKey() {
  const { home, person } = sync.session;
  return "winnie:meal-repeat:" + JSON.stringify([home, person]);
}
function repeatEnabled() {
  try {
    return localStorage.getItem(repeatKey()) !== "off";
  } catch {
    return false;
  }
}
function repeatReady() {
  return sharedStatus(sync).current;
}
function rhythm(now) {
  return mealRhythm(facts(), now, sync.view().profile.pantry?.hiddenFoods);
}
let lastProblem;
export function mealShortcut(now) {
  const problem = sync.data.queue.find(
    (q) =>
      q.error &&
      q.command.kind === "create" &&
      q.command.payload?.type === "meal" &&
      (q.command.payload.repeatOf || q.command.payload.checkedNearby),
  );
  if (problem) {
    if (
      lastProblem !== problem.command.operationId &&
      state.freshEntry === problem.command.eventId &&
      !$("dialog").open
    ) {
      lastProblem = problem.command.operationId;
      toast("Meal waiting for review", null, [["Review", reviewChanges]]);
    }
    return '<button class="meal-shortcut review-shortcut" data-act="review">Check meal</button>';
  }
  if (!repeatEnabled()) return "";
  const offer = rhythm(now).repeat;
  if (!offer) return "";
  return `<button class="meal-shortcut" id="meal-repeat" data-source="${esc(offer.id)}" data-dish="${esc(offer.food)}" aria-label="Log ${esc(offer.food)} now, same as last meal" hidden>
   ${icon("meal", "ic sm")}<span>Log ${esc(offer.food)}</span></button>`;
}
export function syncMealShortcut() {
  const button = $("meal-repeat");
  if (button) button.hidden = !repeatReady();
}
document.addEventListener(
  "click",
  safe(async (event) => {
    const button = event.target.closest("#meal-repeat");
    if (!button || button.disabled) return;
    const offered = rhythm(Date.now()).repeat;
    if (
      !repeatEnabled() ||
      !repeatReady() ||
      offered?.id !== button.dataset.source ||
      offered.food !== button.dataset.dish
    ) {
      track("meal_repeat_check");
      return mealPicker();
    }
    button.disabled = true;
    try {
      const id = await log("meal", {
        foods: [offered.food],
        repeatOf: offered.id,
        checkedNearby: [],
      });
      if (id) track("meal_repeat");
    } finally {
      button.disabled = false;
    }
  }),
);
function lastMeal(row, matching, now) {
  if (!row) return "";
  const who = person(row.loggedBy);
  const title = row.foods?.join(" + ") || "Food not recorded";
  return `<button class="meal-summary" data-last-meal="${esc(row.id)}">
    <span class="meal-face">${face(row.loggedBy, "meal-portrait") || icon("meal")}</span>
    <span><small>${matching ? "Meal near this time" : "Last meal"}</small>
      <b>${esc(title)}</b>
      ${who ? `<small>Logged by ${esc(who)}</small>` : ""}
      ${row.pending ? "<small>Not sent</small>" : ""}
    </span>
    <span class="meal-clock">${careClock(row, now, !!clocks.other)}
      ${hasClock(row) ? `<small>${esc(elapsed(row.time, now))}</small>` : ""}
    </span>
    ${icon("right", "ic sm")}
  </button>`;
}

function grid(options) {
  return options.length
    ? `<div class="food-grid">${options
        .map(
          ({ food, notes }) =>
            `<button class="px" style="--c:var(--meal)" data-food="${esc(food)}">${esc(food)}${notes.map((note) => `<small>${esc(note)}</small>`).join("")}</button>`,
        )
        .join("")}</div>`
    : "";
}

export function mealPicker({
  time = null,
  precision = "approx",
  custom = "",
  expanded = false,
  editing = false,
} = {}) {
  track("meal_picker");
  const options = mealOptions();
  openDialog(`<div id="meal-sheet">
    <div class="card-head"><h2 id="dialog-title">Meal</h2><button class="text-button" id="manage-foods">Manage foods</button></div>
    <div id="meal-context" aria-live="polite" hidden></div>
    <p id="meal-connectivity" class="fine" hidden role="status"></p>
    <section id="meal-choices">
      <details id="meal-history" hidden></details>
      <div class="meal-target"><h3 id="meal-at"></h3>
        <button id="meal-change" class="text-button" aria-controls="meal-times" aria-expanded="false">Earlier</button>
      </div>
      <div id="meal-times" hidden>
        <div class="meal-presets">${[0, 5, 15, 30, 60, 120].map((m) => `<button data-meal-ago="${m}">${!m ? "Now" : m < 60 ? m + " min ago" : m / 60 + "h ago"}</button>`).join("")}</div>
        <label>Exact time<input type="datetime-local" id="meal-exact"></label>
      </div>
      ${grid(options)}
      <form id="custom-food"><label>${options.length ? "Other food" : "Food"}<input name="food" maxlength="40" required value="${esc(custom)}" placeholder="Food name" autocomplete="off"></label>
        <div class="button-row"><button class="px btn ink" type="submit">Log meal</button><button class="text-button" type="button" data-food-unknown>Log without a food</button></div>
      </form>
    </section>
    <section id="meal-check" hidden aria-labelledby="meal-question">
      <h3 id="meal-question" tabindex="-1">Is this a second meal?</h3>
      <p id="meal-notice"></p>
      <div class="button-row"><button class="secondary" id="meal-back">Go back</button><button class="primary" id="meal-again">Log another meal</button></div>
    </section>
    <p id="form-error" class="error" role="alert"></p>
  </div>`);

  const root = $("meal-sheet"),
    form = $("custom-food"),
    exact = $("meal-exact"),
    times = $("meal-times"),
    check = $("meal-check"),
    choices = $("meal-choices"),
    context = $("meal-context"),
    history = $("meal-history"),
    change = $("meal-change"),
    manage = $("manage-foods"),
    error = $("form-error");
  let busy = false,
    review = null,
    lastHistory = null,
    lastHtml = null;
  const current = (now) =>
    mealContext(facts(), sync.session?.person, time ?? now, now);
  const key = (row) =>
    row ? JSON.stringify([row.id, row.time, row.loggedBy, row.foods]) : "";
  function reviewing(flag) {
    choices.hidden = manage.hidden = flag;
    check.hidden = !flag;
    if (!flag) review = null;
  }
  function refresh() {
    if (!root.isConnected || busy) return;
    connectivity();
    const now = Date.now(),
      { last, overlap } = current(now);
    if (review && key(overlap) !== review.key) {
      reviewing(false);
      error.textContent =
        "The shared meal changed. Check the latest entry before logging.";
    }
    const html = lastMeal(overlap || last, !!overlap && overlap !== last, now);
    if (lastHtml !== html) {
      context.innerHTML = lastHtml = html;
      context.hidden = !html;
    }
    const timeline =
      time === null && !review
        ? mealHistory(rhythm(now), now, !!clocks.other, mealMedLogs(facts(), now))
        : "";
    if (lastHistory !== timeline) {
      history.innerHTML = lastHistory = timeline;
      history.hidden = !timeline;
    }
    $("meal-at").textContent =
      time === null
        ? "Log a meal now"
        : "Log for " +
          careStamp({ time, time_precision: precision }, now, !!clocks.other);
    change.textContent = times.hidden
      ? time === null
        ? "Earlier"
        : "Change time"
      : "Done";
    change.setAttribute("aria-expanded", String(!times.hidden));
  }
  function setTime(value, accuracy) {
    time = value;
    precision = accuracy;
    error.textContent = "";
    times.hidden = true;
    refresh();
    change.focus({ preventScroll: true });
  }
  const exactClock = bindTimeField(exact, clocks.zone, { pastOnly: true });
  function validTime() {
    if (times.hidden) return true;
    const chosen = exactClock.read();
    if (
      Number.isFinite(chosen) &&
      chosen <= Date.now() &&
      dateTime(chosen) === exact.value
    )
      return true;
    error.textContent = "Choose a meal time up to now or select Now.";
    exact.focus();
    return false;
  }
  change.onclick = () => {
    if (!validTime()) return;
    times.hidden = !times.hidden;
    if (!times.hidden) {
      exact.value = dateTime(time ?? Date.now());
      exactClock.refresh(time ?? Date.now());
    }
    refresh();
  };
  times.onclick = (ev) => {
    const b = ev.target.closest("[data-meal-ago]");
    if (!b) return;
    const m = Number(b.dataset.mealAgo);
    setTime(m ? Date.now() - m * 60000 : null, "approx");
  };
  exact.oninput = exact.onchange = () => {
    const chosen = exactClock.read();
    if (
      !Number.isFinite(chosen) ||
      chosen > Date.now() ||
      dateTime(chosen) !== exact.value
    ) {
      error.textContent = "Choose a valid time up to now.";
      return;
    }
    time = chosen;
    precision = "exact";
    error.textContent = "";
    refresh();
  };
  const selection = () => ({
    time,
    precision,
    custom: form.elements.food.value,
    expanded: history.open,
    editing: !times.hidden,
  });
  history.open = expanded;
  history.ontoggle = () => {
    if (history.open && !history.hidden) track("meal_times");
  };
  context.onclick = history.onclick = (ev) => {
    const button = ev.target.closest(
      "[data-last-meal],[data-history-meal],[data-history-med]",
    );
    if (!button || busy || !validTime()) return;
    const saved = selection();
    if (!button.dataset.historyMed) track("meal_previous");
    detail(
      button.dataset.lastMeal ||
        button.dataset.historyMeal ||
        button.dataset.historyMed,
      {
        label: "Back to meal",
        open: () => mealPicker(saved),
      },
    );
  };
  manage.onclick = () => {
    if (!busy && validTime()) foodOptionsSheet(selection());
  };

  async function submit(food, confirmed = null) {
    if (busy || !root.isConnected) return;
    const now = Date.now();
    if (!validTime()) return;
    if (time !== null && (!Number.isFinite(time) || time > now))
      throw Error("Choose a meal time up to now.");
    const { overlap } = current(now);
    if (confirmed && confirmed.key !== key(overlap)) {
      reviewing(false);
      refresh();
      throw Error(
        "The shared meal changed. Check the latest entry before logging.",
      );
    }
    if (overlap && !confirmed) {
      review = { key: key(overlap), food };
      refresh();
      reviewing(true);
      const target =
        time === null
          ? "now"
          : "for " + careStamp({ time, time_precision: precision }, now, !!clocks.other);
      $("meal-notice").textContent =
        "Log " +
        (food || "a meal without food details") +
        " " +
        target +
        " and keep " +
        person(overlap.loggedBy) +
        "’s entry?";
      $("meal-question").focus();
      track("meal_check");
      return;
    }
    busy = true;
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      state.actionLock = 0;
      const id = await log("meal", {
        foods: food ? [food] : [],
        checkedNearby: overlap ? [[overlap.id, overlap.revision]] : [],
        ...(time === null
          ? {}
          : { time, time_precision: precision, retroactive: true }),
      });
      if (id) {
        if (time !== null) track("early_saved", "meal_earlier");
        if (confirmed) track("meal_another");
        if (root.isConnected) closeDialog();
      }
    } finally {
      busy = false;
      submitButton.disabled = false;
    }
  }
  $("meal-back").onclick = () => {
    if (!busy) {
      reviewing(false);
      refresh();
      change.focus();
    }
  };
  $("meal-again").onclick = safe(() => review && submit(review.food, review));
  choices.addEventListener(
    "click",
    safe((ev) => {
      const button = ev.target.closest("[data-food],[data-food-unknown]");
      if (button) return submit(button.dataset.food || "");
    }),
  );
  form.onsubmit = safe((ev) => {
    ev.preventDefault();
    const food = normalizeFood(form.elements.food.value);
    if (!food) throw Error("Enter a food name.");
    return submit(food);
  });
  const connectivity = () => {
    const line = $("meal-connectivity");
    if (!line) return;
    const stale = !sharedStatus(sync).current;
    line.hidden = !stale;
    if (stale)
      line.textContent =
        "Entries from the other phone may be missing. This phone will save your log.";
  };
  if (editing) {
    times.hidden = false;
    exact.value = dateTime(time ?? Date.now());
    exactClock.refresh(time ?? Date.now());
    exact.focus({ preventScroll: true });
  }
  sync.addEventListener("status", connectivity);
  window.addEventListener("offline", connectivity);
  refresh();
  sync.addEventListener("change", refresh);
  document.addEventListener(
    "winnie:surface-change",
    () => {
      sync.removeEventListener("change", refresh);
      sync.removeEventListener("status", connectivity);
      window.removeEventListener("offline", connectivity);
    },
    { once: true },
  );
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
      age = foodAge(t);
    const parts = [age, stock ? `${Math.round(stock.left)} left` : ""].filter(
      Boolean,
    );
    return { food, notes: parts };
  });
}
function foodOptionsSheet(selection) {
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
    `<h2 id="dialog-title">Manage foods</h2><p class="fine">Remove foods from the meal picker. Past meals and food stock stay saved.</p><button type="button" class="logging-option" id="repeat-option" role="switch" aria-checked="${repeatEnabled()}" aria-label="One-tap meals" aria-describedby="meal-shortcut-description">${icon("meal", "ic sm")}<span>One-tap meals</span><span class="choice">${repeatEnabled() ? "On" : "Off"}</span></button><p class="fine" id="meal-shortcut-description">When you often log the same food, show a shortcut on this phone around usual meal times. Tap it to log that food now.</p><div id="food-options-list">${names.map((name) => `<div class="food-row"><div class="food-main"><b>${esc(name)}</b>${hidden.has(name) ? "<small>Removed from picker</small>" : ""}</div><button class="text-button" data-food-option="${esc(name)}" aria-label="${hidden.has(name) ? "Restore" : "Remove"} ${esc(name)}">${hidden.has(name) ? "Restore" : "Remove"}</button></div>`).join("") || "<p>No saved food options yet.</p>"}</div><div class="button-row"><button class="secondary" id="food-options-done">Back to meal</button></div><p id="form-error" class="error" role="alert"></p>`,
  );
  $("repeat-option").onclick = safe((event) => {
    const on = !repeatEnabled();
    localStorage.setItem(repeatKey(), on ? "on" : "off");
    event.currentTarget.setAttribute("aria-checked", String(on));
    event.currentTarget.querySelector(".choice").textContent = on
      ? "On"
      : "Off";
    document.dispatchEvent(new Event("winnie:meal-option"));
  });
  $("food-options-done").onclick = () => mealPicker(selection);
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
      foodOptionsSheet(selection);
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
