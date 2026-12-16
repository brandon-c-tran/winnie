// Choosing to open a camera applies only to this caregiver on this device.
// Never prompt on startup, on the other phone, or on a link to an entry.
import { icon } from "../icons.js?v=4.36";
import { sync } from "./services.js?v=4.36";

function optionKey() {
  const { home, person } = sync.session;
  return "winnie:poop-camera:" + JSON.stringify([home, person]);
}
export function cameraOnPoop() {
  try {
    return !!sync.session && localStorage.getItem(optionKey()) === "on";
  } catch {
    return false;
  }
}
export function setCameraOnPoop(enable) {
  localStorage.setItem(optionKey(), enable ? "on" : "off");
  const button = document.getElementById("poop-camera");
  if (!button) return;
  button.setAttribute("aria-checked", String(enable));
  button.querySelector(".choice").textContent = enable ? "On" : "Off";
}
export function cameraOption() {
  const on = cameraOnPoop();
  return `<button type="button" class="logging-option" id="poop-camera" data-act="poop-camera" role="switch" aria-checked="${on}" aria-label="Open camera on Poop" aria-describedby="camera-description">
    ${icon("photo", "ic sm")}
    <span>Open camera on Poop</span><span class="choice">${on ? "On" : "Off"}</span>
  </button>
  <p class="fine" id="camera-description">Tap Poop to log and open the camera on this phone. If you cancel, the log stays and you can undo it.</p>`;
}
export function tileMark(type) {
  return type === "poop" && cameraOnPoop() ? icon("photo", "ic sm") : "+ Log";
}
