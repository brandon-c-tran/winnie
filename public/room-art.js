// All scenery shares the 112-pixel grid of Winnie's room. Decorations stay
// behind the furniture so changing the room never moves a touch target.
export const rooms = [
  { id: "home", name: "Home", colors: ["#f8e9cd", "#deae60", "#bb7559"] },
  { id: "bay", name: "Baker Beach", colors: ["#c2efeb", "#4d94a1", "#eb7258"] },
  { id: "grove", name: "Redwoods", colors: ["#d9e6b2", "#368476", "#9d503b"] },
  { id: "luna", name: "Moonrise", colors: ["#e1cefd", "#7767b3", "#42467d"] },
];

const interiors = {
  bay: {
    wall1: "#d7f3ee",
    wall2: "#b4e0e1",
    wall3: "#b6e5e2",
    wain: "#92c2cc",
    wainHi: "#d2efef",
    wainLo: "#6899aa",
    rail: "#fff9e9",
    base: "#fff0cc",
    baseLo: "#897582",
    frame: "#b86b4c",
    frameLo: "#6c4442",
    wood: "#e8b887",
    woodLo: "#daa176",
    woodHi: "#f4ca96",
    seam: "#a36151",
    door: "#4d97a2",
    doorLo: "#347185",
    doorHi: "#90cec8",
    metal: "#ffce6e",
    sofa: "#74b9c0",
    sofaHi: "#a6d9d6",
    sofaLo: "#447e93",
    cover: "#ff9f73",
    coverHi: "#fff7e8",
    coverLo: "#ad5547",
    bedRim: "#f28463",
    bedHi: "#ffc394",
    bedLo: "#b85847",
    mat: "#ffca8a",
    matLo: "#ba6650",
  },
  grove: {
    wall1: "#e5edc8",
    wall2: "#c7d9a9",
    wall3: "#c2d9a4",
    wain: "#619685",
    wainHi: "#8ab294",
    wainLo: "#3b6c60",
    rail: "#ffedb1",
    base: "#fdd896",
    baseLo: "#865536",
    frame: "#905031",
    frameLo: "#562f2b",
    wood: "#af694c",
    woodLo: "#924f40",
    woodHi: "#ca8353",
    seam: "#653438",
    door: "#ad593f",
    doorLo: "#773e32",
    doorHi: "#e08a53",
    metal: "#ffce6e",
    sofa: "#488972",
    sofaHi: "#8bb592",
    sofaLo: "#2d5f5e",
    cover: "#4e8e73",
    coverHi: "#b9dc94",
    coverLo: "#284f4e",
    bedRim: "#d68b44",
    bedHi: "#ffd688",
    bedLo: "#9e4e33",
    mat: "#eac561",
    matLo: "#934833",
  },
  luna: {
    wall1: "#bbb8ed",
    wall2: "#9791dc",
    wall3: "#918cd1",
    wain: "#6d6ab0",
    wainHi: "#9492d4",
    wainLo: "#474686",
    rail: "#f5cbff",
    base: "#cfbaf8",
    baseLo: "#62569a",
    frame: "#a9775d",
    frameLo: "#583d68",
    wood: "#8b779e",
    woodLo: "#745a8a",
    woodHi: "#a887b1",
    seam: "#51416a",
    door: "#514e92",
    doorLo: "#38346c",
    doorHi: "#8781c9",
    metal: "#ffe287",
    sofa: "#8f66aa",
    sofaHi: "#c39bcf",
    sofaLo: "#6d4e90",
    cover: "#5c59a0",
    coverHi: "#ffe389",
    coverLo: "#302f68",
    bedRim: "#b585d4",
    bedHi: "#f1c4fe",
    bedLo: "#6a549e",
    mat: "#f9b9c0",
    matLo: "#a05e97",
  },
};
export const roomName = (value) =>
  rooms.find((r) => r.id === value)?.id || "home";
export function palette(base, name) {
  return name === "home" ? base : { ...base, ...interiors[name] };
}

function star(c, x, y, hue) {
  c.fillStyle = hue;
  c.fillRect(x, y - 2, 1, 5);
  c.fillRect(x - 1, y, 3, 1);
}
function fir(c, x, y, h, hue) {
  c.fillStyle = hue;
  for (let i = 0; i < h; i++) {
    const w = Math.max(0, Math.floor((i + 1) / 3) - (i % 4 === 0 ? 1 : 0));
    c.fillRect(x - w, y + i, 1 + 2 * w, 1);
  }
  c.fillRect(x, y + h, 1, 2);
}
export function wallpaper(c, name, W, C) {
  for (let x = 3; x < W; x += 14) {
    for (let y = 9 + (x % 28 === 3 ? 6 : 0); y < 45; y += 13) {
      c.fillStyle = C.wall3;
      if (name === "bay") {
        // Two arcs of a gull.
        c.fillRect(x, y, 2, 1);
        c.fillRect(x + 2, y + 1, 1, 1);
        c.fillRect(x + 3, y, 2, 1);
      } else if (name === "grove") {
        c.fillRect(x, y - 2, 1, 5);
        c.fillRect(x + 1, y - 1, 2, 1);
        c.fillRect(x - 2, y, 2, 1);
        c.fillRect(x + 2, y - 2, 1, 1);
        c.fillRect(x - 2, y - 1, 1, 1);
      } else {
        star(c, x, y, (x + y) % 2 ? "#fff0bb" : C.wall3);
        c.fillRect(x + 6, y + 4, 1, 1);
      }
    }
  }
}

// The middle of the rug stays calm behind the coat. All three weaves finish
// at the same fringed edge even when the open Duo adds extra columns.
export function wovenRug(c, name, end) {
  const [stitch, border, field, decal, light] = {
    bay: ["#f6f8da", "#2e7486", "#90d7d5", "#449eac", "#edfff3"],
    grove: ["#ecd599", "#843d32", "#efac5d", "#ad4c36", "#ffe1a3"],
    luna: ["#dabdf1", "#34366e", "#5d5c9f", "#a1a4ea", "#ffdf87"],
  }[name];
  c.fillStyle = stitch;
  for (let y = 84; y <= 108; y += 2) {
    c.fillRect(27, y, 5, 1);
    c.fillRect(end - 2, y, 5, 1);
  }
  for (const [pad, color] of [
    [0, border],
    [1, stitch],
    [2, border],
    [3, field],
  ]) {
    c.fillStyle = color;
    c.fillRect(30 + pad, 82 + pad, end - 30 - pad * 2, 27 - pad * 2);
  }
  if (name === "bay") {
    for (let i = 0; i < end - 36; i++) {
      c.fillStyle = decal;
      const wave = [0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 1, 1][i % 12];
      for (const y of [86, 99]) {
        c.fillRect(33 + i, y + wave, 1, 2);
        c.fillStyle = light;
        c.fillRect(33 + i, y + wave + 2, 1, 1);
        c.fillStyle = decal;
      }
    }
  } else if (name === "grove") {
    for (let x = 39; x < end - 9; x += 12) {
      for (let j = -4; j <= 4; j++) {
        const w = 4 - Math.abs(j);
        c.fillStyle = decal;
        c.fillRect(x - w, 95 + j, w * 2 + 1, 1);
      }
      c.fillStyle = light;
      c.fillRect(x - 1, 94, 3, 3);
      c.fillRect(x - 3, 86, 7, 2);
      c.fillRect(x - 3, 103, 7, 2);
      c.fillStyle = border;
      c.fillRect(x, 95, 1, 1);
      for (const y of [88, 101]) c.fillRect(x - 1, y, 3, 2);
    }
  } else {
    for (let x = 39; x < end - 8; x += 16) {
      star(c, x, 89, light);
      star(c, x, 102, decal);
      c.fillRect(x + 4, 98, 1, 1);
      star(c, x + 4, 94, decal);
    }
  }
}

export function furnishings(c, name, L, C) {
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const [hem, cloth, edge] = {
    bay: ["#b64c44", "#ed7862", "#fff3d4"],
    grove: ["#813a36", "#b74538", "#efa64d"],
    luna: ["#65529a", "#997abc", "#ffeeae"],
  }[name];
  rect(40, 67, 5, 12, C.sofaLo);
  rect(41, 67, 4, 2, C.sofaHi);
  rect(46, 65, 14, 15, hem);
  rect(47, 66, 12, 13, cloth);
  for (let x = 47; x < 59; x += 2) rect(x, 80, 1, 2, hem);
  for (const y of [68, 76]) rect(47, y, 12, 1, edge);
  rect(70, 62, 12, 10, C.sofaLo);
  rect(71, 61, 10, 10, hem);
  rect(72, 62, 8, 8, cloth);
  const x = L.door.x + 31;
  if (name === "grove") {
    for (const i of [48, 53, 58]) rect(i, 66, 1, 13, hem);
    for (const i of [69, 72, 77]) rect(47, i, 12, 1, hem);
    fir(c, 76, 63, 4, edge);
    // Fine strands of ivy by the closet and the far end of the picture rail.
    for (const [left, depth] of [
      [6, 13],
      [15, 19],
      [x, 17],
      [x + 14, 10],
      [x + 39, 17],
    ]) {
      rect(left, 1, 1, depth, C.greenLo);
      for (let j = 3; j <= depth; j += 4) {
        const xx = left + (j % 8 === 3 ? 1 : -3);
        rect(xx, j, 3, 3, "#347463");
        rect(xx + 1, j + 2, 1, 2, C.greenLo);
        rect(xx, j, 2, 1, "#76af65");
      }
    }
  } else if (name === "bay") {
    rect(75, 65, 2, 3, edge);
    rect(73, 68, 6, 1, edge);
    for (let i = 0; i < 4; i++) rect(77 - i, 63 + i, i + 1, 1, edge);
    // A tiny life ring.
    rect(8, 12, 11, 7, hem);
    rect(10, 10, 7, 11, hem);
    rect(9, 13, 9, 5, cloth);
    rect(11, 11, 5, 9, cloth);
    rect(12, 10, 3, 11, edge);
    rect(8, 14, 11, 3, edge);
    rect(11, 13, 5, 5, hem);
    rect(12, 14, 3, 3, C.wall1);
  } else {
    star(c, 52, 72, edge);
    star(c, 76, 66, edge);
    // A planet mobile and its two satellites.
    for (const [dx, dy] of [
      [3, 19],
      [22, 27],
      [45, 14],
    ]) {
      rect(x + dx, 1, 1, dy, C.wall3);
      star(c, x + dx, dy, "#fff4b7");
    }
    rect(x + 19, 24, 7, 7, hem);
    rect(x + 18, 25, 9, 5, hem);
    rect(x + 19, 25, 7, 4, cloth);
    rect(x + 20, 25, 3, 1, "#e9bcfa");
    for (let i = 0; i < 4; i++) rect(x + 17 + 3 * i, 29 - i, 3, 1, edge);
  }
}

// A 33 × 26 view behind the existing sun, moon, rain and window mullions.
export function outlook(c, name, left, top, night, tick) {
  c.save();
  c.beginPath();
  c.rect(left, top, 33, 26);
  c.clip();
  c.translate(left, top);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const light = night ? "#fce8a0" : "#edfcfa";
  if (name === "bay") {
    const steel = night ? "#863f5e" : "#ce473b",
      highlight = night ? "#e88068" : "#ff9370";
    rect(0, 19, 33, 7, night ? "#253463" : "#498bc4");
    for (let i = 0; i < 6; i++) {
      const phase = (i * 5 + Math.floor(tick / 24)) % 33;
      rect(phase, 20 + i, (i % 2) + 2, 1, night ? "#7376bd" : "#82d1ea");
    }
    for (const x of [7, 25]) {
      rect(x - 1, 8, 3, 13, steel);
      rect(x - 1, 8, 1, 11, highlight);
      for (const y of [9, 12, 15])
        rect(x, y, 1, 2, night ? "#22294b" : "#abdbea");
      rect(x, 7, 1, 1, light);
    }
    for (let i = 0; i < 33; i++) {
      const d = Math.min(Math.abs(i - 7), Math.abs(i - 25));
      const h = Math.round(8 + 7 * (1 - ((9 - d) / 9) ** 2));
      rect(i, h, 1, i % 3 ? 1 : 18 - h, steel);
    }
    rect(0, 17, 33, 2, steel);
    rect(0, 17, 33, 1, highlight);
    for (const i of [3, 11, 20, 29]) rect(i, 17, 1, 1, light);
    rect(10, 23, 5, 1, light);
    rect(11, 22, 2, 1, light);
    rect(12, 20, 1, 2, light);
  } else if (name === "grove") {
    for (let i = 0; i < 6; i++)
      fir(c, 1 + i * 7, 8 + (i % 3) * 2, 16, night ? "#303e69" : "#72a597");
    rect(0, 22, 33, 4, night ? "#273755" : "#5b9e6d");
    for (const [x, y] of [
      [1, 4],
      [10, 11],
      [23, 8],
      [31, 1],
    ]) {
      fir(c, x, y, 26 - y, night ? "#162447" : "#216258");
      rect(x, 18, 1, 8, night ? "#121834" : "#554839");
    }
    rect(12, 22, 8, 4, night ? "#171f43" : "#ab6044");
    rect(13, 23, 2, 2, "#ffd779");
    rect(17, 23, 2, 2, "#ffd779");
    for (let i = 0; i < 4; i++)
      rect(10 + i, 21 - i, 12 - 2 * i, 1, night ? "#85596a" : "#dd5237");
    rect(18, 17, 1, 3, night ? "#493954" : "#773e38");
    for (let i = 0; i < 3; i++)
      rect(18 + i, 15 - 2 * i - ((tick >> 4) % 2), 2, 1, "#fff6dbad");
  } else {
    for (let i = 0; i < 33; i++) {
      const y =
        13 + Math.round(Math.min(9, Math.abs(6 - i), Math.abs(24 - i) + 3));
      rect(i, y, 1, 26 - y, night ? "#424180" : "#998eda");
      if (y < 17) rect(i, y, 1, 2, light);
      const near = 22 - Math.floor(Math.abs(i - 16) / 3);
      rect(i, near, 1, 26 - near, night ? "#201f52" : "#6866b3");
    }
    for (let i = 0; i < 4; i++)
      star(c, [3, 12, 20, 28][i], [8, 3, 7, 5][i], light);
    for (let i = 0; i < 7; i++) rect(i * 5, 24 - (i % 3), 1, 1, light);
  }
  c.restore();
}
