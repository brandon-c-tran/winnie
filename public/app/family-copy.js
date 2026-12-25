import { mergeSnapshot } from "../snapshot.js?v=4.40";
import { makePart, planCopy } from "../family-copy.js?v=4.40";
import { clocks, zoneTag } from "../time-zone.js?v=4.40";
import { $, esc, dateLabel, dayKey, clock } from "./format.js?v=4.40";
import { openDialog } from "./ui.js?v=4.40";
import { sync } from "./services.js?v=4.40";

const count = (n, s, p = s + "s") =>
  n.toLocaleString("en-US") + " " + (n === 1 ? s : p);

export function familyCopy() {
  openDialog(`<section id="family-copy">
    <h2 id="dialog-title">Save a family copy</h2>
    <div id="copy-summary"></div>
    <p>Each ZIP includes the shared log. Open <b>Winnie.html</b> after unzipping to read it offline.</p>
    <p class="fine">Only synced entries are included. The files contain private notes, saved places and care photos. Keep them somewhere private.</p>
    <div id="copy-selection"></div>
    <div id="copy-state" role="status"></div>
    <progress id="copy-progress" aria-label="Preparing photos" hidden></progress>
    <div class="button-row">
      <button type="button" class="primary" id="copy-prepare" hidden>Prepare ZIP</button>
      <a id="copy-save" hidden>Save ZIP</a>
      <button type="button" class="secondary" id="copy-next" hidden>Next part</button>
      <button type="button" class="secondary" id="copy-stop" hidden>Stop</button>
    </div>
    <p id="copy-help" class="fine"></p>
  </section>`);
  const session = sync.session,
    host = $("family-copy");
  const prepare = $("copy-prepare"),
    save = $("copy-save"),
    stop = $("copy-stop"),
    next = $("copy-next");
  const summary = $("copy-summary"),
    status = $("copy-state"),
    selection = $("copy-selection");
  const progress = $("copy-progress"),
    help = $("copy-help");
  let plan,
    part = 1,
    active,
    url,
    downloaded = false;
  function release() {
    const old = url;
    if (old) {
      if (downloaded) setTimeout(() => URL.revokeObjectURL(old), 30000);
      else URL.revokeObjectURL(old);
    }
    url = undefined;
    downloaded = false;
    save.removeAttribute("href");
    save.hidden = true;
    next.hidden = true;
    help.textContent = "";
  }
  function stopWork() {
    active?.abort();
    active = null;
    release();
  }
  document.addEventListener("winnie:surface-change", stopWork, { once: true });
  function busy(pending) {
    prepare.hidden = pending;
    stop.hidden = !pending;
    if (!pending) progress.hidden = true;
    const picker = selection.querySelector("select");
    if (picker) picker.disabled = pending;
  }
  function selectPart(n) {
    release();
    part = n;
    busy(false);
    const picker = selection.querySelector("select");
    if (picker) picker.value = String(part);
    prepare.textContent = plan.parts > 1 ? "Prepare part " + n : "Prepare ZIP";
    status.textContent = "";
  }
  function describe() {
    const { at, shared, parts, photos } = plan;
    summary.innerHTML = `<strong>${count(shared.events.length, "entry", "entries")} / ${count(photos.size, "photo")}</strong>
      <span>${esc(dateLabel(at) + " at " + clock(at) + " " + zoneTag(clocks.zone, at))}</span>`;
    if (parts > 1) {
      selection.innerHTML = `<p>Save all ${parts} parts for every photo.</p><label>Photo batch
        <select id="copy-part">${Array.from({ length: parts }, (_, i) => `<option value="${i + 1}">Part ${i + 1} of ${parts}</option>`).join("")}</select></label>`;
      selection.querySelector("select").onchange = (e) =>
        selectPart(Number(e.target.value));
    }
    selectPart(1);
  }
  async function run() {
    if (active) return;
    const task = (active = new AbortController());
    const ok = () =>
      active === task &&
      host.isConnected &&
      session === sync.session &&
      sync.currentTab();
    const read = async (action, options) => {
      if (!ok() || !navigator.onLine) throw Error();
      const value = await sync.request(action, {
        ...options,
        signal: task.signal,
      });
      if (!ok()) throw Error();
      return value;
    };
    release();
    busy(true);
    try {
      if (!plan) {
        status.textContent = "Checking the shared log…";
        const data = await read("snapshot");
        if (data.delta || data.unchanged) throw Error();
        plan = planCopy(mergeSnapshot({ revision: 0 }, data));
        describe();
        return;
      }
      status.textContent = "Preparing the log…";
      const zip = await makePart(
        plan,
        part,
        (id) =>
          read("photo", {
            extra: "&id=" + encodeURIComponent(id),
            verify: true,
          }),
        (saved, total) => {
          if (!total || !ok()) return;
          progress.hidden = false;
          progress.max = total;
          progress.value = saved;
          status.textContent = saved + " of " + total + " photos verified";
        },
      );
      // A previously open sheet must never prepare a file for a device
      // that has since lost access, even when the log holds no photos.
      await read("status");
      if (!ok()) return;
      url = URL.createObjectURL(zip);
      const suffix = plan.parts > 1 ? `-${part}-of-${plan.parts}` : "";
      save.download = `Winnie-${dayKey(plan.at)}-r${plan.shared.revision}${suffix}.zip`;
      save.href = url;
      save.hidden = false;
      save.textContent = plan.parts > 1 ? "Save part " + part : "Save ZIP";
      status.textContent = `Ready to save (${Math.max(0.1, zip.size / 1000000).toFixed(1)} MB)`;
      save.focus({ preventScroll: true });
    } catch {
      if (!ok()) return;
      busy(false);
      prepare.textContent = "Try again";
      status.textContent = !navigator.onLine
        ? "Connect to the internet to prepare a family copy."
        : plan
          ? "Couldn’t verify every file. No partial ZIP was created. Try again or reopen for the latest log."
          : "Couldn’t load the shared log. Check your connection and try again.";
    } finally {
      if (active === task) {
        active = null;
        stop.hidden = true;
        progress.hidden = true;
        const picker = selection.querySelector("select");
        if (picker) picker.disabled = false;
      }
    }
  }
  prepare.onclick = run;
  stop.onclick = () => {
    stopWork();
    busy(false);
    prepare.textContent = plan ? "Prepare ZIP" : "Try again";
    status.textContent = "Stopped. No files were saved.";
  };
  save.onclick = (event) => {
    if (!host.isConnected || sync.session !== session || !sync.currentTab()) {
      event.preventDefault();
      stopWork();
      return;
    }
    downloaded = true;
    next.hidden = part >= plan.parts;
    help.textContent = next.hidden
      ? "Check Downloads or Files for your ZIP."
      : "After saving this ZIP, prepare the next part.";
  };
  next.onclick = () => {
    selectPart(part + 1);
    run();
  };
  run();
}
