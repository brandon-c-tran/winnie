// Change a timestamp on the original log, even before its first sync.
// Never ask for a new location, and do not overwrite the entry's other fields.
import { canAdjustTime } from "../care-context.js?v=4.40";
import { bindTimeField } from "./time-field.js?v=4.40";
import { clocks, zoneTag } from "../time-zone.js?v=4.40";
import { validPin } from "../care-state.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { track } from "./activity.js?v=4.40";
import {
  $,
  TYPES,
  clock,
  dateLabel,
  dayKey,
  dateTime,
  esc,
} from "./format.js?v=4.40";
import { autoPlace, facts, sync } from "./services.js?v=4.40";
import { closeDialog, openDialog, safe, toast } from "./ui.js?v=4.40";

const stamp = (time) =>
  (dayKey(time) === dayKey(Date.now()) ? "" : dateLabel(time) + " at ") +
  clock(time);
const current = (id) => facts().find((row) => row.id === id);

export function changeTime(id, back = null) {
  const e = current(id);
  if (!canAdjustTime(e, sync.session?.person)) {
    if ($("dialog").open) closeDialog();
    return toast("This entry has changed. Open it from the log.");
  }
  const type = TYPES[e.type][1],
    pin = validPin(e.placePin),
    awaitingPin = autoPlace.isPending(e.id);
  const zone = clocks.zone;
  const previous = `${e.time_precision === "approx" ? "About " : ""}${stamp(e.time)}`;
  const buttons = [5, 15, 30, 60]
    .map(
      (m) =>
        `<button type="button" data-shift="${m}" aria-pressed="false">${m === 60 ? "1 hr" : m + " min"}<small>${clock(e.time - m * 60000)}</small></button>`,
    )
    .join("");
  openDialog(`<h2 id="dialog-title">Change ${type.toLowerCase()} time</h2>
  <form id="time-correction">
    <p class="saved-time">${icon("earlier", "ic sm")}${esc(previous)}${clocks.other ? " " + zoneTag(zone, e.time) : ""}<span id="time-preview" role="status"></span></p>
    <fieldset><legend>How much earlier?</legend><div class="time-shifts">${buttons}</div></fieldset>
    <label id="correct-label"><span>Or choose an exact time</span><input type="datetime-local" required id="correct-at" value="${dateTime(e.time)}"></label>
    ${pin || awaitingPin ? `<label class="keep-place"><input type="checkbox" checked id="keep-place">${pin ? "Keep the saved location" : "Keep location if available"}</label>` : ""}
    <div class="button-row"><button class="px btn ink" type="submit" aria-disabled="true">Save time</button>
      <button type="button" class="text-button" id="cancel-time">Cancel</button></div>
    <p id="form-error" class="error" role="alert"></p>
  </form>`);
  const form = $("time-correction"),
    input = $("correct-at"),
    save = form.querySelector("[type=submit]"),
    cancel = $("cancel-time");
  const field = bindTimeField(input, zone, { initial: e.time, pastOnly: true });
  let selected = null;
  // Preserve the original seconds and offset for a relative correction.
  // Only parse a wall time when the caregiver entered an exact value.
  const picked = () =>
    selected !== null
      ? e.time - selected * 60000
      : field.read();
  function refresh() {
    $("form-error").textContent = "";
    const time = picked();
    const unchanged = Math.floor(time / 60000) === Math.floor(e.time / 60000);
    const valid =
      Number.isFinite(time) &&
      time <= Date.now() &&
      dateTime(time) === input.value &&
      !unchanged;
    save.setAttribute("aria-disabled", String(!valid));
    for (const b of form.querySelectorAll("[data-shift]"))
      b.setAttribute(
        "aria-pressed",
        String(Number(b.dataset.shift) === selected),
      );
    $("time-preview").textContent = valid
      ? "→ " + (selected !== null ? "About " : "") + stamp(time)
      : unchanged
        ? ""
        : "Choose a valid time up to now.";
    $("correct-label").firstElementChild.textContent =
      selected !== null
        ? "Edit the estimate to set an exact time"
        : "Or choose an exact time";
  }
  form.querySelector(".time-shifts").onclick = (ev) => {
    const b = ev.target.closest("[data-shift]");
    if (!b) return;
    selected = Number(b.dataset.shift);
    input.value = dateTime(picked());
    field.refresh(picked());
    refresh();
  };
  input.onchange = input.oninput = () => {
    selected = null;
    refresh();
  };
  cancel.onclick = () => (back ? back(e.time) : closeDialog());
  form.onsubmit = safe(async (ev) => {
    ev.preventDefault();
    refresh();
    if (save.disabled || save.getAttribute("aria-disabled") === "true") return;
    const live = current(id);
    const receivedPin =
      awaitingPin &&
      !pin &&
      validPin(live?.placePin) &&
      live.revision === e.revision + 1 &&
      (!live.editedBy || live.editedBy === e.loggedBy);
    if (
      !live ||
      (!receivedPin && live.revision !== e.revision) ||
      live.type !== e.type ||
      live.time !== e.time ||
      live.deletedAt ||
      live.loggedBy !== sync.session?.person
    )
      throw Error("This log changed. Reopen it to check the latest time.");
    const time = picked(),
      precision = selected !== null ? "approx" : "exact";
    save.disabled = cancel.disabled = true;
    autoPlace.cancel(id);
    try {
      await sync.enqueue(
        "edit",
        id,
        {
          time,
          time_precision: precision,
          retroactive: true,
          timezone: zone,
          ...((pin || receivedPin) && !$("keep-place").checked
            ? { placePin: null }
            : {}),
        },
        live.revision,
      );
      track("time_saved");
      if (back) back(time);
      else closeDialog();
      toast({
        title: type + " time updated",
        detail: (selected !== null ? "About " : "") + stamp(time),
      });
    } finally {
      save.disabled = cancel.disabled = false;
    }
  });
  track("time_open");
}
