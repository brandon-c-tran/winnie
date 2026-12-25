// Playing is opt-in. Inspecting any part of a story leaves it paused,
// including when a sheet or replay takes focus.
import { $ } from "./format.js?v=4.40";
import { icon } from "../icons.js?v=4.40";
import { state } from "./state.js?v=4.40";

const play = $("annual-play");
const story = $("wrap-story");
const progress = $("wrap-progress");
const duration = 10000;
let timer;
function available() {
  return (
    state.tab === "wrapped" &&
    !document.hidden &&
    !document.querySelector("dialog[open]") &&
    !play.hidden
  );
}
function playback(playing) {
  const text = playing ? "Pause" : "Play";
  play.setAttribute("aria-label", text + " Wrapped");
  play.innerHTML = icon(playing ? "pause" : "play", "ic sm") + text;
  progress.classList.toggle("playing", playing);
}
export function stopPlayback() {
  if (timer === undefined) return;
  clearTimeout(timer);
  timer = undefined;
  playback(false);
}
export function toTop() {
  if (state.tab !== "wrapped") return;
  $("year-stage").scrollTop = 0;
  if (getComputedStyle($("wrapped-view")).display !== "grid")
    window.scrollTo(0, 0);
}

export function bindYearPlayer(turn, atEnd) {
  progress.style.setProperty("--duration", duration + "ms");
  function advance() {
    if (!available() || atEnd()) return stopPlayback();
    turn(1, true);
    if (atEnd()) stopPlayback();
    else timer = setTimeout(advance, duration);
  }
  play.onclick = () => {
    if (timer !== undefined) return stopPlayback();
    if (!available()) return;
    if (atEnd()) turn(1);
    toTop();
    playback(true);
    timer = setTimeout(advance, duration);
  };
  $("chapter-continue").onclick = () => {
    if (atEnd()) $("annual-card").click();
    else {
      turn(1);
      $("wrapped").querySelector("h2").focus({ preventScroll: true });
    }
  };
  $("wrap-prev").onclick = () => turn(-1);
  $("wrap-next").onclick = () => turn(1);
  for (const type of ["click", "input", "pointerdown", "focusin"])
    $("wrapped-view").addEventListener(
      type,
      (e) => {
        if (!play.contains(e.target)) stopPlayback();
      },
      true,
    );
  document.addEventListener("winnie:surface-change", stopPlayback);
  document.addEventListener("visibilitychange", stopPlayback);
  window.addEventListener("pagehide", stopPlayback);
  document.addEventListener("keydown", (e) => {
    if (
      !available() ||
      e.defaultPrevented ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.target.closest("input,select,textarea,[contenteditable]")
    )
      return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    turn(e.key === "ArrowRight" ? 1 : -1);
  });
  let drag;
  story.addEventListener("pointerdown", (e) => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.target.closest(
        "button,summary,select,input,a,.wrap-calendar,.wrap-line,.year-walk-chart",
      )
    ) {
      drag = null;
      return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  story.addEventListener("pointercancel", () => {
    drag = null;
  });
  story.addEventListener("pointerup", (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag = null;
    if (
      Math.abs(dx) >= 54 &&
      Math.abs(dx) > Math.abs(dy) * 1.6 &&
      !$("wrap-next").hidden &&
      !window.getSelection()?.toString()
    )
      turn(dx < 0 ? 1 : -1);
  });
}
