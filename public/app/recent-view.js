import { clocks, labelDay } from "../time-zone.js?v=4.40";
import { activities } from "../recent.js?v=4.40";
import { recentChart, selectionText } from "../recent-chart.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { $, esc } from "./format.js?v=4.40";
import { openSources } from "./insight-source.js?v=4.40";
import { html } from "./ui.js?v=4.40";

const choices = new Map();
const entryCount = (n) => n + (n === 1 ? " entry" : " entries");
const key = (profile, d) => [clocks.zone, profile.topic, d.days].join("/");
export function chartMode(profile, d) {
  const mode = choices.get(key(profile, d))?.mode;
  return profile.series[mode] ? mode : profile.defaultMode;
}
function sources(id, profile, d, selected, mode, quality) {
  const { topic, series, summary } = profile;
  const name = activities[topic];
  if (id === "previous") {
    const previous = series[mode].previous,
      bin = previous.bins[selected];
    const { heading } = selectionText(mode, previous, selected);
    const period = labelDay(d.previousStart) + " – " + labelDay(d.previousEnd);
    return openSources(
      name + ", " + heading,
      entryCount(bin.ids.length) + " from " + period + ".",
      bin.ids,
    );
  }
  if (id === "selected") {
    const bin = series[mode].bins[selected];
    const { heading } = selectionText(mode, series[mode], selected);
    const title = (mode === "both" ? "Pee + poop" : name) + ", " + heading;
    return openSources(title, entryCount(bin.ids.length) + ".", bin.ids);
  }
  if (id === "series") {
    const label = mode === "both" ? "Pee + poop" : name;
    const ids = series[mode].ids;
    return openSources(label, entryCount(ids.length) + " in the chart.", ids);
  }
  if (id.startsWith("group-")) {
    const item = (topic === "meal" ? summary.foods : summary.grooming)[
      Number(id.slice(6))
    ];
    return openSources(
      item.label,
      entryCount(item.rows.length) + " in the last " + d.days + " days.",
      item.rows.map((r) => r.id),
    );
  }
  if (id.startsWith("quality-")) {
    const item = quality[Number(id.slice(8))];
    return openSources(
      item.food,
      "Meals paired with the next poop when it had a quality tag.",
      item.pairs,
    );
  }
  if (id === "walks")
    return openSources(
      "Timed walks",
      "Completed walks, newest first.",
      summary.walks.rows.map((row) => row.id),
    );
  if (id === "gaps") {
    const gaps = d.potty[topic].gaps;
    return openSources(
      "Between " + topic + " logs",
      "Consecutive logs on the same day from 6am to 10pm.",
      gaps.map((g) => ({ ids: [g.before, g.after], gap: g.minutes })),
    );
  }
  if (id === "meals")
    return openSources(
      "Meals followed by a poop",
      d.afterMeals.pairs.length +
        " matched pairs from " +
        d.afterMeals.meals +
        " meals with a full four-hour window.",
      d.afterMeals.pairs.map((p) => ({
        ids: [p.meal, p.poop],
        gap: p.minutes,
      })),
    );
  const night = {
    "early-nights": d.oldNight,
    "past-nights": d.pastNight,
    nights: d.night,
  }[id];
  if (night)
    return openSources(
      "Recorded nights",
      "Completed intervals from this period.",
      night.ids,
    );
}

export function bindRecent(profile, d, quality, changeDays) {
  const outer = $("story-items").querySelector(".recent-insights");
  const id = key(profile, d);
  const saved = choices.get(id) || {};
  let mode = chartMode(profile, d);
  let current;
  outer.onclick = (ev) => {
    const button = ev.target.closest("button");
    if (!button) return;
    const { insightDays, chartMode, evidence } = button.dataset;
    if (insightDays) return changeDays(Number(insightDays));
    if (chartMode && mode !== chartMode) {
      mode = chartMode;
      html("recent-chart", recentChart(profile, d, mode));
      bindChart();
      outer
        .querySelector('[data-chart-mode][aria-pressed="true"]')
        .focus({ preventScroll: true });
    }
    if (evidence) sources(evidence, profile, d, current, mode, quality);
  };
  if (!profile.rows.length) return;
  function bindChart() {
    const series = profile.series[mode],
      bins = series.bins;
    const chart = outer.querySelector(".recent-bars");
    const center = $("recent-open");
    const comparison = $("recent-compare");
    const last = bins.length - 1;
    const position = (b) => (mode === "time" ? b.start : b.day);
    function select(i) {
      const n = Math.min(last, Math.max(0, i));
      const group = bins[n];
      current = n;
      saved[mode] = position(group);
      saved.mode = mode;
      choices.set(id, saved);
      chart.querySelector(".chosen")?.classList.remove("chosen");
      chart.children[n].classList.add("chosen");
      const { heading, detail } = selectionText(mode, series, n);
      chart.setAttribute("aria-valuenow", String(n + 1));
      let reading = heading + ", " + detail;
      $("recent-back").disabled = n === 0;
      $("recent-forward").disabled = n === last;
      center.disabled = !group.ids.length;
      center.innerHTML = `<span>${esc(heading)}</span><strong>${esc(detail)}</strong>${center.disabled ? "" : icon("right", "ic sm")}`;
      const old = series.previous;
      comparison.hidden = !old;
      if (old) {
        const prev = old.bins[n].ids.length;
        const when =
          mode === "time"
            ? `Previous ${d.days} days`
            : `${d.days} days earlier`;
        const value =
          mode === "time"
            ? `${prev} of ${old.count} (${Math.round((prev / old.count) * 100)}%)`
            : labelDay(old.bins[n].day) +
              ", " +
              (prev ? entryCount(prev) : "No logs");
        comparison.disabled = !prev;
        comparison.innerHTML = `<span>${esc(when)}</span><strong>${esc(value)}</strong>${prev ? icon("right", "ic sm") : ""}`;
        reading += ", " + when + ", " + value;
      }
      chart.setAttribute("aria-valuetext", reading);
    }
    const initial = bins.findIndex((b) => position(b) === saved[mode]);
    const suggested =
      mode === "time"
        ? bins.findIndex((b) => b.start === series.peak.start)
        : bins.findLastIndex((b) => b.ids.length);
    select(initial >= 0 ? initial : suggested);
    const move = (step) => select(current + step);
    $("recent-back").onclick = () => move(-1);
    $("recent-forward").onclick = () => move(1);
    chart.onkeydown = (ev) => {
      const slot = {
        Home: 0,
        End: last,
        ArrowLeft: current - 1,
        ArrowRight: current + 1,
        ArrowDown: current - 1,
        ArrowUp: current + 1,
      }[ev.key];
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        center.click();
      } else if (slot !== undefined) {
        ev.preventDefault();
        select(slot);
      }
    };
    function seek(ev) {
      const box = chart.getBoundingClientRect();
      const n = Math.floor(((ev.clientX - box.left) / box.width) * bins.length);
      if (n !== current) select(n);
    }
    chart.onpointerdown = (ev) => {
      if (!ev.isPrimary || ev.button !== 0) return;
      chart.setPointerCapture(ev.pointerId);
      seek(ev);
    };
    chart.onpointermove = (ev) => {
      if (chart.hasPointerCapture(ev.pointerId)) seek(ev);
    };
  }
  bindChart();
}
