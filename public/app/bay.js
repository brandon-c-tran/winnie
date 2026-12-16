// Original pixel panorama for the month pages. The bridge, sailboat and
// distant city share a 180 × 54 grid. The dog uses the room's sit pose.
const seasons = [
  [
    "#777ac7",
    "#c398db",
    "#ffb2b9",
    "#fcd7bc",
    "#7067ae",
    "#534c8c",
    "#425591",
    "#8797d3",
    "#ffdf98",
    "#303961",
    "#526199",
  ],
  [
    "#77b6e7",
    "#9edaf0",
    "#ffdad9",
    "#fff3d4",
    "#7699bb",
    "#587ba3",
    "#458eac",
    "#a6e5d9",
    "#fff0b7",
    "#365d62",
    "#83bd82",
  ],
  [
    "#579dd6",
    "#7bcfea",
    "#95dcec",
    "#fff2ce",
    "#6698bb",
    "#467495",
    "#2f78a6",
    "#59b9cd",
    "#fff0a6",
    "#26475a",
    "#5fa482",
  ],
  [
    "#af79ab",
    "#f48d88",
    "#ffb677",
    "#ffe4a6",
    "#a46e8a",
    "#795877",
    "#635e91",
    "#de8d8d",
    "#fff5b3",
    "#423452",
    "#a36965",
  ],
];
const panoramas = new Map();
export function bay(month) {
  const m = Number(month.slice(5, 7));
  if (!panoramas.has(m)) panoramas.set(m, drawBay(m));
  return panoramas.get(m);
}

function drawBay(m) {
  const season = Math.floor((m % 12) / 3);
  const [
    sky,
    haze,
    horizon,
    cloud,
    far,
    hills,
    water,
    ripple,
    sun,
    pine,
    grass,
  ] = seasons[season];
  const r = (x, y, w, h, c) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const run = (x, y, rows, c) =>
    rows.map(([a, w], i) => r(x + a, y + i, w, 1, c)).join("");
  const puff = (x, y) =>
    run(
      x,
      y,
      [
        [6, 5],
        [4, 9],
        [2, 14],
        [0, 18],
      ],
      cloud,
    );
  const tower = (x) => {
    const ink = "#823f59",
      paint = "#dc5745",
      light = "#ff9963";
    return (
      r(x, 9, 6, 32, ink) +
      r(x + 1, 8, 4, 31, paint) +
      r(x + 1, 8, 1, 30, light) +
      r(x + 4, 8, 1, 30, ink) +
      r(x - 1, 13, 8, 2, paint) +
      r(x - 1, 13, 8, 1, light) +
      r(x - 1, 24, 8, 2, paint) +
      r(x - 1, 24, 8, 1, light) +
      r(x - 2, 39, 10, 2, ink) +
      r(x - 2, 39, 10, 1, paint) +
      r(x + 2, 8, 1, 1, cloud) +
      [16, 20, 27, 31].map((y) => r(x + 2, y, 2, 2, ink)).join("")
    );
  };
  let cables = "";
  for (let x = 0; x <= 125; x++) {
    const center = x < 24 ? -2 : x < 94 ? 59 : 125;
    const t = (x - center) / (center === 59 ? 35 : center === -2 ? 26 : 31);
    const y = 28 - Math.round(17 * t * t);
    cables += r(x, y, 1, 1, "#a54952");
    if (x % 5 === 1 && y < 32) cables += r(x, y + 1, 1, 32 - y, "#ba5c5d");
  }
  const skyline = Array.from({ length: 20 }, (_, i) => {
    const h = 2 + ((i * 23) % 7),
      x = 104 + i * 4;
    return (
      r(x, 37 - h, 4, h, far) + (i % 3 === 0 ? r(x + 1, 35 - h, 2, 2, far) : "")
    );
  }).join("");
  const glints = Array.from({ length: 32 }, (_, i) =>
    r(
      (i * 37) % 174,
      38 + ((i * 11) % 15),
      (i % 6) + 2,
      1,
      i % 9 === 0 ? cloud : ripple,
    ),
  ).join("");
  const sunX = 64 + (m % 3) * 7;
  const trees = [0, 8, 15, 121, 129, 166, 175]
    .map((x, i) => {
      const y = 32 + ((i * 5) % 8);
      return (
        r(x + 3, y + 7, 2, 13, pine) +
        r(x + 3, y, 2, 3, pine) +
        r(x + 2, y + 3, 4, 2, pine) +
        r(x + 1, y + 5, 6, 2, pine) +
        r(x, y + 7, 8, 3, pine)
      );
    })
    .join("");
  return `<div class="bay-window" aria-hidden="true" data-season="${season}">
  <svg viewBox="0 0 180 54" shape-rendering="crispEdges" focusable="false" xmlns="http://www.w3.org/2000/svg">
  ${r(0, 0, 180, 54, sky)}${r(0, 9, 180, 31, haze)}${r(0, 18, 180, 22, horizon)}${r(0, 26, 180, 14, cloud)}
  ${run(
    sunX,
    5,
    [
      [4, 6],
      [2, 10],
      [1, 12],
      [1, 12],
      [0, 14],
      [0, 14],
      [0, 14],
      [0, 14],
      [0, 14],
      [0, 14],
      [1, 12],
      [1, 12],
      [2, 10],
      [4, 6],
    ],
    sun,
  )}
  <g class="bay-clouds">${puff(-4, 5)}${puff(32, 12)}${puff(44, 13)}${puff(106, 6)}${puff(120, 7)}${puff(164, 13)}</g>
  ${r(0, 27, 16, 10, far)}${r(10, 29, 22, 8, far)}${r(26, 31, 16, 6, far)}${r(38, 33, 24, 4, far)}
  ${skyline}${r(120, 20, 4, 16, far)}${r(121, 18, 2, 2, far)}${r(118, 25, 3, 9, far)}
  ${r(0, 36, 180, 18, water)}${glints}
  <g class="bay-shimmer">${[0, 1, 2, 3].map((i) => r(sunX + (i % 2) * 3, 37 + i * 3, 14 - i * 2, 1, sun)).join("")}</g>
  ${cables}${tower(21)}${tower(91)}${r(0, 32, 126, 3, "#833d51")}${r(0, 32, 126, 1, "#ff8562")}
  ${r(0, 34, 17, 7, hills)}${r(12, 37, 9, 2, hills)}${r(112, 34, 68, 6, hills)}${r(103, 37, 34, 3, hills)}
  <g class="bay-boat">${r(45, 45, 13, 1, pine)}${r(47, 46, 9, 1, pine)}${r(51, 37, 1, 8, pine)}
  ${run(
    46,
    38,
    [
      [4, 1],
      [3, 2],
      [3, 2],
      [2, 3],
      [1, 4],
      [0, 5],
    ],
    cloud,
  )}
  ${run(
    53,
    40,
    [
      [0, 1],
      [0, 2],
      [0, 2],
      [0, 3],
    ],
    sun,
  )}${r(41, 47, 9, 1, cloud)}</g>
  ${trees}${r(0, 44, 22, 10, pine)}${r(0, 47, 30, 7, pine)}${r(0, 51, 41, 3, pine)}
  ${r(112, 47, 68, 7, pine)}${r(104, 50, 34, 4, pine)}${r(129, 44, 51, 4, pine)}
  ${r(115, 47, 65, 3, grass)}${r(130, 44, 50, 3, grass)}${r(0, 44, 21, 2, grass)}${r(131, 46, 27, 2, pine)}
  ${[6, 16, 119, 125, 165, 172].map((x, i) => r(x, 42 + (i % 3) * 2, 2, 2, i % 2 ? sun : cloud)).join("")}
  ${[0, 1, 2].map((i) => `<path fill="${pine}" transform="translate(${46 + i * 7} ${5 + (i % 2) * 3})" d="M0 0h2v1h1V0h2v1H3v1H2V1H0z"/>`).join("")}
  </svg><span class="bay-winnie"></span></div>`;
}
