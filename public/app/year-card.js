// A local 4:5 print. Its only inputs are the calendar year, number of
// recorded days, selected outfit, pose and palette. No event, photo or pin data.
import { FRAMES, stripeHappyInset } from "../room.js?v=4.40";
import { $ } from "./format.js?v=4.40";
import { openDialog, safe } from "./ui.js?v=4.40";
import { roomSprite, harnessSprite, shirtSprite } from "./services.js?v=4.40";
import { track } from "./activity.js?v=4.40";

const paintJobs = new WeakMap();
function random(seed) {
  let n = seed;
  return (limit) => {
    n = (n * 16807) % 2147483647;
    return Math.floor((n / 2147483647) * limit);
  };
}

// Leave the title and horizon clear. Separate, shuffled cells ensure that
// 366 days can be represented individually, even in a leap year.
function skyLights(year, count) {
  const rand = random(Number(year) + 772),
    cells = [];
  for (let y = 11; y < 116; y += 5)
    for (let x = 10; x < 206; x += 5) {
      if (y >= 14 && y <= 69 && x >= 24 && x <= 187) continue;
      if (y >= 101 && x >= 145 && x <= 180) continue;
      cells.push([x + rand(3), y + rand(3)]);
    }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, count);
}

function landscape(c, card, sprite, night) {
  const rand = random(57435);
  const ink = "#18193b",
    white = "#fff4df",
    gold = "#ffdc70";
  const aurora = night === "aurora";
  const palette = aurora
    ? ["#101733","#122451","#173767","#175279","#287694","#5babbe","#8fd6be","#e9e7b3"]
    : night ? [
        "#111332",
        "#202151",
        "#303674",
        "#49488d",
        "#655aa1",
        "#9281b6",
        "#d4a2bf",
        "#ffd6bc",
      ]
    : [
        "#192052",
        "#352b6d",
        "#563c84",
        "#8b5090",
        "#c75f88",
        "#ee837c",
        "#ffae75",
        "#ffdd89",
      ];
  const box = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const disk = (x, y, r, color) => {
    for (let row = -r; row <= r; row++) {
      const half = Math.floor(Math.sqrt(r * r - row * row));
      box(x - half, y + row, 2 * half + 1, 1, color);
    }
  };
  const blend = (a, b, t) => {
    const channel = (i) =>
      Math.round(
        parseInt(a.slice(i, i + 2), 16) * (1 - t) +
          parseInt(b.slice(i, i + 2), 16) * t,
      );
    return `rgb(${channel(1)},${channel(3)},${channel(5)})`;
  };
  const colorAt = (y) => {
    const position = Math.min(6.99, Math.max(0, (y / 150) * 7)),
      i = Math.floor(position);
    return blend(palette[i], palette[i + 1], position - i);
  };
  c.save();
  c.scale(5, 5);
  c.imageSmoothingEnabled = false;
  box(0, 0, 216, 270, ink);
  for (let y = 4; y <= 157; y += 2) box(4, y, 208, 2, colorAt(y));
  if (aurora) {
    // The aurora passes under the stars and leaves the type clear.
    for (let col = 4; col < 212; col += 2) {
      const arc = Math.round(92 + 12*Math.sin(col/31) + 5*Math.cos(col/13));
      const height = 12 + rand(18);
      const color = blend("#71ffd6","#b29dfd",(1 + Math.sin(col/42))/2);
      for (let i = 0; i < height; i += 2) {
        c.globalAlpha = (1-i/height) * .62;
        box(col,arc-i,2,2,color);
      }
      c.globalAlpha = .45;
      box(col,arc+2,2,1,"#89fdea");
    }
    c.globalAlpha = 1;
  }
  // A striped sunset or a crescent over the lake.
  const x = 164,
    y = night ? 118 : 137;
  if (night) {
    disk(x, y, 13, "#efddff");
    for (let row = -12; row <= 12; row++) {
      const half = Math.floor(Math.sqrt(144 - row * row));
      box(x - 6 - half, y + row - 4, 2 * half + 1, 1, colorAt(y + row - 4));
    }
  } else {
    disk(x, y, 17, "#fff2bd");
    for (const row of [1, 5, 8, 10, 12, 14])
      box(x - 17, y + row, 35, 1, colorAt(y + row));
  }
  for (let i = 0; i < 17; i++) {
    const cx = rand(207),
      cy = 116 + rand(34),
      w = 5 + rand(18);
    if (cx > 130 && cx < 187) continue;
    box(cx, cy, w, 1, night ? "#ceabd0" : "#ffcc93");
    if (i % 3 === 0)
      box(cx + 6, cy - 2, w / 2, 1, night ? "#c09ac4" : "#ffb287");
  }
  const lights = skyLights(card.year, card.count);
  lights.forEach(([sx, sy], i) => {
    const tint =
      i % 7 === 0
        ? gold
        : i % 3 === 0
          ? "#fff9ee"
          : night
            ? "#c7ccff"
            : "#ffc7c9";
    if (i % 14 === 0) {
      box(sx - 1, sy, 3, 1, tint);
      box(sx, sy - 1, 1, 3, tint);
      box(sx, sy, 1, 1, white);
    } else box(sx, sy, 1, 1, tint);
  });
  function ridge(points, base, color) {
    for (let i = 1; i < points.length; i++) {
      const [a, h] = points[i - 1],
        [b, k] = points[i];
      for (let x = a; x < b; x += 2) {
        const y = Math.floor(h + ((k - h) * (x - a)) / (b - a)) + rand(2);
        box(x, y, 2, base - y, color);
      }
    }
  }
  ridge(
    [
      [3, 135],
      [18, 118],
      [31, 125],
      [51, 116],
      [76, 138],
      [105, 126],
      [123, 143],
      [153, 154],
      [186, 139],
      [198, 129],
      [212, 135],
    ],
    163,
    aurora ? "#497491" : night ? "#5f5491" : "#ad6087",
  );
  ridge(
    [
      [3, 129],
      [12, 128],
      [42, 143],
      [57, 139],
      [82, 153],
      [119, 157],
      [155, 162],
      [193, 148],
      [212, 142],
    ],
    165,
    aurora ? "#274974" : night ? "#393974" : "#69457c",
  );
  box(4, 163, 208, 36, night ? "#56528e" : "#cc7089");
  for (let row = 0; row < 35; row++) {
    box(
      4,
      163 + row,
      208,
      1,
      blend(
        aurora ? "#67b0b4" : night ? "#8278b0" : "#ef977f",
        night ? "#322e68" : "#584378",
        row / 34,
      ),
    );
    box(
      x - 9 + rand(6),
      163 + row,
      5 + rand(14),
      1,
      night ? "#c4c3f9" : "#ffe099",
    );
    for (let j = 0; j < 7; j++)
      box(
        6 + rand(197),
        163 + row,
        1 + rand(10),
        1,
        j % 3 ? (night ? "#6966a2" : "#c37999") : night ? "#aba6db" : "#f9bc91",
      );
  }
  // A warm cabin across the lake.
  box(26, 148, 21, 13, "#35254c");
  box(28, 151, 17, 10, night ? "#684975" : "#9a5366");
  box(31, 154, 4, 4, gold);
  box(38, 154, 4, 4, gold);
  box(29, 139, 3, 9, ink);
  for (let r = 0; r < 8; r++) box(35 - r * 2, 141 + r, 3 + 4 * r, 1, ink);
  box(20, 149, 32, 2, ink);
  box(25, 161, 26, 2, ink);
  box(28, 134, 3, 3, "#f7b3b0");
  box(25, 131, 3, 2, "#f7b3b0");
  for (let i = 0; i < 5; i++)
    box(29 + rand(9), 165 + rand(8), 3 + rand(3), 1, "#ffdc84");
  function pine(x, y, h, color) {
    box(x - 1, y - h, 2, h, color);
    for (let r = 0; r < h * 0.78; r++) {
      const half = Math.floor(r * 0.31) - Math.floor((r % 7) * 0.42);
      if (half > 0) box(x - half, y - h + r + 2, half * 2 + 1, 1, color);
    }
  }
  for (let i = 0; i < 30; i++) {
    const side = i % 2,
      offset = rand(28);
    pine(
      side ? 215 - offset : offset,
      165 - rand(4),
      9 + rand(22),
      night ? "#29284f" : "#48355e",
    );
  }
  ridge(
    [
      [2, 173],
      [23, 183],
      [42, 194],
      [78, 184],
      [131, 188],
      [171, 194],
      [210, 180],
      [214, 173],
    ],
    236,
    night ? "#2b4461" : "#424565",
  );
  for (const [x, h] of [
    [2, 73],
    [14, 56],
    [22, 34],
    [210, 72],
    [195, 48],
    [185, 29],
  ])
    pine(x, 197, h, ink);
  ridge(
    [
      [2, 185],
      [34, 201],
      [71, 196],
      [110, 198],
      [148, 196],
      [183, 198],
      [215, 184],
    ],
    235,
    night ? "#275663" : "#367369",
  );
  for (let i = 0; i < 224; i++) {
    const x = 6 + rand(202),
      y = 203 + rand(19);
    box(
      x,
      y,
      2 + rand(3),
      1,
      i % 2 ? (night ? "#38737c" : "#63a275") : night ? "#204553" : "#28545b",
    );
  }
  box(68, 210, 76, 3, "#1e324c");
  box(76, 213, 61, 1, "#1e324c");
  for (const [x, y] of [
    [23, 210],
    [50, 221],
    [57, 214],
    [32, 218],
    [167, 215],
    [178, 207],
    [188, 221],
    [198, 211],
  ]) {
    box(x, y, 1, 4, "#88b878");
    box(x - 1, y - 1, 3, 2, x % 2 ? gold : "#ffc3c7");
    box(x, y - 2, 1, 1, white);
  }
  // One unmodified pose from the room.
  const pose = card.pose || "happy";
  const [fx, fy] = FRAMES[pose];
  const inset = pose === "happy" && sprite === shirtSprite ? stripeHappyInset : 0;
  c.drawImage(
    sprite,
    fx * 64 + inset,
    fy * 64,
    64 - inset,
    64,
    57 + inset * 1.6,
    123,
    (64 - inset) * 1.6,
    102.4,
  );
  ridge(
    [
      [0, 215],
      [30, 224],
      [64, 222],
      [114, 225],
      [160, 222],
      [195, 225],
      [216, 214],
    ],
    270,
    ink,
  );
  // Stepped double keyline.
  for (const [x, y, w, h] of [
    [8, 4, 200, 1],
    [8, 265, 200, 1],
    [4, 8, 1, 254],
    [211, 8, 1, 254],
  ])
    box(x, y, w, h, gold);
  for (const x of [4, 204])
    for (const y of [4, 258]) {
      box(x, y, 8, 8, ink);
      box(x + 1, y + 1, 6, 6, gold);
      box(x + 2, y + 2, 4, 4, ink);
      box(x + 3, y + 3, 2, 2, gold);
    }
  for (const [x, y, w, h] of [
    [0, 0, 216, 4],
    [0, 266, 216, 4],
    [0, 0, 4, 270],
    [212, 0, 4, 270],
  ])
    box(x, y, w, h, ink);
  c.restore();
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const text = (t, size, y, color, font = "Pixelify Sans", weight = 700) => {
    c.fillStyle = color;
    c.font = `${weight} ${size}px "${font}",monospace`;
    c.fillText(t, 540, y, 940);
  };
  text("Winnie", 222, 258, ink);
  text("Winnie", 222, 246, white);
  text(
    card.year + " WRAPPED" + (card.ongoing ? " SO FAR" : ""),
    53,
    333,
    gold,
  );
  text(card.count + (card.count === 1 ? " star" : " stars"), 84, 1226, gold);
  text("One for every day in his log", 38, 1290, white, "Rubik", 500);
  return lights.length;
}

export async function previewCard(canvas, card, night = false) {
  const job = {};
  paintJobs.set(canvas, job);
  canvas.dataset.ready = "false";
  let sprite =
    card.outfit === "harness"
      ? harnessSprite
      : card.outfit === "stripes"
        ? shirtSprite
        : roomSprite;
  await Promise.all([
    sprite.decode().catch(() => {
      sprite = roomSprite;
      return sprite.decode();
    }),
    document.fonts.load('700 222px "Pixelify Sans"'),
    document.fonts.load('500 38px "Rubik"'),
  ]);
  if (paintJobs.get(canvas) !== job) return false;
  canvas.width = 1080;
  canvas.height = 1350;
  canvas.dataset.stars = landscape(
    canvas.getContext("2d"),
    card,
    sprite,
    night,
  );
  canvas.dataset.ready = "true";
  canvas.hidden = false;
  return true;
}

export function openCard(card) {
  openDialog(`<h2 id="dialog-title">Year card</h2>
 <div id="year-print">
   <div class="annual-print"><span role="status">Drawing the sky…</span></div>
   <div class="annual-palettes" role="group" aria-label="Sky">
     <button aria-pressed="true">Sunset</button>
     <button aria-pressed="false">Moonlight</button>
     <button aria-pressed="false">Aurora</button>
   </div>
   <div class="annual-palettes year-poses" role="group" aria-label="Pose">
     <button data-pose="happy" aria-pressed="true">Happy</button>
     <button data-pose="tilt" aria-pressed="false">Head tilt</button>
     <button data-pose="sleepToy" aria-pressed="false">Asleep</button>
   </div>
   <p>One star per day in his log. The card leaves out photos, places and caregiver names.</p>
   <div class="annual-actions">
    <a id="save-year-card" download="Winnie-Wrapped-${card.year}.png">Save image</a>
    <button id="share-year-card" hidden>Share</button>
   </div>
   <p role="alert" id="form-error"></p>
 </div>`);
  track("year_card");
  const root = $("year-print"),
    save = $("save-year-card"),
    share = $("share-year-card");
  const picture = new Image(), status = root.querySelector("[role=status]");
  picture.alt = `Winnie under a sky of ${card.count} ${card.count === 1 ? "star" : "stars"}`;
  picture.hidden = true;
  status.before(picture);
  const canvas = document.createElement("canvas");
  const choices = [...root.querySelectorAll(".annual-palettes:not(.year-poses) button")];
  const poses = [...root.querySelectorAll("[data-pose]")];
  let sky = 0, pose = "happy", run = 0;
  function release() {
    save.removeAttribute("href");
    share.hidden = true;
    share.onclick = null;
  }
  document.addEventListener(
    "winnie:surface-change",
    () => {
      run++;
      release();
    },
    { once: true },
  );
  save.onclick = () => {
    if (save.hasAttribute("href")) track("year_card_save");
  };
  async function paint() {
    const id = ++run;
    release();
    picture.hidden = true;
    status.textContent = "Drawing the sky…";
    status.hidden = false;
    choices.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === sky)),
    );
    poses.forEach(b => b.setAttribute("aria-pressed",String(b.dataset.pose===pose)));
    try {
      if (!(await previewCard(canvas, {...card,pose}, [false,true,"aurora"][sky])) || run !== id) return;
      // WebKit can block even same-origin blob URLs while offline. A local
      // data URL also lets an iPhone user long-press the picture to save.
      const src = canvas.toDataURL("image/png");
      if (!src.startsWith("data:image/png")) throw Error();
      picture.src = save.href = src;
      status.hidden = true;
      picture.hidden = false;
      if (!navigator.share || !navigator.canShare) return;
      const png = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (run !== id || !png) return;
      const file = new File([png], save.download, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        share.hidden = false;
        share.onclick = safe(async () => {
          try {
            await navigator.share({ files: [file] });
            track("year_card_save");
          } catch (err) {
            if (err.name !== "AbortError" && run === id)
              throw new Error("Couldn’t share. Try Save image instead.");
          }
        });
      }
    } catch {
      if (run === id)
        status.textContent = "Couldn’t draw this card. Tap a sky to retry.";
    }
  }
  choices.forEach((b, i) => (b.onclick = () => { sky = i; void paint(); }));
  poses.forEach(b => (b.onclick = () => { pose = b.dataset.pose; void paint(); }));
  void paint();
}
