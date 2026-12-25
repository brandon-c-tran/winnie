// Native datetime-local fields have no offset. Resolve the wall time in
// the clock shown above the field, including both occurrences of 1:30 AM.
import {
  CENTRAL,
  MOUNTAIN,
  clocks,
  convertedTime,
  offsetMinutes,
  PACIFIC,
  wallInstants,
  zoneName,
  wallTime,
  fixedOffsetInstant,
  validZone,
} from "../time-zone.js?v=4.40";

import { esc } from "./format.js?v=4.40";

const zones = [
  [PACIFIC, "Pacific (San Francisco)"],
  [MOUNTAIN, "Mountain (El Paso)"],
  [CENTRAL, "Central (Dallas, Austin)"],
  ["America/New_York", "Eastern (New York)"],
  ["America/Phoenix", "Arizona (Phoenix)"],
  ["America/Anchorage", "Alaska (Anchorage)"],
  ["Pacific/Honolulu", "Hawaii (Honolulu)"],
  ["UTC", "UTC"],
];
export function zoneOptions(selected, list = []) {
  const custom = Intl.supportedValuesOf?.("timeZone") || [];
  const choices = new Map(zones);
  for (const zone of [selected, clocks.zone, clocks.device, clocks.other]) {
    if (validZone(zone) && !choices.has(zone))
      choices.set(zone, zone.replaceAll("_", " "));
  }
  const option = ([id, label]) =>
    `<option value="${esc(id)}">${esc(label)}</option>`;
  const more = custom
    .filter((key) => !choices.has(key))
    .map((key) => option([key, key.replaceAll("_", " ")]))
    .join("");
  return (
    [...list, ...choices].map(option).join("") +
    (more ? `<optgroup label="All regions">${more}</optgroup>` : "")
  );
}
function utcOffset(time, zone) {
  const diff = offsetMinutes(time, zone);
  return (
    "UTC" +
    (diff < 0 ? "−" : "+") +
    Math.floor(Math.abs(diff) / 60) +
    ":" +
    String(Math.abs(diff) % 60).padStart(2, "0")
  );
}
export function bindTimeField(
  input,
  zone = clocks.zone,
  { hint = true, initial, pastOnly = false, earliest, cameraOffset } = {},
) {
  const current = typeof zone === "function" ? zone : () => zone;
  // Limit native pickers to calendar days. On a repeated hour, 1:45
  // can precede 1:05. Each save validates the actual instants.
  const limitDates = () => {
    if (!validZone(current())) return;
    if (pastOnly)
      input.max = wallTime(Date.now(), current()).slice(0, 10) + "T23:59";
    if (Number.isFinite(earliest))
      input.min = wallTime(earliest, current()).slice(0, 10) + "T00:00";
  };
  limitDates();
  input.addEventListener("focus", limitDates);
  const help = document.createElement("span");
  help.className = "field-clock fine";
  help.setAttribute("aria-live", "polite");
  const label = input.closest("label");
  label.append(help);
  const overlap = document.createElement("label");
  overlap.className = "field-fold";
  overlap.textContent = "This hour occurs twice";
  const picker = document.createElement("select");
  overlap.append(picker);

  let source, matches;
  function read() {
    if (source !== current() + input.value) refresh();
    if (matches.length > 1) return picker.value ? Number(picker.value) : NaN;
    return matches[0] ?? NaN;
  }
  function update() {
    const time = read();
    const other = clocks.zone !== current() ? clocks.zone : clocks.other;
    const show =
      hint && (current() !== PACIFIC || clocks.device !== PACIFIC || other);
    let text = show && current() ? zoneName(current()) + " time" : "";
    if (!current() && cameraOffset) text = "Camera offset UTC" + cameraOffset;
    if (input.value && !matches.length)
      text = !current()
        ? "Choose the date and time zone where this was taken."
        : "This time doesn’t exist in " +
          zoneName(current()) +
          " time. Choose another time.";
    else if (show && other && Number.isFinite(time))
      text += "  /  " + convertedTime(time, other, current() || "UTC");
    help.textContent = text;
    help.hidden = !text;
    input.setCustomValidity(input.value && !matches.length ? text : "");
  }
  function refresh(preferred) {
    const zone = current();
    source = zone + input.value;
    matches = zone
      ? wallInstants(input.value, zone)
      : [fixedOffsetInstant(input.value, cameraOffset)].filter(Number.isFinite);
    const repeated = matches.length > 1;
    overlap.hidden = !repeated || label.hidden;
    picker.disabled = !repeated || label.hidden;
    picker.required = repeated && !label.hidden;
    if (!repeated) overlap.remove();
    if (repeated) {
      label.after(overlap);
      picker.replaceChildren(new Option("Choose a time", ""));
      matches.forEach((time, i) =>
        picker.add(
          new Option(
            (i === 0 ? "First" : "Second") + " (" + utcOffset(time, zone) + ")",
            String(time),
          ),
        ),
      );
      if (
        Number.isFinite(preferred) &&
        wallTime(preferred, zone) === input.value
      )
        picker.value = String(Math.floor(preferred / 60000) * 60000);
    }
    update();
  }
  input.addEventListener("input", () => refresh());
  picker.addEventListener("input", () => {
    update();
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  refresh(initial);
  return { read, refresh };
}
