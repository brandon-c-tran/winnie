// 30 frames per second. Anchors use the 64px walk, jump, bow and happy
// cells common to all three outfits. Coordinates are in room pixels.
const clamp = (t) => Math.min(1, Math.max(0, t));
const arc = (t) => 4 * t * (1 - t);
const ease = (t) => t * t * (3 - 2 * t);
const glide = (a, b, t) => a + (b - a) * t;
export const playLength = 131;
export const toyRest = { x: 25, y: 94 };
export function fetchFrame(frame, start, home) {
  const f = Math.max(0, frame);
  // Catch just short of the bed. Keep the toy outside the door hit area.
  const width = home * 2 + 64,
    leap = width - 116;
  const bounce = leap + 39;
  const running = (x, face) => ({
    x,
    face,
    pose: f % 6 < 3 ? "walkA" : "walkB",
    bob: [0, -1, -1, 0, -1, -1][f % 6],
  });
  let dog,
    toy = toyRest;
  if (f < 7) dog = { x: start, face: -1, pose: "tilt" };
  else if (f < 16) dog = { x: start, face: -1, pose: "bow" };
  else if (f < 34) {
    const to = leap - 23;
    const backstep = to < start && start - to < 24;
    const x = glide(start, to, ease(clamp((f - 16) / (backstep ? 7 : 16))));
    dog =
      Math.abs(to - start) < 8 || (backstep && f >= 23) || f >= 31
        ? { x, face: 1, pose: "bow" }
        : running(x, to < start ? -1 : 1);
  } else if (f < 48) {
    const t = (f - 34) / 14;
    dog = {
      x: glide(leap - 23, leap + 15, 1 - (1 - t) ** 2),
      face: 1,
      pose: "jump",
      bob: -Math.round(10 * arc(t)),
    };
  } else if (f < 53) dog = { x: leap + 16, face: 1, pose: "happy" };
  else if (f < 57) dog = { x: leap + 16, face: -1, pose: "happy" };
  else if (f < 90) {
    const t = (f - 57) / 33;
    dog = running(glide(leap + 16, 13, 0.5 * t + 0.5 * ease(t)), -1);
  } else if (f < 96) dog = { x: 13, face: -1, pose: "bow" };
  else if (f < 102) dog = { x: 13, face: -1, pose: "happy" };
  else if (f < 125) dog = running(glide(13, home, ease((f - 102) / 23)), 1);
  else dog = { x: home, face: 1, pose: "wag" };
  dog.x = Math.round(dog.x);
  dog.bob ??= 0;
  if (f >= 6 && f < 31) {
    const t = (f - 6) / 25;
    toy = {
      x: glide(toyRest.x, bounce, t),
      y: 94 - 59 * arc(t),
      tilt: Math.sign(2 * t - 1),
    };
  } else if (f >= 31 && f < 42) {
    const t = (f - 31) / 20;
    toy = {
      x: glide(bounce, leap + 54, (f - 31) / 11),
      y: 94 - 31 * arc(t),
      tilt: t < 0.4 ? -1 : 0,
    };
  } else if (f >= 42 && f < 93) {
    const [x, y] =
      dog.pose === "jump"
        ? [46, 74]
        : dog.pose === "happy"
          ? [42, 77]
          : dog.pose === "bow"
            ? [52, 92]
            : [52, 77];
    toy = {
      x: dog.x + (dog.face === 1 ? x : 64 - x),
      y: y + dog.bob,
      held: true,
    };
  } else if (f >= 93 && f < 99) {
    toy = { x: 25, y: 94 - 2 * arc((f - 93) / 6) };
  }
  return { dog, toy };
}

// The back lags by a pixel on the way up. The shadow closes under the toy
// at each contact. Never redraw the old resting toy behind a moving one.
export function caterpillar(c, toy, tick) {
  const { x, y, held, tilt = 0 } = toy;
  const left = Math.round(x) - 8,
    top = Math.round(y) - 2;
  const r = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  if (!held) {
    const spread = Math.max(3, 8 - Math.round((94 - y) / 12));
    r(left + 8 - spread, 97, 2 * spread, 1, "#5732398a");
  }
  const wiggle = held ? (tick >> 2) % 2 : 0;
  for (let i = 0; i < 4; i++) {
    const px = left + i * 3,
      py = top + (i % 2) + (i < 2 ? wiggle - tilt : 0);
    r(px, py + 1, 4, 4, "#244744");
    r(px, py, 3, 4, i % 2 ? "#45b563" : "#80d456");
    r(px + 1, py, 2, 1, "#d0f87f");
    r(px + 1, py + 4, 2, 1, "#ffd84a");
  }
  const head = top - 1 + tilt;
  r(left + 10, head + 1, 7, 4, "#244744");
  r(left + 11, head, 5, 5, "#bbeb68");
  for (const px of [left + 11, left + 15]) {
    r(px, head + 1, 1, 2, "#22264a");
    r(px, head - 2, 1, 2, "#713c33");
    r(px, head - 3, 1, 1, "#ffe078");
  }
  r(left + 13, head + 3, 1, 1, "#713c33");
}
