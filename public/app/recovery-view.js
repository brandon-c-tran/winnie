import { clocks, dateAt, timeAt, zoneTag } from "../time-zone.js?v=4.40";
import { $, esc } from "./format.js?v=4.40";
import { sync } from "./services.js?v=4.40";
import { icon } from "../icons.js?v=4.40";

const amount = (n) => n.toLocaleString("en-US");
const stamp = (at) =>
  dateAt(at) + " at " + timeAt(at) + " " + zoneTag(clocks.zone, at);
function recoveryCopy(info) {
  if (!info)
    return [
      "First backup pending",
      "The daily backup has no verified report yet.",
    ];
  if (info.unavailable)
    return [
      "Backup status unavailable",
      "The last backup couldn’t be checked.",
    ];
  const photos = info.photos
    ? amount(info.protectedCount) +
      " of " +
      amount(info.photos) +
      (info.photos === 1 ? " photo copied." : " photos copied.")
    : "No photos in this copy.";
  const overdue = Date.now() - info.capturedAt > 36 * 3600000;
  return [
    !info.complete
      ? "Log copied, photos pending"
      : overdue
        ? "Last verified backup"
        : "Backup verified",
    stamp(info.capturedAt) +
      ". " +
      amount(info.entries) +
      (info.entries === 1 ? " entry. " : " entries. ") +
      photos +
      (info.failures
        ? " Some photos couldn’t be copied. Winnie will retry."
        : "") +
      (overdue ? " No recent backup has been confirmed." : ""),
  ];
}
function deliveryCopy(d) {
  const active =
    d.subscribed === 0
      ? "No devices subscribed"
      : amount(d.subscribed) +
        (d.subscribed === 1 ? " device subscribed" : " devices subscribed");
  const pending =
    d.pending === 0
      ? "No alerts waiting."
      : amount(d.pending) +
        (d.pending === 1 ? " alert waiting." : " alerts waiting.");
  const failed = d.failed
    ? " " +
      amount(d.failed) +
      " couldn’t be sent in the last 24 hours. Check notifications in Settings."
    : "";
  return [active, pending + failed];
}

export function recoverySheet() {
  return `<details id="recovery-check">
    <summary>Backups &amp; notifications</summary>
    <div id="recovery-result" role="status"></div>
    <div class="button-row"><button type="button" class="text-button" id="recovery-refresh">Check again</button>
      <button type="button" class="text-button" data-act="family-copy">Save a family copy</button></div>
  </details>`;
}

export function bindRecovery() {
  const host = $("recovery-check"),
    out = $("recovery-result"),
    check = $("recovery-refresh");
  const session = sync.session;
  const ready = () => out.isConnected && session === sync.session;
  const load = async () => {
    if (check.disabled || !ready()) return;
    check.disabled = true;
    out.textContent = "Checking the shared log…";
    try {
      if (!navigator.onLine) throw Error();
      const result = await sync.request("status");
      if (!ready()) return;
      const item = (name, [title, description]) =>
        `<div>${icon(name, "ic sm")}<strong>${esc(title)}</strong><p class="fine">${esc(description)}</p></div>`;
      out.innerHTML =
        item("book", recoveryCopy(result.recovery)) +
        item("envelope", deliveryCopy(result.delivery)) +
        `<p class="fine">Checked ${esc(stamp(result.checkedAt))}. The backup is stored separately in the same Netlify account.</p>`;
    } catch {
      if (ready())
        out.textContent =
          "Couldn’t check backups and alerts. Try again when connected.";
    } finally {
      check.disabled = false;
    }
  };
  check.onclick = load;
  host.ontoggle = () => {
    if (host.open) load();
  };
}
