import { sharedStatus } from "../sync-status.js?v=4.41";
// Today: the room's state, the log buttons, Also today, the day strip, and partner greetings.
import { mealShortcut, syncMealShortcut } from "./meal.js?v=4.41";
import { cameraOnPoop, tileMark } from "./camera-option.js?v=4.41";
import { careStates, careDay, advanceDay } from "../care-plans.js?v=4.41";
import { fridgeState, onFridge } from "../fridge-model.js?v=4.41";
import {
  latestCare,
  elapsed,
  openTimer,
  overdue,
  dayWindow,
} from "../care-state.js?v=4.41";
import { icon, typeIcon, typeColor } from "../icons.js?v=4.41";
import { getTimes } from "../vendor/suncalc.js";
import { weatherKind } from "../room.js?v=4.41";
import {
  cachedWeather,
  refreshWeather,
  weatherWords,
} from "./weather.js?v=4.41";
import { onThisDayToday, recentTrophies } from "./memories-view.js?v=4.41";
import {
  recentMealGaps,
  durationLabel,
  localParts,
} from "../insights.js?v=4.41";
import { care, facts, fridge, room, sync } from "./services.js?v=4.41";
import { setTab, showPhotos, daySelection } from "./nav.js?v=4.41";
import { pantryHTML } from "./pantry-view.js?v=4.41";
import { QUALITY } from "../pantry.js?v=4.41";
import { finishTimer, log } from "./logging.js?v=4.41";
import { $, TYPES, face, clock, esc, person, when, careClock } from "./format.js?v=4.41";
import { html, renderedHTML, toast } from "./ui.js?v=4.41";
import { detail, entry, eventLabel, hydratePhotos } from "./entries.js?v=4.41";
import { legacyDiff } from "./settings.js?v=4.41";
import { renderLastTimes, renderStory } from "./library.js?v=4.41";
import { state } from "./state.js?v=4.41";
import { ROUTINE, lastRoutine } from "../routine.js?v=4.41";
import { suppliesHTML } from "./supplies-view.js?v=4.41";
import { trainingHTML } from "./trainer.js?v=4.41";
import { openGraduation } from "./room-memory-view.js?v=4.41";
import { openCloset } from "./room-closet.js?v=4.41";
import { chooseRoom, roomChoice } from "./room-design.js?v=4.41";
import { track } from "./activity.js?v=4.41";
import { activityDay } from "../lifetime.js?v=4.41";
import { weekOf } from "../replay.js?v=4.41";
import { refreshReplay } from "./replay.js?v=4.41";
import { renderWrapped } from "./wrapped.js?v=4.41";
import { timingComparison } from "../wrapped.js?v=4.41";
import { refreshCards } from "./activity.js?v=4.41";
import { renderNearby } from "./nearby.js?v=4.41";
import { syncNavigation } from "./menu.js?v=4.41";
import { updateRecap } from "./recap.js?v=4.41";
import { careStamp, hasClock } from "../care-context.js?v=4.41";

import { clocks, PACIFIC, shortDateAt, timeAt, viewDay as dayKey, zoneTag } from "../time-zone.js?v=4.41";
import { renderClocks, syncClocks } from "./clocks.js?v=4.41";
const weekDay = new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:"UTC"});
const wallClock = minute => `${Math.floor(minute/60)%12||12}:${String(minute%60).padStart(2,"0")} ${minute>=720?"PM":"AM"}`;
let shownWeather = 0;
let roomReady = false,
  wallKey = null;
export function roomObject(what) {
  if (what === "lights") {
    room.setLights(!room.lights);
    try {
      localStorage.setItem("winnie:room-lights", room.lights ? "on" : "off");
    } catch {
      /* Lighting still works without persistence. */
    }
    return renderRoomLights();
  }
  const events = facts();
  if (what === "winnie") return room.react("pat");
  if (what === "fetch") {
    if (room.resting) return toast("Winnie’s sleeping. Save the game for later.");
    if (room.outside) return toast("Winnie’s out for a walk.");
    if (room.playing) return;
    track("fetch_play");
    return room.react("fetch");
  }
  if (what === "fridge") return fridge.edit();
  if (what === "calendar") return setTab("plans");
  if (what === "photo") return fridge.photoPicker();
  if (what === "bowl") return log("meal");
  if (what === "bed" || what === "door") {
    const kind = what === "bed" ? "sleep" : "walk";
    const current = openTimer(events, kind);
    return current ? finishTimer(kind, current.id) : log(kind);
  }
  if (what === "window") {
    const t = getTimes(new Date(), 37.7749, -122.4194),
      w = cachedWeather(),
      words = weatherWords(weatherKind(w), w);
    toast(
      `San Francisco\n${words ? words + "\n" : ""}Sunrise at ${timeAt(t.sunrise, PACIFIC)} PT\nSunset at ${timeAt(t.sunset, PACIFIC)} PT`,
    );
  }
  if (what === "toy") return room.react("toy");
  if (what === "ribbon") return openGraduation();
  if (what === "closet") return openCloset();
  if (what === "design") return chooseRoom();
  if (what === "shelf") return showPhotos("memories");
}
function renderRoomLights() {
  const button = $("room-lights");
  button.setAttribute("aria-pressed", String(room.lights));
  button.title = room.lights ? "Turn room lights off" : "Turn room lights on";
}
function updateWall(profile) {
  const p = fridgeState(profile).photo,
    key = p ? p.photoId : "default";
  if (key === wallKey) return;
  wallKey = key;
  const img = new Image();
  img.onload = () => {
    if (wallKey === key) room.setPhoto(img);
    if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
  };
  if (p)
    sync
      .photo(p.photoId)
      .then((blob) => (img.src = URL.createObjectURL(blob)))
      .catch(() => (img.src = "/photos/winnie-wall.jpg"));
  else img.src = "/photos/winnie-wall.jpg";
}
const dueToday = (view) =>
  careStates(view.profile, view.events).some(
    (s) => !s.paused && s.due && s.due <= careDay(),
  );
// A short greeting in the upper corner leaves Winnie and the tiles clear.
// Keep a visible greeting accurate if the partner fixes or undoes a log.
let dialogueTimer = 0;
function greetPartner(theirs, events, now) {
  const box = $("partner-box");
  if (document.hidden || state.tab !== "today" || theirs.length > 1) {
    box.hidden = true;
    return;
  }
  if (!theirs.length && box.hidden) return;
  const row = theirs[0] || events.find((e) => e.id === box.dataset.event);
  if (!row || row.time > now) {
    box.hidden = true;
    return;
  }
  const who = row.loggedBy;
  const label = row.type === "meal" && row.foods?.length
    ? "Logged " + row.foods.join(" + ") + " for Winnie"
    : "Logged " + eventLabel(row).toLowerCase();
  const stamp = careStamp(row, now, !!clocks.other);
  html(
    "partner-box",
    `<img class="dlg-face" src="/photos/${who}-pixel.png" alt="">
    <b>${esc(person(who))}</b><span class="dlg-clock">${esc(stamp)}</span>
    <span class="dlg-text">${esc(label)}</span>`,
  );
  box.setAttribute(
    "aria-label",
    `${person(who)}: ${label}. ${stamp}. Open entry`,
  );
  if (!theirs.length) return;
  room.react(row.type === "meal" ? "partnerMeal" : "partner");
  box.hidden = false;
  box.dataset.event = row.id;
  box.onclick = () => {
    box.hidden = true;
    detail(row.id);
  };
  clearTimeout(dialogueTimer);
  dialogueTimer = setTimeout(() => (box.hidden = true), 7000);
}
// After a poop, one tap records how it was. Shown for 30 minutes, until tagged.
function renderQuality(poop) {
  const show =
    poop &&
    Date.now() - poop.time < 30 * 60000 &&
    !QUALITY.some((q) => poop.tags?.includes(q));
  $("poop-quality").hidden = !show;
  if (!show) return;
  html(
    "poop-quality",
    `<span class="sq" style="--c:var(--poop)">${icon("poop", "ic sm")}</span><span class="q-label">${clock(poop.time)}</span><span class="seg">${QUALITY.map((q) => `<button class="px btn" data-quality="${q}" data-id="${esc(poop.id)}">${q[0].toUpperCase() + q.slice(1)}</button>`).join("")}</span>`,
  );
}
let insightCache = { key: "", data: null };
function poopHint(events, {meal,poop}, now) {
  if (!meal || (poop && poop.time > meal.time) || now - meal.time > 6 * 3600000)
    return "";
  const key = clocks.zone + Math.floor(now / 60000);
  if (insightCache.key !== key || insightCache.source !== events)
    insightCache = { key, source: events, data: recentMealGaps(events, now) };
  const a = insightCache.data;
  if (!a.enough || !a.representative) return "";
  return `<span class="hint">After meals, often ${durationLabel(a.low)} to ${durationLabel(a.high)} later</span>`;
}
document.addEventListener("winnie:meal-option", () => render());
let expiryTimer;
export function renderSyncStatus() {
  clearTimeout(expiryTimer);
  if (!sync.session) return;
  syncMealShortcut();
  const { flag, summary, expires } = sharedStatus(sync);
  $("sync-chip").dataset.s = flag;
  const status = $("sync-status");
  status.textContent = summary;
  const offline = flag === "offline" && summary !== "Offline";
  if (offline) {
    const label = document.createElement("small");
    label.textContent = "Offline";
    status.prepend(label);
  }
  $("sync-chip").setAttribute(
    "aria-label",
    (offline ? "Offline. " : "Sync status: ") + summary + ". Open sync details",
  );
  if (expires) {
    expiryTimer = setTimeout(
      () => sync.dispatchEvent(new Event("status")),
      Math.max(1, expires - Date.now() + 1),
    );
  }
}
export function render() {
  const paired = !!sync.session;
  $("connect").hidden = paired;
  $("experience").hidden = !paired;
  $("tabbar").hidden = !paired;
  if (paired) syncClocks(sync.session);
  syncNavigation();
  if (!paired) { updateRecap(null, [], Date.now()); return; }
  const view = sync.view(),
    events = facts(),
    pending = sync.data.queue.length,
    errors = sync.data.queue.filter((q) => q.error),
    oldCount = legacyDiff().length;
  const me = person(sync.session.person);
  $("person-name").innerHTML =
    face(sync.session.person, "hud-portrait") || esc(me[0]);
  $("settings").setAttribute("aria-label", `Settings. This phone is ${me}'s`);
  renderSyncStatus();
  $("pending-banner").hidden = !oldCount;
  if (oldCount)
    $("pending-banner").innerHTML =
      `${oldCount} older ${oldCount === 1 ? "entry" : "entries"} from this phone to review. <button data-act="review">Review</button>`;
  const now = Date.now();
  renderClocks(now);
  const timers = [
    openTimer(events, "walk", now),
    openTimer(events, "sleep", now),
  ]
    .filter(Boolean)
    .sort((a, b) => b.time - a.time);
  const running = timers.find((e) => !overdue(e, now));
  if (state.tab === "today") renderToday(events, timers, running, now);
  refreshReplay(events);
  renderWrapped(events, now, state.tab, state.filter);
  updateWall(view.profile);
  room.set(
    {
      epoch: now,
      room: roomChoice(),
      outfit: view.profile.roomOutfit || "bandanna",
      sleep: running && running.type !== "walk" ? running.type : null,
      walk: running?.type === "walk",
      notes: fridgeState(view.profile).notes.filter((n) => onFridge(n)).length,
      pending,
      error: errors.length > 0,
      due: dueToday(view),
      weather: cachedWeather(),
      trophies: Math.min(3, recentTrophies()),
    },
    { instant: !roomReady },
  );
  roomReady = true;
  renderRoomLights();
  refreshWeather().then((w) => {
    if (w && w.at !== shownWeather) {
      shownWeather = w.at;
      room.set({ weather: w });
    }
  });
  greetPartner(updateRecap(sync.session, events, now), events, now);
  hydratePhotos();
  if (state.tab === "plans") {
    html("supplies", suppliesHTML());
    html("training-visits", trainingHTML());
    html("pantry", pantryHTML());
    care.render();
  }
  if (["history", "insights"].includes(state.tab)) {
    renderLastTimes(events);
    renderStory();
  }
  if (state.tab === "photos") renderStory();
  refreshCards();
}
function timerRow(run, now) {
  const walk = run.type === "walk";
  const name = walk ? "Walk" : run.type === "nap" ? "Nap" : "Sleep";
  const stale = overdue(run, now);
  const action = stale
    ? `data-correct-timer="${esc(run.id)}"`
    : `data-act="${walk ? "finish-walk" : "end-sleep"}" data-timer="${esc(run.id)}"`;
  const elapsedTime = durationLabel(
    Math.max(1, Math.floor((now - run.time) / 60000)),
  );
  return `<div class="timer-row">
    <span class="sq run-ic" style="--c:${typeColor(run.type)}">${icon(typeIcon(run.type), "ic sm")}</span>
    <span class="grow"><b>${stale ? "Unfinished " + name.toLowerCase() + " entry" : name + " timer running"}</b>
      <span class="timer-detail">${stale ? "Started " + when(run.time) : elapsedTime}${run.loggedBy ? `<span>Started by ${esc(person(run.loggedBy))}</span>` : ""}</span></span>
    <button class="px btn" ${action}>${stale ? "Correct time" : walk ? "Finish walk" : "End " + name.toLowerCase()}</button>
  </div>`;
}

// A sync or minute change can land between pointerdown and click. Keep
// the actual six controls mounted, including their focus and hold targets.
function actionRow(id, value) {
  if (renderedHTML.get(id) === value) return;
  const row = $(id);
  if (!row.children.length) return html(id, value);
  const template = document.createElement("template");
  template.innerHTML = value;
  const next = Array.from(template.content.children);
  const key = (b) => b.dataset.log || b.dataset.act;
  if (
    row.children.length !== next.length ||
    next.some((b, i) => key(b) !== key(row.children[i]))
  )
    return html(id, value);
  next.forEach((button, i) => {
    const target = row.children[i];
    if (target.isEqualNode(button)) return;
    target.className = button.className;
    for (const attr of ["aria-label", "aria-description"]) {
      if (button.hasAttribute(attr))
        target.setAttribute(attr, button.getAttribute(attr));
      else target.removeAttribute(attr);
    }
    target.replaceChildren(...button.childNodes);
  });
  renderedHTML.set(id, value);
}
// Keep the log controls anchored as the room, status and timers resize.
// A nested size container here can leave WebKit in the previous orientation.
const historyBox = $("console-history");
// Changing the number of visible buttons can resize the observed grid
// during a fold. Apply only the last measurement on the next paint.
let historyFrame;
const historySize = new ResizeObserver(([entry]) => {
  cancelAnimationFrame(historyFrame);
  const capacity = Math.min(4, Math.floor(entry.contentRect.height / 46));
  if (Number(historyBox.dataset.rows) === capacity) return;
  historyFrame = requestAnimationFrame(() => {
    historyBox.dataset.rows = String(capacity);
  });
});
historySize.observe(historyBox);
function consoleHistory(events, now, shown) {
  const today = dayKey(now),
    rows = [];
  for (const e of events) {
    if (e.time > now || !Number.isFinite(e.time)) continue;
    if (dayKey(e.time) !== today && !overnight(e, now)) break;
    if (
      shown.includes(e.id) ||
      !hasClock(e) ||
      !["pee", "poop", "meal"].includes(e.type)
    )
      continue;
    const actor = person(e.loggedBy);
    const food = e.type === "meal" && e.foods?.join(" + ");
    rows.push(`<button data-open="${esc(e.id)}" aria-haspopup="dialog" style="--c:${typeColor(e.type)}">
      <span class="status-icon">${icon(typeIcon(e.type), "ic sm")}</span>
      <span class="console-label">${food ? `<span class="sr-only">Meal </span>${esc(food)}` : esc(eventLabel(e))}</span>
      <span class="console-person">${actor ? `<span class="sr-only">logged by </span>${esc(actor)}` : ""}</span>
      <span class="console-clock">${careClock(e, now, !!clocks.other)}</span>${icon("right", "ic sm")}
    </button>`);
    if (rows.length === 4) break;
  }
  html("console-history", rows.join(""));
}
function recordedAge(e, now, short = false) {
  if (!hasClock(e)) return "Time unknown";
  const age = elapsed(e.time, now);
  if (e.time_precision !== "approx") return age;
  if (age === "Just now") return "Just now";
  return (short ? "≈" : "About ") + age;
}
// At breakfast a calendar date alone hides the last evening's actual
// clock time. Pair a recent clock with an explicit day across midnight.
function overnight(e, now) {
  return (
    hasClock(e) &&
    now - e.time < 86400000 &&
    dayKey(e.time) === advanceDay(dayKey(now), -1, "day")
  );
}
function tileAge(e, now) {
  if (overnight(e, now)) return "Yesterday";
  if (hasClock(e) && dayKey(e.time) === dayKey(now))
    return elapsed(e.time, now);
  return recordedAge(e, now, true);
}
function tileClock(e, now) {
  if (!e) return "None yet";
  if (dayKey(e.time) !== dayKey(now) && !overnight(e, now))
    return shortDateAt(e.time);
  if (!hasClock(e)) return "Today";
  return (e.time_precision === "approx" ? "≈" : "") + timeAt(e.time);
}
function tileTime(className, value) {
  if (!value.startsWith("≈"))
    return `<span class="${className}">${esc(value)}</span>`;
  return `<span class="${className} approximate" role="img" aria-label="About ${esc(value.slice(1))}">${esc(value)}</span>`;
}
function renderToday(events, timers, running, now) {
  const last = events.find(
    (e) => e.time <= now && !["nap", "slumber", "walk"].includes(e.type),
  );
  renderNearby(events, timers.length ? null : last, now);
  const typical = !timers.length && timingComparison(events,last,now);
  const comparison = typical ?
    `<small class="timing-comparison">Median first ${typical.period} ${last.type} at <b>${wallClock(typical.minute)}${clocks.other ? " "+zoneTag(clocks.zone) : ""}</b> over ${typical.count} days</small>` : "";
  const shortcut = timers.length ? "" : mealShortcut(now);
  const compact = shortcut && last ? `<span class="status-compact" aria-hidden="true">
    <strong>${esc(eventLabel(last))}</strong>
    <span class="status-age">${esc(recordedAge(last, now, true))}</span>
    ${person(last.loggedBy) ? `<span class="status-by"><span>Logged by </span>${esc(person(last.loggedBy))}</span>` : ""}
  </span>`:"";
  const status = last
    ? `<button class="status-entry" data-open="${esc(last.id)}">
        <span class="status-icon" style="--c:${typeColor(last.type)}">${icon(typeIcon(last.type, last.careTitle), "ic sm")}</span>
        <span class="status-last"><strong>${esc(eventLabel(last))}</strong> ${recordedAge(last, now).toLowerCase()}${last.loggedBy ? `, logged by ${esc(person(last.loggedBy))}` : ""}.${comparison}</span>${compact}
        ${icon("right", "ic sm")}
      </button>`
    : "<span>No care logged yet</span>";
  $("room-status").classList.toggle("running", !!timers.length);
  html(
    "room-status",
    timers.length ? timers.map((e) => timerRow(e, now)).join("") : status + shortcut,
  );
  syncMealShortcut();
  $("room").setAttribute(
    "aria-label",
    running
      ? `${running.type === "walk" ? "Walk" : "Sleep"} timer started ${clock(running.time)}`
      : "Winnie’s room",
  );
  consoleHistory(events,now,timers.length?timers.map(e=>e.id):[last?.id]);
  const latest = latestCare(events, now);
  const tile = (type) => {
    const l = latest[type],
      tm = tileClock(l,now),
      accessible = l ? careStamp(l,now,!!clocks.other) : tm,
      meta = l ? tileAge(l,now) : "",
      logged = l && state.flashEntry === l.id;
    // Visible words and values stay in the button's spoken name for
    // voice control. Describe the full timestamp even on a compact tile.
    const camera = type === "poop" && cameraOnPoop();
    return `<button class="px tile${logged ? " logged" : ""}" style="--c:var(--${type})" data-log="${type}" aria-description="Last ${esc(accessible)}${l?.loggedBy ? ` by ${esc(person(l.loggedBy))}` : ""}${l?.pending ? ", not sent" : ""}"><span class="top">${icon(type)}<span class="nm">${TYPES[type][1]}</span><span class="act">${logged ? "Logged" : tileMark(type)}</span>${camera ? '<span class="sr-only">Log and open camera</span>' : ""}</span>${tileTime("tm", tm)}<span class="tile-footer">${l?.loggedBy ? face(l.loggedBy, "tile-face") : ""}<span><span class="meta">${meta}</span>${l?.pending ? '<span class="pending-dot">Not sent</span>' : ""}${l?.loggedBy ? `<span class="tile-person">${esc(person(l.loggedBy))}</span>` : ""}</span></span>${type === "poop" ? poopHint(events, latest, now) : ""}</button>`;
  };
  actionRow("care-actions", tile("pee") + tile("poop"));
  renderQuality(latest.poop);
  const meal = latest.meal;
  const mealTime = tileClock(meal,now);
  const food = meal?.foods?.join(" + ");
  const servedBy = person(meal?.loggedBy);
  const prior = overnight(meal, now);
  const mealAgo = meal && !prior ? tileAge(meal,now).replace(/(\d+h) \d+m ago$/, "$1 ago") : "";
  const mealContext = prior
    ? `Yesterday${meal.pending ? "<br>Not sent" : ""}`
    : esc(meal?.pending ? "Not sent" : mealAgo);
  const mealInfo = meal ? [careStamp(meal,now,!!clocks.other), food, recordedAge(meal,now), servedBy, meal.pending ? "Not sent" : ""].filter(Boolean) : [];
  actionRow(
    "log-row",
    [
      `<button class="px chip meal-chip" style="--c:var(--meal)" data-log="meal"${mealInfo.length ? ` aria-description="${esc(mealInfo.join(", "))}"` : ""}>
        <span class="meal-head">${icon("meal")}Meal<span class="act">+ Log</span></span>
        ${tileTime("meal-time", mealTime)}
        ${meal ? `<span class="meal-details${prior ? " previous-meal" : ""}">${face(meal.loggedBy,"tile-face")}<span>
          ${food ? `<strong>${esc(food)}</strong>` : ""}
          <span class="meal-byline">${servedBy ? `<span class="meal-person">${esc(servedBy)}</span>` : ""}<span>${mealContext}</span></span>
        </span></span>` : ""}
      </button>`,
      `<button class="px chip" style="--c:var(--photo)" data-act="photo">${icon("photo")}Photo</button>`,
      `<button class="px chip" data-act="earlier">${icon("earlier")}Earlier</button>`,
      `<button class="px chip" data-act="more">${icon("more")}More</button>`,
    ].join(""),
  );
  renderAlso(events);
  html(
    "routine-care",
    `<div class="card-head"><h2 id="routine-title">Care</h2><button class="text-button" data-care-action="new">Set reminder</button></div><div class="routine-list">${ROUTINE.map(
      ([title, glyph]) => {
        const last = lastRoutine(events, title),
          days = last
            ? Math.round(
                (Date.parse(dayKey(now) + "T12:00Z") -
                  Date.parse(dayKey(last.time) + "T12:00Z")) /
                  86400000,
              )
            : null,
          age =
            days === null
              ? "Not logged yet"
              : days === 0
                ? "Today"
                : days === 1
                  ? "Yesterday"
                  : `${days} days ago`;
        return `<div class="routine-row">${icon(glyph, "ic sm")}<div class="routine-copy"><b>${title}</b>${last ? `<button class="routine-last" data-open="${esc(last.id)}" aria-label="Last ${title.toLowerCase()}: ${age}">${age}</button>` : `<span class="muted">${age}</span>`}</div><button class="routine-done" data-groom="${title}" aria-label="Done. Record ${title.toLowerCase()}">Done</button></div>`;
      },
    ).join("")}</div>`,
  );
  fridge.render();
  onThisDayToday(events);
  renderDay(events);
}
function renderAlso(events) {
  const key = dayKey(Date.now());
  let dismissed = false;
  try {
    dismissed = localStorage.getItem("winnie:also-done") === key;
  } catch {}
  const show = localParts(Date.now()).minute >= 17 * 60 && !dismissed;
  $("also-today").hidden = !show;
  if (!show) return;
  const today = events.filter(
    (e) => e.time <= Date.now() && activityDay(e) === key,
  );
  const items = [
    ["medication", "Meds", "pill"],
    ["enrichment", "Training", "star"],
  ];
  html(
    "also-today",
    `<div class="card-head"><h2 id="also-title">Also today</h2><button class="text-button small" data-act="also-done">Nothing else</button></div><div class="chips">${items
      .map(([type, t, i]) => {
        const did = today.some(
          (e) =>
            e.type === type &&
            (type !== "grooming" ||
              (e.careTitle || "").toLowerCase() === t.toLowerCase()),
        );
        return `<button class="px" data-also="${type}" data-title="${t}" aria-pressed="${did}">${icon(did ? "check" : i, "ic sm")}${t}</button>`;
      })
      .join("")}</div>`,
  );
}
function renderDay(events) {
  const now = Date.now(),
    today = dayKey(now),
    key = daySelection(today),
    isToday = key === today,
    mid = new Date(key + "T12:00");
  $("day-reset").hidden = isToday;
  $("day-title").textContent = isToday
    ? "Today"
    : mid.toLocaleDateString([], { weekday: "long" });
  $("day-label").textContent = mid.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
  $("day-next").disabled = isToday;
  $("day-picker-text").textContent = "Pick day";
  const { start, end, percent, marks } = dayWindow(key);
  const pct = (t) => percent(t).toFixed(2);
  const SPAN = ["nap", "slumber", "walk", "outing"];
  const day = events.filter(
    (e) => e.time <= now && (hasClock(e) ? e.time >= start && e.time < end : activityDay(e) === key),
  );
  const spans = events.filter(
    (e) =>
      SPAN.includes(e.type) &&
      e.time < end &&
      e.time <= now &&
      (e.end_time ?? now) > start &&
      (e.end_time ?? now) > e.time &&
      !(e.end_time == null && (e.historical || overdue(e, now))),
  );
  const allToday = isToday
    ? day
    : events.filter((e) => e.time <= now && activityDay(e) === today);
  const counts = ["pee", "poop", "meal"].map((type) => {
    const count = allToday.filter((e) => e.type === type).length;
    return `<span class="day-count"><span style="--c:${typeColor(type)}">${icon(type, "ic sm")}</span>${count}<span class="sr-only"> ${TYPES[type][1]}</span></span>`;
  });
  html(
    "day-jump",
    `<strong>Today’s log</strong>${counts.join("")}${icon("right", "ic sm")}`,
  );
  const week = weekOf(key, today, events, now);
  $("play-day").dataset.day = today;
  $("play-day").setAttribute("aria-label", allToday.length ? "Replay today" : "Replay latest recorded day");
  $("replay-selected").hidden = !week.some(d => d.day === key && d.count);
  html("day-week", week.map(({day, count}) => {
    const date = new Date(day + "T12:00Z");
    const label = weekDay.format(date);
    return `<button data-week-date="${day}" aria-pressed="${key===day}" aria-description="${day}, ${count} ${count===1?"entry":"entries"}"><span>${label}</span> <b>${date.getUTCDate()}</b>${count?'<i></i>':''}</button>`;
  }).join(""));
  let strip = '<div class="lane">';
  for (const e of spans) {
    const stop = e.end_time ?? Math.min(now, end);
    strip += `<span class="span" style="--c:${typeColor(e.type)};left:${pct(e.time)}%;width:${Math.max(0.8, pct(stop) - pct(e.time))}%"></span>`;
  }
  for (const e of day)
    if (
      !SPAN.includes(e.type) &&
      !["date", "day", "unknown", "interval"].includes(e.time_precision)
    )
      strip += `<span class="tick" style="--c:${typeColor(e.type)};left:${pct(e.time)}%"></span>`;
  if (isToday) strip += `<span class="now" style="left:${pct(now)}%"></span>`;
  strip += `</div><div class="hrs" aria-hidden="true">${[
    "12a",
    "6a",
    "12p",
    "6p",
    "12a",
  ]
    .map((label, i) => `<span style="left:${marks[i]}%">${label}</span>`)
    .join("")}</div>`;
  html("day-strip", strip);
  const count = (t) => day.filter((e) => e.type === t).length;
  $("day-strip").setAttribute("role", "img");
  $("day-strip").setAttribute(
    "aria-label",
    `${day.length} ${day.length === 1 ? "entry" : "entries"} across the day`,
  );
  $("day-summary").innerHTML = ["pee", "poop", "meal"]
    .map(
      (type) =>
        `<span><strong>${count(type)}</strong> ${type === "meal" && count(type) !== 1 ? "meals" : type}</span>`,
    )
    .join("");
  html(
    "timeline",
    day.length
      ? day.map((event) => entry(event, { photoRecord: true, today: true })).join("")
      : `<div class="empty"><p>Nothing logged ${isToday ? "yet today" : "this day"}.</p></div>`,
  );
}
