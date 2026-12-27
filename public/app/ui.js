// Toasts, the sheet (one <dialog>), error handling, and memoised HTML writes.
import { track } from "./activity.js?v=4.41";
import { icon } from "../icons.js?v=4.41";
import { $ } from "./format.js?v=4.41";
import { room, sync } from "./services.js?v=4.41";
import { state } from "./state.js?v=4.41";
import { createDraftStore } from "../draft-store.js?v=4.41";

// Once Today has scrolled past the room, a top confirmation would
// land across the next tile. Fall back to the usual bottom placement.
if ("IntersectionObserver" in window) {
  const roomVisibility = new IntersectionObserver(
    ([entry]) => $("toast").classList.toggle("over-room", entry.isIntersecting),
    { rootMargin: "-112px 0px 0px" },
  );
  roomVisibility.observe($("room-wrap"));
}

// Canvas exports do not inherit CSS. Use the same families as the page, even
// when a locally bundled font is unavailable on the first offline load.
export async function cardFonts() {
  const root = getComputedStyle(document.documentElement);
  const ui = root.getPropertyValue("--ui").trim() || "sans-serif";
  const display = root.getPropertyValue("--display").trim() || ui;
  const wordmark = root.getPropertyValue("--wordmark").trim() || display;
  await Promise.allSettled([
    document.fonts.load(`700 96px ${wordmark}`, "Winnie"),
    document.fonts.load(`700 84px ${display}`),
    document.fonts.load(`500 38px ${ui}`),
  ]);
  return { ui, display, wordmark };
}

let toastTimer;
export function toast(message, undo = null, actions = [], timeAction = null) {
  const { title, detail } = typeof message === "string" ? { title: message } : message;
  const text = $("toast-text");
  text.textContent = title;
  if (detail && !timeAction) {
    const line = document.createElement("span");
    line.className = "toast-detail";
    line.textContent = detail;
    text.append(line);
  }
  if (timeAction) {
    const button = document.createElement("button");
    button.className = "toast-time";
    button.setAttribute(
      "aria-label",
      timeAction.label + ", " + detail,
    );
    const time = document.createElement("span");
    time.textContent = detail;
    const label = document.createElement("b");
    label.textContent = title;
    button.append(label, time);
    button.onclick = () => {
      $("toast").hidden = true;
      state.lastUndo = null;
      safe(timeAction.run)();
    };
    text.replaceChildren(button);
  }
  $("toast").hidden = false;
  $("undo").hidden = !undo;
  state.lastUndo = undo;
  const box = $("toast-actions");
  box.replaceChildren(
    // An action is [label, run] or [label, run, iconName]; icon actions stay compact.
    ...actions.map(([label, fn, iconName]) => {
      const b = document.createElement("button");
      if (iconName) {
        b.innerHTML = icon(iconName, "ic sm");
        b.setAttribute("aria-label", label);
        b.className = "toast-icon";
      } else b.textContent = label;
      b.onclick = () => {
        $("toast").hidden = true;
        state.lastUndo = null;
        safe(fn)();
      };
      return b;
    }),
  );
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => {
      $("toast").hidden = true;
      state.lastUndo = null;
    },
    undo || actions.length ? 8000 : 5000,
  );
}
export function error(err) {
  track("handled");
  const box = $("form-error");
  if ($("dialog").open && box) box.textContent = err.message;
  else toast(err.message);
}
export function safe(fn) {
  return (...args) => {
    try {
      return Promise.resolve(fn(...args)).catch(error);
    } catch (err) {
      error(err);
    }
  };
}
let closingTimer = 0;
let draftKey = null,
  draftResume = null,
  draftDiscard = null,
  draftCapture = null,
  dirty = false;
const drafts = new Map();
const draftStore = createDraftStore();
let draftStorageFailed = false;
export const hasDialogDrafts = () => dirty || drafts.size > 0;
window.addEventListener("beforeunload", (event) => {
  if (draftStorageFailed && hasDialogDrafts()) {
    event.preventDefault();
    event.returnValue = "";
  }
});
export async function finishDraftWrites() {
  await draftStore.settled();
  if (draftStorageFailed && drafts.size)
    throw Error("Finish the open drafts first. This phone could not save them safely.");
}
export async function restoreDrafts() {
  const session = sync.session;
  if (!session) return;
  try {
    const rows = await draftStore.list(session.home, session.person);
    if (sync.session !== session) return;
    for (const saved of rows)
      if (!drafts.has(saved.key) && saved.key !== draftKey) drafts.set(saved.key, saved);
    renderDrafts();
  } catch {
    draftStorageFailed = true;
  }
}
export function persistDialogDraft() {
  if (!dirty || !draftKey || !draftCapture) return;
  const saved = {
    key: draftKey,
    home: sync.session.home,
    person: sync.session.person,
    title: $("dialog-title")?.textContent || "Unfinished entry",
    data: draftCapture(),
  };
  return draftStore.put(saved).catch(() => {
    draftStorageFailed = true;
    toast(
      "Draft is open, but could not be saved on this phone. Keep this page open.",
    );
  });
}
export function draftFields(form) {
  return Object.fromEntries(
    [...form.elements]
      .filter((el) => el.name && el.type !== "file")
      .map((el) => [el.name, el.value]),
  );
}
export function applyDraftFields(form, fields = {}) {
  for (const [name, value] of Object.entries(fields)) {
    const input = form.elements.namedItem(name);
    if (input && input.type !== "file") input.value = value;
  }
}
export function retainDialogDraft(
  key,
  onResume = () => {},
  onDiscard = () => {},
  capture = null,
) {
  draftKey = key;
  draftResume = onResume;
  draftDiscard = onDiscard;
  draftCapture = capture;
}
function renderDrafts() {
  let box = $("unfinished-drafts");
  if (!box) {
    box = document.createElement("section");
    box.id = "unfinished-drafts";
    box.setAttribute("aria-label", "Unfinished entries");
    $("routine-care").before(box);
  }
  box.replaceChildren();
  for (const [key, saved] of drafts) {
    if (saved.home !== sync.session?.home || saved.person !== sync.session?.person) continue;
    const row = document.createElement("div"),
      label = document.createElement("span"),
      resume = document.createElement("button"),
      discard = document.createElement("button");
    label.textContent = saved.title;
    resume.textContent = "Resume";
    resume.className = "text-button";
    resume.setAttribute("aria-label", "Resume " + saved.title.toLowerCase());
    resume.onclick = () => resumeDialogDraft(key);
    discard.textContent = "Discard";
    discard.className = "text-button";
    discard.setAttribute("aria-label", "Discard " + saved.title.toLowerCase());
    discard.onclick = () => {
      if (!confirm("Discard this unfinished draft?")) return;
      saved.discard?.();
      drafts.delete(key);
      void draftStore.remove(key, saved.person).catch(error);
      renderDrafts();
    };
    row.append(label, resume, discard);
    box.append(row);
  }
  box.hidden = !box.children.length;
}
export function markDialogDirty() {
  dirty = true;
  persistDialogDraft();
}
export function resumeDialogDraft(key) {
  const saved = drafts.get(key);
  if (!saved || saved.home !== sync.session?.home || saved.person !== sync.session?.person) return false;
  if (!saved.content) {
    drafts.delete(key);
    document.dispatchEvent(
      new CustomEvent("winnie:resume-draft", { detail: saved.data }),
    );
    dirty = true;
    renderDrafts();
    return true;
  }
  openDialog("");
  $("dialog-content").replaceChildren(saved.content);
  Object.assign(state, saved.state);
  retainDialogDraft(key, saved.resume, saved.discard, saved.capture);
  dirty = true;
  drafts.delete(key);
  renderDrafts();
  saved.resume();
  $("dialog-content").querySelector("input, textarea, button")?.focus();
  return true;
}
export function requestCloseDialog() {
  // Never dismiss an in-flight submission or photo preparation.
  const form = $("dialog-content").querySelector("form");
  if (
    form?.querySelector('[type="submit"]:disabled') &&
    (form.id !== "photo-composer" ||
      form.querySelector("input:disabled, textarea:disabled"))
  ) {
    toast("Wait for saving to finish.");
    return;
  }
  if (dirty && draftKey) {
    const title = $("dialog-title")?.textContent || "Unfinished entry";
    persistDialogDraft();
    const content = document.createDocumentFragment();
    content.append(...$("dialog-content").childNodes);
    drafts.set(draftKey, {
      home: sync.session.home,
      person: sync.session.person,
      content,
      title,
      resume: draftResume,
      discard: draftDiscard,
      capture: draftCapture,
      state: {
        formPhotos: state.formPhotos,
        formType: state.formType,
        detailId: state.detailId,
      },
    });
    draftKey = null;
    closeDialog();
    renderDrafts();
    toast("Draft kept on this phone. Reopen to continue.");
    return;
  }
  if (dirty && !confirm("Discard your unsaved changes?")) return;
  closeDialog();
}
// On an open iPhone Duo a sheet takes the page beside the one that was touched, so
// whatever opened it stays in view. Phones ignore the side and use the bottom sheet.
let lastPointerX = null;
document.addEventListener(
  "pointerdown",
  (event) => {
    lastPointerX = event.clientX;
  },
  { capture: true, passive: true },
);
document.addEventListener(
  "keydown",
  () => {
    lastPointerX = null;
  },
  { capture: true },
);
function sheetSide() {
  const box = document.activeElement?.getBoundingClientRect?.();
  const x = lastPointerX ?? (box?.width ? box.left + box.width / 2 : 0);
  return x > innerWidth / 2 ? "left" : "right";
}
// Put a read-only sheet aside while Replay is on top so View entry can
// use the same dialog. Keep its DOM and scroll position intact for Done.
export function suspendForReplay(trigger) {
  const d = $("dialog");
  if (!d.open || !trigger || !d.contains(trigger) || dirty || draftKey) return null;
  const from = sync.session, origin = state.dialogReturn, id = state.detailId;
  const scroll = d.scrollTop, side = d.dataset.side;
  const content = document.createDocumentFragment();
  content.append(...$("dialog-content").childNodes);
  d.close();
  state.detailId = null;
  return () => {
    if (d.open || from !== sync.session) return;
    openDialog("");
    d.dataset.side = side;
    $("dialog-content").replaceChildren(content);
    d.scrollTop = scroll;
    state.dialogReturn = origin;
    state.detailId = id;
  };
}
export function openDialog(html) {
  document.dispatchEvent(new Event("winnie:surface-change"));
  const d = $("dialog");
  clearTimeout(closingTimer);
  d.classList.remove("closing");
  if (!d.open) {
    state.dialogReturn = document.activeElement;
    d.dataset.side = sheetSide();
  }
  $("dialog-content").innerHTML = html;
  draftKey = null;
  draftResume = null;
  draftDiscard = null;
  draftCapture = null;
  dirty = false;
  state.detailId = null;
  state.quickPhoto = null;
  if (!d.open) {
    d.showModal();
    room?.pause(true);
  }
}
export function closeDialog() {
  if (draftKey) {
    drafts.delete(draftKey);
    void draftStore.remove(draftKey, sync.session?.person).catch(error);
  }
  draftKey = null;
  draftResume = null;
  draftDiscard = null;
  draftCapture = null;
  dirty = false;
  document.dispatchEvent(new Event("winnie:surface-change"));
  const d = $("dialog");
  if (d.open && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    d.classList.add("closing");
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => {
      d.classList.remove("closing");
      d.close();
    }, 150);
  } else d.close();
  room?.pause(false);
  state.detailId = null;
  state.quickPhoto = null;
  state.formPhotos = [];
  state.formType = null;
  renderDrafts();
}
$("dialog-close").onclick = requestCloseDialog;
$("dialog").addEventListener("input", markDialogDirty);
$("dialog").addEventListener("change", markDialogDirty);
$("dialog").addEventListener("close", () => {
  if ($("dialog").open || $("day-replay").open) return;
  room?.pause(false);
  // Native close is queued. Don't pull focus back if the next screen
  // has already selected its own control while the event was in flight.
  if (document.activeElement !== document.body && !$("dialog").contains(document.activeElement)) return;
  const target = state.dialogReturn;
  if (target?.isConnected) target.focus();
  else document.querySelector(`#${state.tab}-view h1, #story-view:not([hidden]) h1`)?.focus();
});
$("dialog").addEventListener("click", (ev) => {
  // Tapping the dimmed area above a sheet closes it.
  if (ev.target === $("dialog")) requestCloseDialog();
});
document.addEventListener("touchstart", () => {}, { passive: true });
$("dialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  requestCloseDialog();
});
$("toast-close").onclick = () => {
  $("toast").hidden = true;
};
$("undo").onclick = safe(async () => {
  const undo = state.lastUndo;
  if (!undo) return;
  state.lastUndo = null;
  $("undo").disabled = true;
  try {
    if ((await undo()) === false) return;
    track("undo");
    toast("Undone");
  } finally {
    $("undo").disabled = false;
  }
});
export const renderedHTML = new Map();
const paintedNodes = new WeakSet();
export function html(id, value) {
  const node = $(id);
  // Returning to a tab can create a fresh container with the same ID.
  if (!paintedNodes.has(node) || renderedHTML.get(id) !== value) {
    node.innerHTML = value;
    paintedNodes.add(node);
    renderedHTML.set(id, value);
  }
}
