import { icon, typeIcon, typeColor } from "./icons.js?v=4.40";
import { activities } from "./recent.js?v=4.40";
import { durationLabel, clockMinute } from "./insights.js?v=4.40";
import { activityDay } from "./lifetime.js?v=4.40";
import { labelDay, shortDateAt } from "./time-zone.js?v=4.40";
import { esc } from "./app/format.js?v=4.40";

const modeTitles = {
  time: "Time of day",
  days: "By day",
  both: "Pee + poop",
  duration: "Duration",
};
const short = (day) => shortDateAt(Date.parse(day + "T12:00Z"), "UTC");
const count = (n, word, many = word + "s") =>
  n.toLocaleString("en-US") + " " + (n === 1 ? word : many);
const entryCount = (n) => count(n, "entry", "entries");
const inDays = (n) => count(n, "day");
const minutes = (n) => (n > 0 && n < 0.5 ? "Under 1 min" : durationLabel(n));
const windowText = (start) =>
  clockMinute(start) + "–" + clockMinute(start + 120);
const roundTime = (minute) => clockMinute(Math.round(minute / 5) * 5);
const format = (n) => Number(n.toFixed(1)).toLocaleString("en-US");
const noun = {
  meal: "meal",
  walk: "walk",
  pee: "pee log",
  poop: "poop log",
  nights: "night log",
  grooming: "grooming log",
};

function headline(profile, d, mode) {
  const { topic, series, summary, all } = profile;
  const s = series[mode];
  const subject = noun[topic];
  if (mode === "duration") {
    if (topic === "nights") {
      if (d.night.enough)
        return [
          "Median night interval",
          minutes(s.median),
          `Bed around ${roundTime(d.night.bed.median)}, up around ${roundTime(d.night.wake.median)} across ${count(d.night.days, "night")}.`,
        ];
      return [
        "Completed night logs",
        entryCount(s.count),
        "A bedtime pattern needs five separate nights. Each bar shows a recorded interval.",
      ];
    }
    return [
      "Time on walks",
      minutes(summary.walks.duration),
      `${count(s.count, "timed walk")} on ${inDays(s.days)}. ${s.count >= 3 ? "Median duration was " + minutes(s.median) + "." : ""}`,
    ];
  }
  if (mode === "both") {
    const avg = (type) =>
      format(s.bins.reduce((n, g) => n + g[type], 0) / s.days);
    return [
      "Daily averages",
      `${avg("pee")} pee, ${avg("poop")} poop`,
      `Across ${inDays(s.days)} with at least one bathroom log.`,
    ];
  }
  if (mode === "time") {
    if (s.concentrated)
      return [
        "Most logged time",
        windowText(s.peak.start),
        `${s.peak.ids.length} of ${s.count} timed ${subject}s fell in this window (${Math.round((s.peak.ids.length / s.count) * 100)}%).`,
      ];
    const ties = s.bins.filter((bin) => bin.ids.length === s.peak.ids.length);
    if (s.enough && ties.length === 2 && s.peak.ids.length / s.count >= 0.3) {
      const [a, b] = ties.map((bin) => windowText(bin.start));
      return [
        "Two busiest times",
        `${a} and ${b}`,
        `Each window accounted for ${s.peak.ids.length} of ${s.count} timed ${subject}s across ${inDays(s.days)}.`,
      ];
    }
    if (s.gapEnough && d.potty[topic])
      return [
        "Between daytime logs",
        minutes(s.gap.median),
        `Median of ${count(s.gaps.length, "gap")} on days with repeated ${topic} logs.`,
      ];
    return [
      "In the log",
      count(s.count, "timed " + subject),
      s.enough
        ? `Across ${inDays(s.days)}. No single two-hour window stood out.`
        : `Across ${inDays(s.days)}. A timing pattern needs 10 logs on 5 days.`,
    ];
  }
  if (s.days >= 5 && topic !== "grooming" && topic !== "nights") {
    return [
      "Daily median",
      format(s.median) + " per day",
      `${count(s.count, subject)} on ${inDays(s.days)} with this activity.${s.previous ? " Previous " + d.days + " days had a median of " + format(s.previous.median) + "." : ""}`,
    ];
  }
  let subtitle = `Recorded on ${inDays(all.days)} in this period.`;
  if (topic === "grooming" && summary.grooming.length)
    subtitle =
      count(summary.grooming.length, "kind") +
      " of care across " +
      inDays(all.days) +
      ".";
  if ((topic === "walk" || topic === "nights") && !series.duration)
    subtitle =
      "No completed intervals with a usable start and end in this period.";
  return ["In the log", count(s.count, subject), subtitle];
}
function empty(profile, d) {
  const { latest, topic } = profile;
  const date = latest && labelDay(activityDay(latest));
  const action = profile.window
    ? `<button class="text-button" data-insight-days="${profile.window}">Show ${profile.window} days ${icon("right", "ic sm")}</button>`
    : `<button class="text-button" data-act="all-history">All entries ${icon("right", "ic sm")}</button>`;
  const copy = {
    meal: "Saved meals will show times and the foods you logged.",
    walk: "Start and finish a walk to see its duration here.",
    nights:
      "Completed night logs show bedtimes, wake times and the time between them.",
    grooming: "Grooming logs will show the last date for each kind of care.",
    pee: "Timed pee logs will show when breaks are recorded.",
    poop: "Timed poop logs will show when breaks are recorded.",
  };
  return `<article class="rhythm-answer recent-feature" style="--activity:${typeColor(profile.type)}">
    ${hero(profile, [
      "Last " + d.days + " days",
      "No " + noun[topic] + "s logged",
      latest ? "The most recent entry was on " + date + "." : copy[topic],
    ])}
    <div class="recent-empty">${latest ? `<button data-open="${esc(latest.id)}" class="text-button">Open latest log</button>` : ""}${action}</div>
  </article>`;
}
function hero({ type }, [context, metric, detail]) {
  return `<header class="recent-lead">
    <div><span>${icon(typeIcon(type), "ic sm")}</span>${esc(context)}</div>
    <h3>${esc(metric)}</h3>
    <p>${esc(detail)}</p>
  </header>`;
}
function chart(s, mode, d) {
  const before = s.previous?.bins.map((bin) => bin.ids.length) || [];
  const max = Math.max(1, ...s.bins.map((b) => b.value || 0), ...before);
  const label = mode === "duration" ? minutes(max) : max;
  const ratio = (value) => (((value || 0) / max) * 100).toFixed(3) + "%";
  const marks = s.bins.map((group, i) => {
    const bar =
      mode === "both"
        ? ["pee", "poop"]
            .filter((type) => group[type])
            .map(
              (type) =>
                `<i style="--height:${ratio(group[type])};--fill:var(--${type})"></i>`,
            )
            .join("")
        : `<i style="--height:${ratio(group.value)}"></i>`;
    const reference = before[i]
      ? `<b aria-hidden="true" style="--height:${ratio(before[i])}"></b>`
      : "";
    return `<span class="recent-bar">${group.value ? bar : ""}${reference}</span>`;
  });
  const ticks =
    mode === "time"
      ? ["12am", "6am", "Noon", "6pm", "12am"]
      : [short(d.start), short(s.bins[Math.floor(d.days / 2)].day), "Today"];
  return `<div class="recent-plot" data-density="${s.bins.length}">
    <div class="recent-scale" aria-hidden="true"><span>${label}</span><span>0</span></div>
    <div class="recent-bars" tabindex="0" role="slider" aria-label="Explore ${modeTitles[mode].toLowerCase()}" aria-valuemin="1" aria-valuemax="${s.bins.length}" aria-valuenow="1">
      ${marks.join("")}
    </div>
    <div class="recent-axis" aria-hidden="true">${ticks.map((t) => `<span>${t}</span>`).join("")}</div>
  </div>`;
}
export function recentChart(profile, d, mode = profile.defaultMode) {
  if (!profile.rows.length) return empty(profile, d);
  const s = profile.series[mode];
  const modes = Object.keys(profile.series);
  const tabs =
    modes.length > 1
      ? `<div class="recent-modes" role="group" aria-label="Chart">
    ${modes.map((key) => `<button data-chart-mode="${key}" aria-pressed="${mode === key}">${modeTitles[key]}</button>`).join("")}
    </div>`
      : "";
  const unit =
    mode === "duration"
      ? "Longest interval by start date"
      : mode === "time"
        ? "Timed logs by two-hour window"
        : mode === "both"
          ? `<span><i style="--c:var(--pee)"></i>Pee</span><span><i style="--c:var(--poop)"></i>Poop</span>`
          : "Entries by day";
  return `<article class="rhythm-answer recent-feature" style="--activity:${typeColor(profile.type)}" data-mode="${mode}" aria-label="${activities[profile.topic]}">
    ${hero(profile, headline(profile, d, mode))}
    ${tabs}
    <div class="recent-context"><span>${unit}</span>
      <button class="text-button" data-evidence="series">${entryCount(s.count)} ${icon("right", "ic sm")}</button></div>
    ${chart(s, mode, d)}
    <div class="recent-selection">
      <button id="recent-back" aria-label="Previous interval">${icon("left", "ic sm")}</button>
      <button id="recent-open" data-evidence="selected" aria-live="polite"></button>
      <button id="recent-forward" aria-label="Next interval">${icon("right", "ic sm")}</button>
    </div>
    <button id="recent-compare" type="button" data-evidence="previous" hidden></button>
  </article>`;
}
export function selectionText(mode, series, index) {
  const group = series.bins[index];
  const heading =
    mode === "time" ? windowText(group.start) : labelDay(group.day);
  const n = group.ids.length;
  const detail = !n
    ? "No logs"
    : mode === "both"
      ? `${group.pee || "–"} pee, ${group.poop || "–"} poop`
      : mode === "duration"
        ? minutes(group.value) + (n > 1 ? " longest" : "")
        : mode === "time"
          ? count(n, "log") + " (" + Math.round((n / series.count) * 100) + "%)"
          : entryCount(n);
  return { heading, detail };
}
