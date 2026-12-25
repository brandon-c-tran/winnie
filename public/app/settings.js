import { recoverySheet, bindRecovery } from "./recovery-view.js?v=4.40";
import { clocks, zoneName } from "../time-zone.js?v=4.40";
import { sharedStatus } from "../sync-status.js?v=4.40";
// Settings, sync status, review of conflicting or older changes, and joining.
import { changeReview, watchReview } from "./change-review.js?v=4.40";
import { cameraOption } from "./camera-option.js?v=4.40";
import { placeLabel } from "../places.js?v=4.40";
import { autoPlaceEnabled, sync } from "./services.js?v=4.40";
import { $, clock, dateLabel, esc, person, when } from "./format.js?v=4.40";
import { openDialog, restoreDrafts, safe } from "./ui.js?v=4.40";
import { eventLabel } from "./entries.js?v=4.40";
import { render } from "./today.js?v=4.40";

function syncSheet() {
  openDialog(
    '<h2 id="dialog-title"></h2><p id="sync-explanation" role="status"></p><p id="sync-checked" class="fine"></p><div class="button-row"><button class="px btn ink" data-act="sync-now">Check now</button><button class="px btn" data-act="review" hidden>Review changes</button></div>' + recoverySheet(),
  );
  bindRecovery();
  const message = $("sync-explanation");
  const review = $("dialog-content").querySelector('[data-act="review"]');
  const update = () => {
    if (!message.isConnected) return;
    const status = sharedStatus(sync);
    $("dialog-title").textContent = status.title;
    message.textContent = status.message;
    const at = sync.lastChecked;
    $("sync-checked").textContent =
      at > 0 && at <= Date.now()
        ? "Last checked " + when(at)
        : "No successful check since opening.";
    review.hidden = !status.errors;
  };
  update();
  sync.addEventListener("status", update);
  sync.addEventListener("change", update);
  window.addEventListener("offline", update);
  document.addEventListener(
    "winnie:surface-change",
    () => {
      sync.removeEventListener("status", update);
      sync.removeEventListener("change", update);
      window.removeEventListener("offline", update);
    },
    { once: true },
  );
}
export function settings() {
  if (!sync.session) {
    $("shared-code").focus();
    return;
  }
  const devices = sync.data.snapshot.devices || [],
    me = sync.session.token.split(".")[0],
    entries = sync.data.snapshot.events.filter((e) => !e.deletedAt).length;
  openDialog(
    `<h2 id="dialog-title">Settings</h2><div class="setting-block"><h3>${person(sync.session.person)}</h3><button class="px btn" id="push-toggle" data-act="push" disabled>Checking notifications</button><p id="push-status" class="fine" role="status"></p></div><div class="setting-block"><h3>Time zones</h3><button class="px btn" data-clock-settings>${esc([clocks.zone,clocks.other].filter(Boolean).map(zoneName).join(" / "))}</button></div><div class="setting-block"><h3>Logging</h3>${cameraOption()}</div><div class="setting-block"><h3>Location</h3><button class="px btn" data-act="auto-place">Automatic location: ${autoPlaceEnabled() ? "on" : "off"}</button><p class="fine">Nothing is tracked between logs. Turning this off also skips location data in new care photos.</p></div><div class="setting-block"><h3>Plans</h3><div class="button-row"><button class="px btn" data-act="plan">Shared plan</button><button class="px btn" data-act="trainer-schedule">Trainer visits</button></div></div><div class="setting-block"><h3>History</h3><p>${entries.toLocaleString()} entries. Old entries keep who logged them.</p><dl class="history-counts">${["brandon", "kim"].map((who) => `<div><dt>Logged by ${person(who)}</dt><dd>${Number(sync.data.snapshot.usage?.[who]) || 0}</dd></div>`).join("")}</dl><div class="button-row"><button class="px btn" data-act="family-copy">Log &amp; photos</button><button class="text-button" data-act="export">Export history</button><button class="text-button" data-act="review">Review changes</button></div></div><div class="setting-block"><h3>Devices</h3>${devices
      .filter((d) => !d.revoked)
      .map(
        (d) =>
          `<div class="device"><span><b>${esc(d.name)}</b><small>${esc(person(d.person))}</small></span>${d.id === me ? '<strong>This phone</strong>' : ""}${d.id !== me ? `<button class="text-button danger" data-revoke="${esc(d.id)}">Remove</button>` : ""}</div>`,
      )
      .join(
        "",
      )}<div class="button-row"><button class="px btn ink" data-act="join-code">Add a device</button>${sync.session.code ? '<button class="text-button" data-act="invite">Show shared code</button>' : ""}</div></div><div class="setting-block"><button class="text-button" data-act="reconnect">Switch person on this phone</button></div><p id="form-error" class="error" role="alert"></p>`,
  );
  updatePushStatus();
}
export async function updatePushStatus() {
  const button = $("push-toggle");
  if (!button) return;
  try {
    const state = await sync.pushState();
    if ($("push-toggle") !== button) return;
    const labels = {
      on: "Turn off notifications",
      off: "Turn on notifications",
      repair: "Reconnect notifications",
      blocked: "Notifications blocked in iPhone Settings",
      unsupported: "Open from the Home Screen to turn on",
    };
    button.textContent = labels[state];
    button.dataset.act = state === "on" ? "push-off" : "push";
    button.disabled = ["blocked", "unsupported"].includes(state);
    $("push-status").textContent =
      state === "on"
        ? "On. You get one when the other person logs something."
        : state === "repair"
          ? "Notifications need to reconnect on this phone."
          : state === "blocked"
            ? "Allow notifications for Winnie in iPhone Settings, then reopen Settings here."
            : state === "unsupported"
              ? "On iPhone, add Winnie to the Home Screen from Safari and open it there."
              : "Get a notification when the other person logs something.";
  } catch {
    if ($("push-toggle") === button) {
      button.textContent = "Retry notification check";
      button.dataset.act = "push-check";
      button.disabled = false;
      $("push-status").textContent =
        "Could not check this phone’s notification setup.";
    }
  }
}
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonical(v[k])]),
    );
  return v;
}
export function legacyDiff() {
  const d = sync.data;
  if (!d.legacy) return [];
  const reviewed = new Set(d.reviewed),
    byId = new Map(d.snapshot.events.map((e) => [e.id, e]));
  return d.legacy.events.filter((e) => {
    if (reviewed.has(e.id)) return false;
    const shared = byId.get(e.id);
    return (
      !shared ||
      shared.deletedAt ||
      Object.keys(e).some(
        (k) =>
          JSON.stringify(canonical(e[k])) !==
          JSON.stringify(canonical(shared[k])),
      )
    );
  });
}
function compareEntry(e) {
  if (!e) return "No shared entry";
  return [
    e.type ? eventLabel(e) : "Saved changes",
    e.time ? dateLabel(e.time) + " at " + clock(e.time) : "",
    e.end_time
      ? "Ended " + dateLabel(e.end_time) + " at " + clock(e.end_time)
      : "",
    e.note ? "Note: " + e.note : "",
    placeLabel(e) ? "Place: " + placeLabel(e) : "",
    e.tags?.length ? "Tags: " + e.tags.join(", ") : "",
    e.signal ? "Signal: " + e.signal : "",
    e.deletedAt ? "This entry was removed." : "",
    e.routine ? "Routine: " + e.routine : "",
    e.goal ? "Practicing: " + e.goal : "",
    e.photos?.length ? e.photos.length + " photos" : "",
  ]
    .filter(Boolean)
    .join("\n");
}
export function review() {
  const conflicts = sync.data.queue.filter((q) => q.error),
    older = legacyDiff();
  openDialog(
    `<h2 id="dialog-title">Review changes</h2>${changeReview(conflicts)}${older
      .slice(0, 25)
      .map((e) => {
        const shared = sync.data.snapshot.events.find((x) => x.id === e.id);
        return `<div class="recovery"><h3>${esc(eventLabel(e))}</h3><p>${dateLabel(e.time)} at ${clock(e.time)}</p><p class="fine">${shared ? "Different from the shared entry" : "Only in this phone’s older copy"}</p><details><summary>Compare both versions</summary><p class="fine">Phone copy</p><pre>${esc(compareEntry(e))}</pre><p class="fine">Shared copy</p><pre>${esc(compareEntry(shared))}</pre></details><div class="button-row">${!shared ? `<button class="secondary small" data-recover="${esc(e.id)}">Keep this entry</button>` : !shared.deletedAt ? `<button class="secondary small" data-edit="${esc(e.id)}">Edit shared entry</button>` : `<button class="secondary small" data-restore="${esc(e.id)}">Restore shared entry</button>`}<button class="text-button" data-reviewed="${esc(e.id)}">Keep shared history</button></div></div>`;
      })
      .join(
        "",
      )}${!conflicts.length && !older.length ? '<div class="empty"><h3>Nothing to review.</h3></div>' : ""}${older.length > 25 ? '' : ""}<p id="form-error" class="error" role="alert"></p>`,
  );
  watchReview(review);
}
$("sync-chip").onclick = () => syncSheet();
$("settings").onclick = settings;
$("connect-form").onsubmit = safe(async (e) => {
  e.preventDefault();
  $("connect-error").textContent = "";
  const button = e.target.querySelector("[type=submit]");
  button.disabled = true;
  try {
    const code = $("shared-code").value.trim(),
      who = new FormData(e.target).get("person"),
      name = $("device-name").value.trim();
    if (/^[A-Za-z0-9]{4}[-\s]?[A-Za-z0-9]{4}$/.test(code))
      await sync.join(code, who, name);
    else await sync.pair(code, who, name);
    await restoreDrafts();
    render();
  } catch (err) {
    $("connect-error").textContent = err.message;
  } finally {
    button.disabled = false;
  }
});
