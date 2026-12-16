import { rooms, roomName } from "../room-art.js?v=4.37";
import { icon } from "../icons.js?v=4.37";
import { $ } from "./format.js?v=4.37";
import { sync, room } from "./services.js?v=4.37";
import { closeDialog, openDialog, toast } from "./ui.js?v=4.37";
import { track } from "./activity.js?v=4.37";

// Per person on this device. Both caregivers still see the shared outfit,
// wall photo, notes, clocks and timers.
const key = (person) => "winnie:room:" + person;
let owner, current;
export function roomChoice() {
  const person = sync.session?.person;
  if (person !== owner || !current) {
    owner = person;
    try {
      current = roomName(localStorage.getItem(key(person)));
    } catch {
      current = "home";
    }
  }
  return current;
}

export function chooseRoom() {
  const initial = roomChoice(),
    person = owner;
  let theme = initial,
    when = "now";
  const match = () => rooms.find((r) => r.id === theme);
  track("room_preview");
  openDialog(`<section class="room-design">
    <h2 id="dialog-title">Winnie’s room</h2>
    <div class="room-render"><canvas id="room-sample" role="img"></canvas></div>
    <div class="room-lighting" role="group" aria-label="Preview lighting">
      ${[
        ["now", "Now", "earlier"],
        ["day", "Day", "sun"],
        ["night", "Night", "moon"],
      ]
        .map(
          ([id, label, glyph]) =>
            `<button data-light="${id}">${icon(glyph, "ic sm")}${label}</button>`,
        )
        .join("")}
    </div>
    <div class="room-options"><div class="room-choices" role="group" aria-label="Room style">
      ${rooms
        .map(
          ({ id, name, colors }) => `<button data-scene="${id}">
        <i aria-hidden="true">${colors.map((color) => `<i style="background:${color}"></i>`).join("")}</i>
        <strong>${name}</strong>${icon("check", "ic sm")}</button>`,
        )
        .join("")}
    </div>
    <p class="fine">Room style stays on this device. His outfit and wall photo are shared.</p></div>
    <button class="primary" id="room-apply"></button>
  </section>`);
  const root = document.querySelector(".room-design");
  const canvas = $("room-sample");
  const preview = room.preview(canvas);
  const apply = $("room-apply");
  const lighting = root.querySelectorAll("[data-light]");
  const scenes = root.querySelectorAll("[data-scene]");
  function draw() {
    for (const b of lighting)
      b.setAttribute("aria-pressed", String(b.dataset.light === when));
    for (const b of scenes)
      b.setAttribute("aria-pressed", String(b.dataset.scene === theme));
    canvas.setAttribute("aria-label", match().name + " room preview");
    preview(theme, when);
    apply.textContent = theme === initial ? "Done" : "Use " + match().name;
  }
  for (const b of lighting)
    b.onclick = () => {
      when = b.dataset.light;
      draw();
    };
  for (const b of scenes)
    b.onclick = () => {
      theme = b.dataset.scene;
      draw();
    };
  apply.onclick = () => {
    if (person !== sync.session?.person || theme === initial)
      return closeDialog();
    current = theme;
    let stored = true;
    try {
      localStorage.setItem(key(person), theme);
    } catch {
      stored = false;
    }
    track("room_change");
    room.set({ room: theme });
    closeDialog();
    if (!stored) toast("Your room will reset when you reload.");
  };
  $("dialog").scrollTop = 0;
  draw();
}
