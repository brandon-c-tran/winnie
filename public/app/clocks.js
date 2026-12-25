import {
  PACIFIC,
  clocks,
  deviceZone,
  resolveClocks,
  setClocks,
  offsetMinutes,
  partsAt,
  shortDateAt,
  timeAt,
  zoneName,
  zoneTag,
  wallTime,
} from "../time-zone.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { $, esc } from "./format.js?v=4.40";
import { closeDialog, openDialog, toast, html } from "./ui.js?v=4.40";
import { followToday } from "./nav.js?v=4.40";
import { render } from "./today.js?v=4.40";
import { bindTimeField, zoneOptions } from "./time-field.js?v=4.40";

let activeKey,
  checkedAt = 0;
function keyFor(session) {
  return "winnie:clock:" + JSON.stringify([session.home, session.person]);
}

// A phone can cross a time zone while an installed app is suspended.
// Keep editors on the clock they opened with until they finish.
export function syncClocks(session) {
  const key = keyFor(session);
  const now = Date.now();
  if (activeKey === key) {
    if (
      Math.abs(now - checkedAt) < 60000 ||
      document.querySelector("dialog[open]")
    )
      return;
    checkedAt = now;
    const device = deviceZone();
    if (device === clocks.device) return;
    const before = clocks.zone;
    setClocks(clocks, device);
    if (clocks.zone !== before) followToday();
    return;
  }
  activeKey = key;
  checkedAt = now;
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    /* The phone clock works without storage. */
  }
  setClocks(saved);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkedAt = 0;
});
window.addEventListener("storage", (event) => {
  if (activeKey && event.key === activeKey) {
    const refresh = () => {
      activeKey = null;
      render();
    };
    const dialog = document.querySelector("dialog[open]");
    if (dialog) dialog.addEventListener("close", refresh, { once: true });
    else refresh();
  }
});

export function renderClocks(now) {
  const { zone, other, primary } = clocks;
  const tag = other || primary !== "auto" || zone !== PACIFIC;
  const label = (z) => timeAt(now, z) + (tag ? " " + zoneTag(z, now) : "");
  const name = (z) => zoneName(z) + " " + shortDateAt(now, z);
  const diff =
    other &&
    (Date.parse(partsAt(now, other).day) - Date.parse(partsAt(now, zone).day)) /
      86400000;
  const dayOffset = diff ? `${diff > 0 ? "+" : "−"}${Math.abs(diff)}d` : "";
  const badge = dayOffset ? ` <b aria-hidden="true">${dayOffset}</b>` : "";
  html(
    "hud-time",
    `<i aria-hidden="true" data-zone="${esc(zoneTag(zone, now))}">${icon("earlier", "ic sm")}</i><span>${esc(label(zone))}</span>${other ? ` <small>${esc(label(other))}${badge}</small>` : ""}`,
  );
  $("hud-time").setAttribute(
    "aria-label",
    ["Time zones.", label(zone), other && label(other), dayOffset]
      .filter(Boolean)
      .join(" "),
  );
  $("hud-time").setAttribute(
    "aria-description",
    name(zone) + (other ? ". " + name(other) : ""),
  );
}

function options(main, device) {
  const phone = "Use phone (" + zoneName(device) + ")";
  const list = main
    ? [["auto", phone]]
    : [
        ["auto", "Pacific when away (auto)"],
        ["off", "Off"],
        ["phone", phone],
      ];
  return zoneOptions(device, list);
}
function compare(time, first, second) {
  const gap = offsetMinutes(time, first) - offsetMinutes(time, second);
  if (!gap) return "Same time";
  const hours = Math.floor(Math.abs(gap) / 60);
  const minutes = Math.abs(gap) % 60;
  const duration = [
    hours && hours + (hours === 1 ? " hour" : " hours"),
    minutes && minutes + " min",
  ]
    .filter(Boolean)
    .join(" ");
  return zoneName(first) + " is " + duration + (gap > 0 ? " ahead" : " behind");
}
function dial(time, zone) {
  const minute = partsAt(time, zone).minute;
  const light = minute >= 360 && minute < 1080;
  return `<div class="clock-face">
    <span>${icon(light ? "sun" : "moon", "ic sm")}${esc(zoneName(zone))}</span>
    <strong>${esc(timeAt(time, zone))}</strong>
    <small>${esc(shortDateAt(time, zone))} ${esc(zoneTag(zone, time))}</small>
  </div>`;
}

export function clockSettings() {
  const device = deviceZone();
  openDialog(`<section id="clock-settings">
    <h2 id="dialog-title">Time zones</h2>
    <div id="clocks-preview" aria-live="polite"></div>
    <form id="clock-form" novalidate>
      <label>Main clock<select id="main-clock">${options(true, device)}</select></label>
      <label>Second clock<select id="second-clock">${options(false, device)}</select></label>
      <details id="convert-clock"><summary>Compare another time</summary>
        <label><span id="convert-label"></span><input type="datetime-local" id="convert-at"></label>
        <button class="text-button" type="button" id="clock-now">Back to now</button>
      </details>
      <p class="fine">Today, Replay, Recent and Wrapped use your main clock. Logbook keeps the original dates.</p>
      <p class="fine">Shared reminders and Winnie’s sky stay on Pacific time.</p>
      <div class="button-row"><button class="primary" type="submit">Save clocks</button>
        <button class="secondary" type="button" data-act="close">Cancel</button></div>
    </form>
  </section>`);
  // A conversion only previews an instant. Closing must never warn about
  // an unsaved entry or treat the preview as care.
  const comparison = $("convert-clock");
  for (const type of ["input", "change"])
    comparison.addEventListener(type, (event) => event.stopPropagation());
  const main = $("main-clock"),
    second = $("second-clock"),
    at = $("convert-at");
  main.value = clocks.primary;
  second.value = clocks.secondary;
  const selected = () =>
    resolveClocks({ primary: main.value, secondary: second.value }, device);
  const field = bindTimeField(at, () => selected().zone, { hint: false });
  let instant = Date.now();
  function preview() {
    const { zone, other } = selected();
    const result = $("clocks-preview");
    $("convert-label").textContent = zoneName(zone) + " time";
    $("convert-clock").hidden = !other;
    second.options[0].textContent =
      zone === PACIFIC ? "Phone when away (auto)" : "Pacific when away (auto)";
    result.innerHTML = `<div class="clock-pair">${dial(instant, zone)}${other ? dial(instant, other) : ""}</div>
      <div class="clock-difference"><p>${esc(other ? compare(instant, zone, other) : "One clock on Today")}</p>
      ${other ? `<button type="button" id="clock-swap" aria-label="Swap clocks">${icon("swap", "ic sm")} Swap</button>` : ""}</div>`;
  }
  function reset(keepInstant = false) {
    if (!keepInstant) instant = Date.now();
    at.value = wallTime(instant, selected().zone);
    field.refresh(instant);
    preview();
  }
  main.onchange = second.onchange = () => reset(comparison.open);
  $("clock-now").onclick = () => reset();
  $("clocks-preview").onclick = (event) => {
    if (!event.target.closest("#clock-swap")) return;
    const { primary, secondary, zone, other } = selected();
    if (!other) return;
    main.value =
      secondary === "phone" || (secondary === "auto" && other === device)
        ? "auto"
        : other;
    second.value =
      secondary === "auto" && (primary === "auto" || zone === PACIFIC)
        ? "auto"
        : primary === "auto"
          ? "phone"
          : zone;
    main.dispatchEvent(new Event("change", { bubbles: true }));
    $("clock-swap")?.focus({ preventScroll: true });
  };
  $("convert-clock").oninput = () => {
    const time = field.read();
    if (Number.isFinite(time)) {
      instant = time;
      preview();
    } else
      $("clocks-preview").querySelector("p").textContent =
        "Choose a valid local time";
  };
  $("convert-clock").ontoggle = () => {
    if (!$("convert-clock")?.open && at.isConnected) reset();
  };
  reset();
  $("clock-form").onsubmit = (event) => {
    event.preventDefault();
    const { primary, secondary } = selected();
    const before = clocks.zone;
    const choice = { primary, secondary };
    let saved = true;
    try {
      localStorage.setItem(activeKey, JSON.stringify(choice));
    } catch {
      saved = false;
    }
    setClocks(choice, device);
    if (before !== clocks.zone) followToday();
    closeDialog();
    render();
    toast(
      saved
        ? "Main clock set to " + zoneName(clocks.zone)
        : "Clock changed for this session only.",
    );
  };
}
$("hud-time").onclick = clockSettings;
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-clock-settings]")) clockSettings();
});
