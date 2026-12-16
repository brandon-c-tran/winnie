import {
  activityExport,
  cards,
  groups,
  layoutNames,
  summarize,
  tools,
  retention,
} from "../activity.js?v=4.37";
import { careDay } from "../care-plans.js?v=4.37";
import { readActivity } from "./activity.js?v=4.37";
import { $ } from "./format.js?v=4.37";

const date = (d) =>
  new Date(d + "T12:00Z").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const num = (n) => (n || 0).toLocaleString("en-US");
const ratio = (a, b) => (b ? Math.round((100 * (a || 0)) / b) + "%" : "–");
const nDays = (n) => num(n) + (n === 1 ? " day" : " days");
function row(name, value, note = "") {
  return `<div class="report-line"><span>${name}${note ? `<small>${note}</small>` : ""}</span><strong>${value}</strong></div>`;
}
function summary(report) {
  const { current, period, previous } = report;
  const { totals: t, active, series } = current;
  const width = period === 90 ? 3 : 1;
  const bars = [];
  for (let i = 0; i < series.length; i += width) {
    bars.push(series.slice(i, i + width).reduce((sum, d) => sum + d.saves, 0));
  }
  const peak = Math.max(1, ...bars);
  const past = previous
    ? `${num(previous.totals.created)} saves across ${nDays(previous.active)} in the previous ${period} days.`
    : "Comparison appears after two full periods.";
  const stat = (value, label) => `<span><b>${num(value)}</b>${label}</span>`;
  return `<section class="report-hero">
   <div class="report-stats">${stat(t.created, "Care saves")}${stat(active, "Active days")}${stat(t.session, "Sessions")}</div>
   <div class="report-bars" aria-hidden="true">${bars.map((value) => `<i style="height:${value ? Math.max(6, Math.round((value / peak) * 100)) : 0}%"></i>`).join("")}</div>
   <div class="report-axis"><span>${date(current.start)}</span><span>${width === 1 ? "Saves per day" : "Saves per 3 days"}</span><span>${date(current.end)}</span></div>
   <small>${past}</small></section>`;
}
function findings({ current, previous }) {
  const t = current.totals;
  const hints = [];
  if (t.local_failed || t.sync_blocked || t.runtime || t.rejection)
    hints.push(
      "Review Reliability for failed saves, blocked changes or unexpected errors.",
    );
  if (t.seen_repeat >= 5 && current.days.seen_repeat >= 3 && !t.used_repeat)
    hints.push(
      `The one-tap meal button appeared ${num(t.seen_repeat)} times across ${nDays(current.days.seen_repeat)} without a tap. You can hide it in Meal under Manage foods.`,
    );
  if (t.search >= 5 && t.no_results / t.search >= 0.3)
    hints.push(
      `${t.no_results} of ${t.search} searches returned nothing. Check how filters and search work together.`,
    );
  if (t.seen_walk >= 4 && !t.walk_saved)
    hints.push(
      `${t.seen_walk} walk suggestions shown, none saved from review. Check a few suggested pairs before making this prompt more prominent.`,
    );
  if (previous && current.active >= 4 && previous.active >= 4) {
    const diff = (t.created || 0) - (previous.totals.created || 0);
    if (diff)
      hints.push(
        `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} care saves than the prior period. Active days went from ${previous.active} to ${current.active}.`,
      );
  }
  if (current.active >= 7) {
    const rare = Object.keys(tools).filter(
      (k) => !["settings", "today"].includes(k) && !t["open_" + k],
    );
    if (rare.length)
      hints.push(
        `No opens for ${rare.map((k) => tools[k]).join(", ")} across ${current.active} active days. These pages can stay in Menu.`,
      );
  }
  return hints.length
    ? `<section class="report-note"><h3>Worth a look</h3>${hints
        .slice(0, 2)
        .map((h) => `<p>${h}</p>`)
        .join("")}</section>`
    : "";
}
function overview(report) {
  const { totals: t, layouts, versions, series } = report.current;
  const dims = (table, labels) =>
    Object.entries(table)
      .map(([key, r]) =>
        row(
          labels?.[key] || "v" + key,
          num(r.created) + " saves",
          num(r.interaction) + " interactions<br>" + num(r.replay) + " replays",
        ),
      )
      .join("");
  return (
    summary(report) +
    findings(report) +
    `
 <section class="report-group"><h3>Logging</h3>
 ${row("Pee", num(t.pee))}${row("Poop", num(t.poop))}${row("Meal", num(t.meal))}
 ${t.meal_repeat ? row("One-tap meals",num(t.meal_repeat)) : ""}
 ${row("Photos attached", num(t.photo))}
 ${t.camera_direct ? row("Quick camera",num(t.camera_saved)+" saved","Cancelled " + num(t.camera_cancel) + " of " + num(t.camera_direct) + " opens") : ""}
 ${row("Undos completed", num(t.undo))}
 ${row("Searches with no results", num(t.no_results) + " / " + num(t.search))}
 ${row("Day Replays opened", num(t.replay))}
 </section>
 <details><summary>Layouts and app versions</summary>${dims(layouts, layoutNames)}${dims(versions)}</details>
 <details><summary>Daily care saves</summary>${series
   .slice()
   .reverse()
   .map((d) => row(date(d.day), d.active ? num(d.saves) : "–"))
   .join("")}</details>
 <p class="report-foot">Saves count new care entries on this phone before any undo. Photo moments are separate. Sessions start with an interaction after 30 minutes away or a reload.</p>`
  );
}
function dailyTools(t) {
  const lines = [
    t.meal || t.meal_picker
      ? row("Meals saved", num(t.meal)) +
        row("One tap", num(t.meal_repeat)) +
        row("Logged earlier", num(t.meal_earlier))
      : "",
    t.meal_check
      ? row(
          "Second meal checks",
          num(t.meal_check),
          num(t.meal_another) + " logged separately in the picker",
        )
      : "",
    t.time_open
      ? row(
          "Quick time changes",
          num(t.time_saved) + " saved",
          num(t.time_open) + " opened",
        )
      : "",
    t.recap_open
      ? row(
          "Partner recap opens",
          num(t.recap_open),
          num(t.recap_detail) + " entries opened from recap",
        )
      : "",
    t.week_morning || t.week_evening
      ? row("Switched to mornings", num(t.week_morning)) +
        row("Switched to evenings", num(t.week_evening))
      : "",
  ].join("");
  return lines
    ? `<section class="report-group" id="report-care"><h3>Daily care</h3>${lines}</section>`
    : "";
}
function features({ current, previous }) {
  const { totals: t, days } = current;
  const entries = Object.entries(tools).sort(
    ([a], [b]) => (days["open_" + b] || 0) - (days["open_" + a] || 0),
  );
  const dest = entries
    .map(([key, label]) => {
      const id = "open_" + key;
      return row(
        label,
        nDays(days[id]),
        num(t[id]) + (t[id] === 1 ? " open" : " opens") +
          (key === "settings"
            ? ""
            : "<br>Used controls on " + nDays(days["use_" + key])) +
          (previous ? "<br>Previously open on " + nDays(previous.days[id]) : ""),
      );
    })
    .join("");
  const signals = Object.entries(cards)
    .map(([key, label]) => {
      const views = t["seen_" + key] || 0,
        used = t["used_" + key] || 0;
      return `<div class="report-signal">${row(label, ratio(used, views), `<span class="signal-counts"><span>Shown ${num(views)}</span><span>Used ${num(used)}</span></span>`)}
      <div class="nav-ratio"><i style="width:${views ? Math.min(100, (used / views) * 100) : 0}%"></i></div></div>`;
    })
    .join("");
  return `<section class="report-group"><h3>Shown and used</h3>
  <small>Shown means at least half visible, or tapped. Used means you interacted with the card.</small>
  ${signals}
  <p class="report-foot">Each offer or update counts once per app load per day. A tap still counts if you undo the log.</p>
 </section>
 ${dailyTools(t)}
 <section class="report-group"><h3>Walk suggestions</h3>
 ${row("Reviewed times", num(t.walk_review))}
 ${row("Saved after review", num(t.walk_saved))}
 ${row("Dismissed", num(t.walk_dismiss))}</section>
 <section class="report-group"><h3>Days opened</h3><small>Opens include screen changes. Actions inside a screen show which days you used a control. Launching on Today is separate.</small>${dest}</section>`;
}
function reliability({ current: { totals: t } }) {
  return `<section class="report-group"><h3>Saving on this phone</h3><small>Time to queue a change locally, including rendering. Photo uploads are separate.</small>
 ${row("Under 250 ms", num(t.local_fast))}${row("250–999 ms", num(t.local_ok))}${row("1 second or longer", num(t.local_slow))}${row("Local save errors", num(t.local_failed))}
 </section><section class="report-group"><h3>Sync</h3><small>Elapsed time from queuing to confirmation, including time offline.</small>
 ${row("Under 5 seconds", num(t.sync_fast))}${row("5–59 seconds", num(t.sync_wait))}${row("1 minute or longer", num(t.sync_slow))}
 ${row("Queued offline", num(t.offline_save))}${row("Needs review", num(t.sync_blocked))}
 ${t.sync_kept_local || t.sync_kept_shared ? row("Kept shared version", num(t.sync_kept_shared)) + row("Used local version", num(t.sync_kept_local)) : ""}
 ${row("Interruptions", num(t.sync_failure))}${row("Recoveries", num(t.sync_recovery))}
 </section><section class="report-group"><h3>Location requests</h3>
 ${row("Saved", num(t.fix_saved))}${row("Failed", num(t.fix_failed))}${row("Set aside", num(t.fix_cancel))}
 </section><section class="report-group"><h3>App errors</h3>
 ${row("Messages shown", num(t.handled))}${row("Unexpected errors", (t.runtime || 0) + (t.rejection || 0))}
 <small>Only error counts are kept. Messages and stack traces stay out of the report.</small></section>`;
}
function counts({ current: { totals, days } }) {
  return `<details><summary>All counters</summary>${Object.entries(groups)
    .map(
      ([name, fields]) =>
        `<h3>${name}</h3>${Object.entries(fields)
          .map(([key, label]) => row(label, num(totals[key]), nDays(days[key])))
          .join("")}`,
    )
    .join("")}</details>`;
}
function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function showActivity() {
  const dialog = $("nav-menu");
  $("nav-title").textContent = "Activity report";
  $("menu-body").innerHTML =
    '<div id="activity-report" aria-live="polite"><p>Reading local counts…</p></div>';
  $("menu-back").focus({ preventScroll: true });
  dialog.scrollTop = 0;
  const target = $("activity-report");
  const data = await readActivity();
  if (!target.isConnected || !dialog.open) return;
  const today = careDay();
  let period = 28,
    tab = "Overview";
  const views = {
    Overview: overview,
    Features: features,
    Reliability: reliability,
  };
  function paint() {
    const report = summarize(data.rows, today, period);
    const buttons = (list, selected, field) =>
      `<div class="report-options">${list.map((k) => `<button data-${field}="${k}" aria-pressed="${selected === k}">${k}${field === "period" ? " days" : ""}</button>`).join("")}</div>`;
    const since = report.since
      ? "Since " + date(report.since)
      : "Waiting for activity";
    if (!data.enabled) {
      target.innerHTML =
        "<p>Counting is off. Turn it on in Navigation & usage.</p>";
      return;
    }
    target.innerHTML = `<div class="report-id"><small>${data.available ? "This phone" : "Memory only"}</small><small>${since}${report.since ? " (SF time)" : ""}</small></div>
   ${buttons([7, 28, 90], period, "period")}${buttons(Object.keys(views), tab, "report-tab")}
   ${views[tab](report)}
   ${counts(report)}
   <section class="report-group report-export">
   <h3>Export activity</h3><p>Export all retained days, up to ${retention}. Counts are grouped by day, app version and layout. No names, notes, search terms, photos or coordinates.</p>
   <div><button data-export="json">Save JSON</button><button data-export="csv">Save CSV</button>
   ${typeof navigator.share === "function" ? '<button data-export="share">Share report</button>' : ""}</div>
   <small id="export-state" role="status">Use JSON for a review with Codex or CSV for a spreadsheet.</small></section>`;
    dialog.scrollTop = 0;
  }
  paint();
  target.onclick = async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.period || b.dataset.reportTab) {
      if (b.dataset.period) period = Number(b.dataset.period);
      else tab = b.dataset.reportTab;
      paint();
      target
        .querySelector(
          b.dataset.period
            ? "[data-period][aria-pressed=true]"
            : "[data-report-tab][aria-pressed=true]",
        )
        .focus({ preventScroll: true });
      return;
    }
    if (!b.dataset.export) return;
    const msg = $("export-state"),
      format = b.dataset.export === "csv" ? "csv" : "json";
    try {
      const blob = new File(
        [activityExport(data.rows, today, format)],
        "winnie-activity-" + today + "." + format,
        { type: format === "json" ? "application/json" : "text/csv" },
      );
      const share = { files: [blob] };
      if (b.dataset.export === "share" && navigator.canShare?.(share)) {
        await navigator.share(share);
        msg.textContent = "Report shared.";
      } else {
        save(blob, blob.name);
        msg.textContent =
          b.dataset.export === "share"
            ? "Sharing is unavailable. Downloading JSON instead."
            : "Download requested.";
      }
    } catch (error) {
      msg.textContent =
        error.name === "AbortError"
          ? "Sharing canceled."
          : "Couldn’t save this report. Try another format.";
    }
  };
}
