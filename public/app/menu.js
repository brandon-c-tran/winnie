import {
  createNavigationStore,
  shortcuts,
  sharedLogging,
  suggestedShortcut,
  usageCounts,
} from "../navigation.js?v=4.40";
import { activityProfile, activityScreen, track } from "./activity.js?v=4.40";
import { showActivity } from "./activity-view.js?v=4.40";
import { careDay } from "../care-plans.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { $ } from "./format.js?v=4.40";
import { facts, room, sync } from "./services.js?v=4.40";
import { settings } from "./settings.js?v=4.40";

const tools = {
  plans: ["Plans", "plans", "meal", "Reminders, calendar and supplies"],
  insights: [
    "Insights",
    "history",
    "sleep",
    "Patterns, comparisons and Wrapped",
  ],
  photos: ["Photos", "photos", "photo"],
  timeline: ["Timeline", "heart", "care"],
  places: ["Places", "trip", "walk"],
  logbook: ["Logbook", "book", "pee"],
  settings: [
    "Settings",
    "person",
    "groom",
    "Devices, notifications and backups",
  ],
  navigation: [
    "Navigation & usage",
    "menu",
    "pee",
    "See recent use and pin a shortcut",
  ],
};
const dialog = $("nav-menu");
let session,
  store,
  preferences,
  current = "today";

function update(change) {
  preferences = store.update(careDay(), change);
  activityProfile(session, preferences.enabled, preferences.available);
  const { pin } = preferences,
    button = $("shortcut-tab");
  if (button.dataset.shortcut !== (pin || "")) {
    button.dataset.shortcut = pin || "";
    button.hidden = !pin;
    button.innerHTML = pin
      ? `<span class="tab-ic">${icon(tools[pin][1])}</span>${tools[pin][0]}`
      : "";
    $("tabbar").style.setProperty("--tab-count", pin ? "4" : "3");
  }
  const selected =
    current === "today"
      ? "today"
      : pin === current
        ? "shortcut"
        : ["plans", "insights"].includes(current)
          ? "menu"
          : "logbook";
  for (const tab of $("tabbar").children) {
    if (tab.id === selected + "-tab") tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
}

export function syncNavigation() {
  if (session === sync.session) return;
  session = sync.session;
  if (dialog.open) dialog.close();
  if (!session) {
    activityProfile(null, false);
    store = preferences = null;
    return;
  }
  let storage;
  try {
    storage = localStorage;
  } catch {
    /* Navigation also works with browser storage blocked. */
  }
  store = createNavigationStore(storage, session);
  update();
}
export function opened(view, section) {
  syncNavigation();
  if (!store) return;
  const destination =
    section === "calendar" && view === "history"
      ? "plans"
      : view === "history"
        ? section === "lifetime"
          ? "timeline"
          : "logbook"
        : view === "photos"
          ? section === "memories"
            ? "timeline"
            : section === "places"
              ? "places"
              : "photos"
          : view;
  // Wrapped opens inside the current destination. Leave the tab highlighted
  // and keep annual browsing out of the shortcut suggestion counts.
  if (destination === "wrapped") {
    activityScreen(destination);
    track("open_wrapped");
    return;
  }
  current = destination;
  activityScreen(destination);
  update({ open: destination });
  track("open_" + destination);
  if (section === "calendar" && view === "history") track("calendar");
}

function square(key) {
  const [, glyph, color] = tools[key];
  return `<span class="menu-square" style="--c:var(--${color})">${icon(glyph)}</span>`;
}
function home() {
  $("nav-title").textContent = "Menu";
  $("menu-back").hidden = true;
  $("menu-body").innerHTML = ["plans", "insights", "settings", "navigation"]
    .map((key) => {
      const [title, , , subtitle] = tools[key];
      return `<button data-menu-page="${key}">${square(key)}<span><b>${title}</b><small>${subtitle}</small></span>${icon("right", "ic sm")}</button>`;
    })
    .join("");
  dialog.scrollTop = 0;
}
const dayCount = (n) => `${n} ${n === 1 ? "day" : "days"}`;
function usage(focusSelector) {
  $("nav-title").textContent = "Navigation & usage";
  $("menu-back").hidden = false;
  const { pin, enabled, available } = preferences;
  const counts = usageCounts(preferences);
  const suggestion = suggestedShortcut(counts);
  const since = enabled
    ? new Date(preferences.since + "T12:00Z").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";
  const log = sharedLogging(facts(), Date.now());
  const share = log.care ? Math.round((log.core * 100) / log.care) : 0;
  const rows = ["logbook", ...shortcuts]
    .map((key) => {
      const fixed = key === "logbook",
        active = pin === key;
      const name = tools[key][0];
      return `<div class="nav-use-row">${square(key)}
      <span><b>${name}</b>${enabled ? `<small>${dayCount(counts[key])}</small>` : ""}</span>
      ${fixed ? "<small>Always shown</small>" : `<button data-pin-page="${key}" aria-pressed="${active}" aria-label="Pin ${name}">${active ? "Unpin" : "Pin"}</button>`}
    </div>`;
    })
    .join("");
  $("menu-body").innerHTML = `
    <section class="nav-household">
      <h3 class="context-heading">Shared log <small>Last 28 days</small></h3>
      ${
        log.care
          ? `<p>Care logged on <b>${dayCount(log.days)}</b>. Pee, poop and meals made up <b>${log.core} of ${log.care}</b> entries.</p>
      <div class="nav-ratio" aria-hidden="true"><i style="width:${share}%"></i></div>`
          : "<p>No new manual care entries.</p>"
      }
      <small>Counts both of you. Excludes photo moments and imports.</small>
    </section>
    ${enabled ? `<button id="activity-open">${square("insights")}<span><b>Activity report</b><small>Usage, reliability and exports</small></span>${icon("right", "ic sm")}</button>` : ""}
    <section class="nav-choices">
      <h3>This phone</h3>
      <p>${suggestion && !pin ? `You opened ${tools[suggestion][0]} on ${dayCount(counts[suggestion])}. Pin it for one-tap access.` : "Pin one extra shortcut. Today and Logbook stay in place."}</p>
      ${enabled ? `<p>Days opened since ${since}, up to 28 days.</p>` : ""}
      ${rows}
      <p>${!available ? "Storage unavailable. Changes only last until you reload." : enabled ? "Daily usage and reliability counts stay on this phone for up to 180 days. Turning off counting clears them and keeps your pin." : "Counting is off. Your pin is still available."}</p>
      <button id="count-opens" class="text-button">${enabled ? "Turn off and clear activity" : "Count app activity"}</button>
    </section>`;
  if (focusSelector)
    dialog.querySelector(focusSelector)?.focus({ preventScroll: true });
  else {
    dialog.scrollTop = 0;
    $("menu-back").focus({ preventScroll: true });
  }
}

export function bindMenu(navigate) {
  $("menu-tab").onclick = () => {
    update();
    home();
    dialog.showModal();
    room.pause(true);
  };
  $("shortcut-tab").onclick = () => {
    if (preferences.pin) navigate(preferences.pin);
  };
  $("menu-close").onclick = () => dialog.close();
  $("menu-back").onclick = () => {
    if ($("activity-report")) return usage("#activity-open");
    home();
    dialog.querySelector('[data-menu-page="navigation"]').focus();
  };
  dialog.addEventListener("close", () => {
    if (!$("dialog").open && !$("day-replay").open) room.pause(false);
  });
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) return dialog.close();
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.id === "activity-open") return void showActivity();
    if (b.id === "count-opens") {
      update({ enabled: !preferences.enabled });
      return usage("#count-opens");
    }
    const { menuPage, pinPage } = b.dataset;
    if (pinPage) {
      update({ pin: preferences.pin === pinPage ? null : pinPage });
      return usage(`[data-pin-page="${pinPage}"]`);
    }
    if (!menuPage) return;
    if (menuPage === "navigation") return usage();
    dialog.close();
    if (menuPage === "settings") {
      track("open_settings");
      settings();
    } else navigate(menuPage);
  });
}
