// The medication form reviews entries, never schedules or recommends care.
import { nearbyMedLogs, recentMedLogs } from "../care-context.js?v=4.35";
import { sync, facts } from "./services.js?v=4.35";
import { medRows } from "./meal-history.js?v=4.35";

const away =
  Intl.DateTimeFormat().resolvedOptions().timeZone !== "America/Los_Angeles";

// Keep the sheet up to date while either phone logs. Only an explicit tap
// on the separate-entry control can acknowledge an overlapping log.
export function watchMedLog(form) {
  const history = document.createElement("section");
  history.className = "med-history";
  history.hidden = true;
  history.innerHTML = `<p class="fine" role="status" hidden>Entries from the other phone may be missing.</p>
   <details><summary></summary><div></div></details>`;
  form.elements.type.closest("label").after(history);
  const status = history.querySelector("p"),
    details = history.querySelector("details");
  const list = details.querySelector("div");
  const check = document.createElement("section");
  check.className = "med-review";
  check.hidden = true;
  check.innerHTML = `<h3 tabindex="-1">Is this a separate medication entry?</h3>
  <p>Already logged within 15 minutes of the time you picked</p>
  <div class="med-matches"></div>
  <div class="button-row"><button type="button" class="secondary">Keep editing</button>
  <button type="button" class="primary" id="med-separate">Save separate entry</button></div>`;
  const save = form.querySelector('[type="submit"]');
  save.parentElement.before(check);
  const confirm = check.querySelector("#med-separate");
  let reviewed = null,
    confirming = false,
    prior = "";
  function reset() {
    check.hidden = true;
    save.hidden = false;
    reviewed = null;
  }
  function statusLine() {
    const stale =
      !navigator.onLine ||
      !!sync.lastError ||
      !sync.lastChecked ||
      sync.data.queue.some((q) => q.error);
    status.hidden = !stale;
    history.hidden =
      form.elements.type.value !== "medication" || (!stale && details.hidden);
  }
  function refresh() {
    if (!form.isConnected) return;
    const logs =
      form.elements.type.value === "medication"
        ? recentMedLogs(facts(), Date.now())
        : [];
    details.hidden = !logs.length;
    if (logs.length) {
      const label = "Medication log · " + logs.length + " in the last 48 hours";
      details.querySelector("summary").textContent = label;
      const next = medRows(logs, Date.now(), away);
      if (next !== prior) list.innerHTML = prior = next;
    }
    statusLine();
  }
  form.elements.type.addEventListener("change", () => {
    reset();
    refresh();
  });
  form.addEventListener("input", reset);
  check.querySelector("button").onclick = () => {
    reset();
    form.elements.time.focus();
  };
  confirm.onclick = () => {
    if (save.disabled) return;
    confirming = true;
    try {
      form.requestSubmit();
    } finally {
      confirming = false;
    }
  };
  function resume() {
    reset();
    sync.addEventListener("change", refresh);
    sync.addEventListener("status", statusLine);
    window.addEventListener("offline", statusLine);
    document.addEventListener(
      "winnie:surface-change",
      () => {
        sync.removeEventListener("change", refresh);
        sync.removeEventListener("status", statusLine);
        window.removeEventListener("offline", statusLine);
      },
      { once: true },
    );
    refresh();
  }
  resume();
  function review(at) {
    const now = Date.now();
    const matches = nearbyMedLogs(facts(), at, now);
    const key = JSON.stringify([
      at,
      matches.map((e) => [
        e.id,
        e.revision,
        e.time,
        e.loggedBy,
        e.careTitle,
        e.note,
      ]),
    ]);
    if (confirming && key === reviewed) return true;
    if (!matches.length) {
      reset();
      if (confirming)
        throw Error("The shared record changed. Check the log before saving.");
      return true;
    }
    reviewed = key;
    check.querySelector(".med-matches").innerHTML = medRows(matches, now, away);
    check.hidden = false;
    save.hidden = true;
    const heading = check.querySelector("h3");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "center" });
    return false;
  }
  return { resume, review };
}
