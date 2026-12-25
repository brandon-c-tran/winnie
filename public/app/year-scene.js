// One landscape per page, using the original 64px room poses. The scene
// is decorative and entirely local. No event, place, or photo data enters it.
import { FRAMES, stripeHappyInset } from "../room.js?v=4.40";
import {
  roomSprite,
  harnessSprite,
  shirtSprite,
  sync,
} from "./services.js?v=4.40";

const skies = {
  dawn: [
    "#242455",
    "#624c9b",
    "#ee908d",
    "#ffdd93",
    "#945a89",
    "#593c70",
    "#343856",
    "#367169",
    "#87be78",
  ],
  dusk: [
    "#39204d",
    "#8c4285",
    "#ea747d",
    "#ffd384",
    "#ab5472",
    "#683868",
    "#3a2c57",
    "#744559",
    "#e49476",
  ],
  night: [
    "#121e49",
    "#203e82",
    "#467fb1",
    "#86efce",
    "#426696",
    "#344778",
    "#1f2d57",
    "#245664",
    "#53aa96",
  ],
  violet: [
    "#332153",
    "#534697",
    "#ba81ce",
    "#ffbaba",
    "#875d99",
    "#533d7a",
    "#352e5d",
    "#455282",
    "#9e8dbd",
  ],
  forest: [
    "#133940",
    "#21616d",
    "#6ca795",
    "#ffdc9b",
    "#497c7b",
    "#305967",
    "#19394d",
    "#34715c",
    "#8fbc66",
  ],
};
const scenes = {
  ritual: ["dawn", "happy", "lake"],
  shift: ["dusk", "tilt", "bridge"],
  year: ["night", "sleepToy", "meteor"],
  together: ["violet", "greet", "cabin"],
  spot: ["forest", "sniffA", "woods"],
  album: ["violet", "sit", "lake"],
  milestones: ["night", "jump", "lanterns"],
  walks: ["forest", "walkA", "woods"],
  food: ["dusk", "eatA", "picnic"],
  places: ["dawn", "bow", "bridge"],
  log: ["night", "happy", "cabin"],
};
const rendered = new WeakMap();
export function sceneColor(key) {
  return skies[scenes[key][0]][0];
}
function backdrop(c, key) {
  const [style, , place] = scenes[key];
  const [top, mid, glow, low, far, near, shade, grass, tip] = skies[style];
  const gold = "#ffda77",
    cream = "#fff6cf",
    ink = "#181a3a";
  const W = 224,
    H = 80;
  let seed = 313 + Object.keys(scenes).indexOf(key);
  const pick = (n) =>
    Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
  const box = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const disk = (x, y, size, color) => {
    for (let r = -size; r <= size; r++) {
      const w = Math.round(Math.sqrt(size * size - r * r));
      box(x - w, y + r, 2 * w + 1, 1, color);
    }
  };
  const star = (x, y, color, r = 1) => {
    box(x, y - r, 1, 2 * r + 1, color);
    box(x - r, y, 2 * r + 1, 1, color);
    box(x, y, 1, 1, cream);
  };
  const strip = (y, h, colors) => {
    for (let row = 0; row < h; row += 2) {
      const k = (row / h) * (colors.length - 1);
      const col = Math.floor(k),
        f = k - col;
      const channel = (i) => {
        const component = (index) =>
          parseInt(colors[index].slice(i, i + 2), 16);
        return Math.round(component(col) * (1 - f) + component(col + 1) * f);
      };
      box(0, y + row, W, 2, `rgb(${channel(1)},${channel(3)},${channel(5)})`);
    }
  };
  const slope = (ys, base, color, rough = 2) => {
    for (let x = 0; x < W; x += 2) {
      const k = ((ys.length - 1) * x) / W,
        at = Math.floor(k);
      const y =
        Math.floor(ys[at] + (ys[at + 1] - ys[at]) * (k - at)) + pick(rough);
      box(x, y, 2, base - y, color);
    }
  };
  const pine = (x, y, height, color) => {
    box(x - 1, y - height, 2, height, color);
    for (let i = 0; i < height * 0.82; i++) {
      const r = Math.max(0, Math.floor(i * 0.24 - (i % 6) * 0.35));
      box(x - r, y - height + i + 1, r * 2 + 1, 1, color);
    }
  };
  c.imageSmoothingEnabled = false;
  strip(0, 46, [top, mid, glow, low]);
  for (let i = 0; i < 58; i++) {
    const x = pick(W),
      y = 1 + pick(25);
    if (i % 10) box(x, y, 1, 1, i % 3 ? "#fff7e0" : "#f9c190");
    else star(x, y, gold);
  }
  const moon = style === "night" || style === "violet";
  const sun = place === "bridge" || place === "meteor" ? 46 : 167;
  if (moon) {
    disk(sun, 19, 9, cream);
    disk(sun - 3, 16, 8, mid);
    star(sun + 14, 14, cream, 2);
  } else {
    disk(sun, 33, 12, cream);
    for (const r of [35, 38, 40, 42]) box(sun - 13, r, 28, 1, glow);
  }
  for (let i = 0; i < 13; i++) {
    const x = pick(W),
      y = 23 + pick(17);
    if (Math.abs(x - sun) < 18) continue;
    box(x, y, 6 + pick(20), 1, low);
    if (i % 2) box(x + 4, y - 2, 4 + pick(7), 1, low);
  }
  if (place === "meteor") {
    for (const [x, y, len] of [
      [163, 19, 20],
      [71, 11, 11],
      [143, 26, 6],
    ]) {
      for (let i = 0; i < len; i++)
        box(x + i, y - Math.floor(i * 0.6), 2, 1, i < len / 2 ? cream : glow);
      star(x, y, gold, 2);
    }
  }
  slope([34, 28, 39, 33, 41, 46, 35, 44, 38, 30], 51, far);
  slope([36, 41, 37, 46, 48, 50, 46, 45, 38], 51, near);
  if (place === "bridge") {
    for (let i = 0; i < 28; i++) {
      const x = 15 + pick(180),
        h = 3 + pick(10);
      box(x, 49 - h, 4 + pick(3), h, near);
      if (i % 2) box(x + 1, 50 - h, 1, 1, gold);
    }
    const red = "#c14b55";
    for (const x of [59, 163]) {
      for (const a of [0, 5]) {
        box(x + a, 23, 2, 29, shade);
        box(x + a, 23, 1, 27, red);
        box(x + a, 22, 1, 1, cream);
      }
      for (const y of [24, 29, 34, 40, 45]) box(x, y, 6, 2, red);
    }
    for (let x = 0; x < W; x++) {
      const d = x < 62 ? 62 - x : x > 166 ? x - 166 : Math.min(x - 62, 166 - x);
      const y = 24 + Math.floor(16 * (1 - (1 - d / 52) ** 2));
      box(x, y, 2, 1, red);
      if (x % 5 === 0) box(x, y, 1, 43 - y, red);
    }
    box(0, 43, W, 2, red);
    box(0, 45, W, 1, shade);
  }
  if (place === "cabin" || place === "lake") {
    box(34, 39, 20, 11, shade);
    box(35, 42, 18, 8, "#90495a");
    box(49, 32, 3, 6, ink);
    for (let r = 0; r < 7; r++) box(43 - 2 * r, 34 + r, 2 + 4 * r, 1, ink);
    box(29, 40, 30, 2, ink);
    box(38, 44, 4, 4, gold);
    box(46, 44, 4, 4, gold);
    box(49, 28, 3, 2, low);
    box(53, 25, 4, 2, low);
  }
  strip(50, 18, [glow, near, shade]);
  for (let y = 50; y < 67; y++) {
    for (let i = 0; i < 9; i++)
      box(pick(W), y, 2 + pick(11), 1, i % 3 ? near : glow);
    box(sun - 9 + pick(8), y, 4 + pick(11), 1, y % 2 ? low : gold);
    if (place === "cabin" || place === "lake")
      box(37 + pick(12), y, 4, 1, gold);
  }
  if (place === "lanterns") {
    for (const [x, y] of [
      [39, 25],
      [73, 12],
      [148, 30],
      [193, 21],
      [26, 10],
      [182, 5],
      [62, 31],
    ]) {
      box(x - 2, y, 5, 5, "#ff9971");
      box(x - 1, y + 1, 3, 5, gold);
      box(x, y + 2, 1, 4, cream);
      box(x - 1, y + 6, 3, 1, shade);
    }
  }
  const forest = place === "woods";
  slope([45, 55, 60, 66, 69, 60, 64, 53, 48], H, shade);
  for (let i = 0; i < 20; i++) {
    const offset = pick(forest ? 74 : 32);
    pine(
      i % 2 ? offset : W - offset,
      51 + Math.floor(offset * 0.25),
      7 + pick(forest ? 35 : 22),
      shade,
    );
  }
  for (const x of [4, 14, 24, 198, 211, 220])
    pine(x, 62, (forest ? 48 : 25) + pick(20), ink);
  slope([56, 65, 62, 66, 63, 67, 62, 66, 55], H, grass);
  for (let i = 0; i < 146; i++)
    box(pick(W), 67 + pick(13), 1 + pick(3), 1, i % 3 ? shade : tip);
  for (let i = 0; i < 32; i++) {
    const x = pick(W),
      y = 65 + pick(14);
    if (x > 78 && x < 146) continue;
    box(x, y, 1, 3, tip);
    box(x - 1, y - 1, 3, 2, i % 2 ? gold : "#ffaabb");
    box(x, y - 2, 1, 2, cream);
  }
  if (place === "picnic") {
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 19; x++)
        box(66 + x * 5, 66 + y * 4, 5, 4, (x + y) % 2 ? "#ce596c" : "#ffe1be");
  }
}

// A short performance when a story opens. Use the same aligned sprite
// cells as the room and redraw only the actor and glints on a cached sky.
// Each action ends on its printed pose, with no idle animation loop.
function foreground(c, key, sprite, step) {
  let [, pose] = scenes[key];
  let x = 0,
    y = 0;
  if (step > 0) {
    if (key === "walks" && step <= 14) {
      pose = step % 4 < 2 ? "walkA" : "walkB";
      x = Math.round((-20 * (14 - step)) / 13);
    } else if (key === "spot" && [5, 6, 7, 12, 13].includes(step))
      pose = "sniffB";
    else if (key === "food" && [4, 5, 6, 10, 11, 12].includes(step))
      pose = "eatB";
    else if (key === "album" && step === 7) pose = "blink";
    else if (key === "together" && step >= 8 && step <= 14) pose = "wag";
    else if (key === "milestones") {
      // A short arc ends on exactly the original baseline.
      const progress = Math.max(0, Math.min(1, (step - 3) / 7));
      y = -Math.round(32 * progress * (1 - progress));
    } else if (key === "shift" && step < 6) pose = "sit";
    else if (key === "places" && step < 8) pose = "greet";
    else if (key === "ritual" && step < 6) pose = "yawn";
    else if (key === "log" && step < 9) pose = "tilt";
    c.fillStyle = "#fff6cf";
    for (const [a, b, peak] of [
      [37, 12, 4],
      [143, 8, 8],
      [197, 18, 13],
      [70, 20, 17],
    ]) {
      const radius = 2 - Math.abs(step - peak);
      if (radius <= 0) continue;
      c.fillRect(a - radius, b, radius * 2 + 1, 1);
      c.fillRect(a, b - radius, 1, radius * 2 + 1);
    }
    if (key === "year" && step >= 3 && step <= 15) {
      const a = 105 - step * 3,
        b = step * 2 - 4;
      for (let t = 0; t < 7; t++) {
        c.fillStyle = t < 3 ? "#fff6cf" : "#f1e2ad80";
        c.fillRect(a + t * 2, b - t, 2, 1);
      }
    }
  }
  const shrink = Math.round(-y / 2);
  c.fillStyle = "#19193588";
  c.fillRect(86 + x + shrink, 71, 52 - 2 * shrink, 2);
  c.fillStyle = "#1919356e";
  c.fillRect(91 + x + shrink, 73, 41 - 2 * shrink, 1);
  const [fx, fy, dx, dy] = FRAMES[pose];
  const inset =
    sprite === shirtSprite && pose === "happy" ? stripeHappyInset : 0;
  c.drawImage(
    sprite,
    fx * 64 + inset,
    fy * 64,
    64 - inset,
    64,
    80 + inset + dx + x,
    15 + dy + y,
    64 - inset,
    64,
  );
}

let active;
const still = matchMedia("(prefers-reduced-motion: reduce)");
export function settleScene() {
  if (!active) return;
  clearTimeout(active.timer);
  active.paint(0);
  active = null;
}
document.addEventListener("visibilitychange", settleScene);
window.addEventListener("pagehide", settleScene);
still.addEventListener?.("change", settleScene);

function perform(canvas, key, sprite, animate) {
  settleScene();
  const sky = document.createElement("canvas");
  sky.width = canvas.width;
  sky.height = canvas.height;
  backdrop(sky.getContext("2d"), key);
  const c = canvas.getContext("2d");
  c.imageSmoothingEnabled = false;
  function paint(index) {
    c.drawImage(sky, 0, 0);
    foreground(c, key, sprite, index);
    canvas.dataset.motion = index ? "playing" : "still";
  }
  if (!animate || still.matches || document.hidden) return paint(0);
  const run = (active = { paint });
  const start = performance.now();
  function frame() {
    if (active !== run) return;
    const step = 1 + Math.floor((performance.now() - start) / 110);
    if (
      step > 19 ||
      !canvas.isConnected ||
      document.hidden ||
      document.querySelector("dialog[open]")
    )
      return settleScene();
    paint(step);
    run.timer = setTimeout(frame, 110);
  }
  frame();
}

export function paintScene(canvas, key, reader, animate) {
  if (!canvas || !scenes[key]) return;
  const outfit = sync.view().profile.roomOutfit;
  const sprite =
    { stripes: shirtSprite, harness: harnessSprite }[outfit] || roomSprite;
  const token = key + ":" + outfit + ":" + reader;
  if (rendered.get(canvas) === token) return;
  rendered.set(canvas, token);
  const ready = (sheet) => {
    if (rendered.get(canvas) !== token || !canvas.isConnected) return;
    canvas.hidden = false;
    perform(canvas, key, sheet, animate);
    canvas.dataset.ready = "true";
  };
  if (sprite.complete && sprite.naturalWidth) ready(sprite);
  else
    sprite
      .decode()
      .then(() => ready(sprite))
      .catch(async () => {
        try {
          await roomSprite.decode();
          ready(roomSprite);
        } catch {
          // The headline and all controls still work if artwork is unavailable.
          rendered.delete(canvas);
          canvas.hidden = true;
        }
      });
}
