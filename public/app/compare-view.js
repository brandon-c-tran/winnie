import { comparePeriods } from "../lifetime.js?v=4.40";
import { comparisonDefault } from "../routine-times.js?v=4.40";
import { compareClocks } from "./routine-view.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { openSources } from "./insight-source.js?v=4.40";
import { facts } from "./services.js?v=4.40";
import { $ } from "./format.js?v=4.40";
import { html } from "./ui.js?v=4.40";

let choice = null;
const monthName = (value) =>
  new Date(value + "-15T12:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const count = (n, label, many = label + "s") =>
  n + " " + (n === 1 ? label : many);
const entries = (n) => count(n, "entry", "entries");

function frequencies(periods, type) {
  const counts = [
    ...new Set(periods.flatMap((p) => [...p.frequencies.keys()])),
  ].sort((a, b) => a - b);
  const max = Math.max(
    1,
    ...periods.flatMap((p) =>
      [...p.frequencies.values()].map((g) => g.days.length),
    ),
  );
  const cell = (p, n) => {
    const days = p.frequencies.get(n)?.days.length || 0;
    if (!days) return '<span class="count-blank">—</span>';
    const text = count(days, "day");
    return `<button data-frequency="${n}" data-period="${p.month}"
      aria-label="${monthName(p.month)}, ${n} ${type} logs on ${text}">
      <span style="--size:${(days / max) * 100}%"></span>${text}${icon("right", "ic sm")}
    </button>`;
  };
  const rows = counts.map(
    (n) =>
      `<div class="count-row"><span>${count(n, "log")}</span>${periods.map((p) => cell(p, n)).join("")}</div>`,
  );
  return `<section class="compare-counts" style="--months:${periods.length}">
    <h4>How the days varied</h4>
    <p class="fine">Days grouped by the number of ${type} logs.${counts.includes(0) ? " A zero means only other care was logged." : ""}</p>
    <div class="count-row"><b>Per day</b>${periods.map((p) => `<b>${monthName(p.month)}</b>`).join("")}</div>
    ${rows.slice(0, 6).join("")}
    ${rows.length > 6 ? `<details><summary>Show higher counts</summary>${rows.slice(6).join("")}</details>` : ""}
  </section>`;
}

function report(result, type, periods, same) {
  const { a, b, comparable, change } = result;
  const title = !comparable
    ? "Descriptive totals only"
    : !change
      ? "Same daily median"
      : Math.abs(change) + (change > 0 ? " more" : " fewer") + " per care day";
  let reason = "";
  if (same) reason = "Choose a different month to compare this one.";
  else if (periods.length === 1)
    reason = "A second month of care logs will let you compare months.";
  else if (a.days < 14 || b.days < 14)
    reason = "Each month needs 14 days with recorded care.";
  else if (a.loggedDays < 5 || b.loggedDays < 5)
    reason = "Each month needs five days with a " + type + " log.";
  else if (Math.abs(a.days - b.days) > 5)
    reason = "The number of recorded care days differs by more than five.";
  else if (!comparable)
    reason = "The way care was recorded changed between these months.";
  const cards = periods
    .map(
      (p) => `<button data-life-month="${p.month}" data-month-type="${type}">
      <span>${monthName(p.month)}</span>
      <strong>${p.median ?? "—"}</strong>
      <small>${count(p.days, "care day")}</small>
      <b>${entries(p.count)} ${icon("right", "ic sm")}</b>
    </button>`,
    )
    .join("");
  return `<article class="compare-report" style="--record:var(--${type})">
    <h3>${title}</h3>
    ${reason ? `<p class="fine">${reason}</p>` : ""}
    <p class="compare-unit">Median ${type} logs per care day</p>
    <div class="comparison-values">${cards}</div>
    ${periods.length === 2 ? compareClocks(facts(), type, result) : ""}
    ${frequencies(periods, type)}
    <p class="fine">A care day has a synced pee, poop or meal on its original date. Missing days stay out of the median.</p>
  </article>`;
}
export function bindChanges() {
  const earlier = $("compare-a"),
    later = $("compare-b"),
    activity = $("compare-type");
  if (!earlier || !later) return;
  const months = [...earlier.options].map((o) => o.value);
  const opts =
    choice && months.includes(choice.a) && months.includes(choice.b)
      ? choice
      : comparisonDefault(facts(), months);
  earlier.disabled = later.disabled = months.length < 2;
  activity.disabled = !months.length;
  if (!months.length) {
    html(
      "compare-result",
      '<p class="fine">Save a pee, poop or meal to start a monthly history. A comparison needs records from two months.</p>',
    );
    return;
  }
  earlier.value = opts.a;
  later.value = opts.b;
  if (choice) activity.value = choice.type;
  function update() {
    if (earlier.value > later.value)
      [earlier.value, later.value] = [later.value, earlier.value];
    const type = activity.value;
    const a = earlier.value,
      b = later.value;
    choice = { a, b, type };
    const result = comparePeriods(facts(), a, b, type);
    const periods = a === b ? [result.a] : [result.a, result.b];
    html(
      "compare-result",
      report(result, type, periods, a === b && months.length > 1),
    );
    for (const button of $("compare-result").querySelectorAll(
      "[data-frequency]",
    )) {
      button.onclick = () => {
        const n = Number(button.dataset.frequency);
        const period = periods.find((p) => p.month === button.dataset.period);
        const group = period.frequencies.get(n);
        const title =
          count(group.days.length, "day") + " in " + monthName(period.month);
        openSources(
          title,
          n === 0
            ? "Other care logged on dates without a " + type + " log."
            : `Days with ${n} ${type} ${n === 1 ? "log" : "logs"} per day.`,
          group.ids,
        );
      };
    }
  }
  for (const select of [earlier, later, activity]) select.onchange = update;
  update();
}
