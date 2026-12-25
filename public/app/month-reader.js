import { icon, typeColor, typeIcon } from "../icons.js?v=4.40";
import { durationLabel } from "../insights.js?v=4.40";
import { $, esc } from "./format.js?v=4.40";
import { openSources } from "./insight-source.js?v=4.40";

const stamp = (month, style = "short") =>
  new Date(month + "-15T12:00Z").toLocaleDateString("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  });
const num = (n) => Number(n.toFixed(1)).toLocaleString("en-US");
const format = (profile, value) =>
  value == null
    ? "—"
    : profile.duration
      ? value > 0 && value < 0.5
        ? "<1 min"
        : durationLabel(value)
      : num(value);
const counts = (n, one) => n + " " + one + (n === 1 ? "" : "s");
const color = (type) => (type === "photos" ? "var(--photo)" : typeColor(type));
const glyph = (type) =>
  icon(type === "photos" ? "photos" : typeIcon(type), "ic sm");

function monthPlot(profile) {
  const { points, ceiling, types } = profile;
  const last = points.length - 1;
  const marks = points.map(({ era, values }, i) => {
    const boundary = i > 0 && era !== points[i - 1].era;
    const same =
      values.length === 2 &&
      values[0].value != null &&
      values[0].value === values[1].value;
    return `<span class="month-column${boundary ? " era-change" : ""}${same ? " same" : ""}">${values
      .map(({ value, sample }, k) =>
        value == null
          ? ""
          : `<i style="--dot:${color(types[k])};bottom:${(value / ceiling) * 100}%" class="${sample < 5 ? "sparse" : ""} ${k ? "second" : ""}"></i>`,
      )
      .join("")}</span>`;
  });
  return `<div class="month-graph">
    <div class="recent-scale" aria-hidden="true"><span>${esc(format(profile, ceiling))}</span><span>0</span></div>
    <div class="month-points" aria-label="Explore months" tabindex="0" role="slider"
      aria-valuemin="1" aria-valuemax="${points.length}" aria-valuenow="1">${marks.join("")}</div>
    <div class="recent-axis" aria-hidden="true"><span>${stamp(points[0].month)}</span>
    ${last > 4 ? `<span>${stamp(points[Math.floor(last / 2)].month)}</span>` : ""}
    ${last ? `<span>${stamp(points[last].month)}</span>` : ""}</div>
  </div>`;
}
export function monthReader(profile, selected) {
  const { points, types, labels, unit } = profile;
  const available = points.some((p) => p.values.some((v) => v.value != null));
  const options = points.map(
    (p) =>
      `<option value="${p.month}" ${p.month === selected ? "selected" : ""}>${stamp(p.month, "long")}</option>`,
  );
  return `<section class="month-report" aria-label="Monthly history">
    <div class="month-nav">
      <button id="month-before" aria-label="Previous month">${icon("left", "ic sm")}</button>
      <select id="insight-month" aria-label="Explore month">${options.join("")}</select>
      <button id="month-after" aria-label="Next month">${icon("right", "ic sm")}</button>
    </div>
    <p class="month-unit">${unit}</p>
    <div id="month-values" aria-live="polite">${types
      .map(
        (t, k) =>
          `<button data-month-value="${k}" style="--swatch:${color(t)}">
        <span>${glyph(t)}${labels[k]}</span><strong></strong><small></small>
      </button>`,
      )
      .join("")}</div>
    ${
      available
        ? monthPlot(profile) +
          `<p class="month-foot">${types.length === 2 ? "Split squares have matching values. " : ""}Hollow marks show fewer than five ${profile.duration ? "intervals" : profile.topic === "memories" ? "photos" : "days"}. Dashed lines mark changes in logging habits.</p>`
        : `<p class="month-foot">No qualifying ${profile.duration ? "intervals" : "logs"} in this period. Months without records stay blank.</p>`
    }
  </section>`;
}
export function bindMonths(profile, change) {
  const { points, labels, topic, types } = profile;
  const months = $("insight-month");
  const chart = document.querySelector(".month-points");
  const buttons = [...$("month-values").querySelectorAll("button")];
  const last = points.length - 1;
  function select(i) {
    const n = Math.min(last, Math.max(0, i));
    const point = points[n];
    months.selectedIndex = n;
    $("month-before").disabled = !n;
    $("month-after").disabled = n === last;
    const name = stamp(point.month, "long");
    const lines = [name];
    buttons.forEach((button, k) => {
      const v = point.values[k];
      const value = format(profile, v.value);
      const quantity =
        v.value == null
          ? "No logs"
          : counts(
              v.sample,
              profile.duration
                ? types[k] === "walk"
                  ? "walk"
                  : "night log"
                : topic === "memories"
                  ? "photo"
                  : "day",
            );
      const caption =
        v.value === null
          ? quantity
          : topic === "memories"
            ? counts(v.ids.length, "photo log")
            : quantity;
      button.querySelector("strong").textContent = value;
      button.querySelector("small").textContent =
        caption + (v.ids.length ? " ↗" : "");
      button.disabled = !v.ids.length;
      lines.push(`${labels[k]} ${value}, ${caption}`);
      button.onclick = () =>
        openSources(
          labels[k] + " in " + name,
          topic === "memories"
            ? "Original entries for the selected photos."
            : "Entries grouped by their recorded dates.",
          v.ids,
        );
    });
    if (chart) {
      chart.querySelector(".chosen")?.classList.remove("chosen");
      chart.children[n].classList.add("chosen");
      chart.setAttribute("aria-valuenow", String(n + 1));
      chart.setAttribute("aria-valuetext", lines.join(". "));
    }
    change(point.month);
  }
  $("month-before").onclick = () => select(months.selectedIndex - 1);
  $("month-after").onclick = () => select(months.selectedIndex + 1);
  months.onchange = () => select(months.selectedIndex);
  if (chart) {
    chart.onkeydown = (ev) => {
      const n = months.selectedIndex;
      const target = {
        Home: 0,
        End: last,
        ArrowRight: n + 1,
        ArrowLeft: n - 1,
        ArrowUp: n + 1,
        ArrowDown: n - 1,
      }[ev.key];
      if (target === undefined) return;
      ev.preventDefault();
      select(target);
    };
    const seek = (ev) => {
      const rect = chart.getBoundingClientRect();
      const n = Math.floor(
        ((ev.clientX - rect.left) / rect.width) * points.length,
      );
      if (n !== months.selectedIndex) select(n);
    };
    chart.onpointerdown = (ev) => {
      if (!ev.isPrimary || ev.button !== 0) return;
      chart.setPointerCapture(ev.pointerId);
      seek(ev);
    };
    chart.onpointermove = (ev) => {
      if (chart.hasPointerCapture(ev.pointerId)) seek(ev);
    };
  }
  select(months.selectedIndex);
  return (month) => select(points.findIndex((p) => p.month === month));
}
