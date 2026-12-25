// Opt-in, local-only tour. The activities, dates and places are synthetic.
// Its three images are already part of the public app. Never import real
// histories or contact notification, calendar, or photo-analysis services.
import { readFile } from "node:fs/promises";
import { hash, migrate } from "../netlify/lib/core.mjs";
import { checkpoint } from "../netlify/lib/backup.mjs";
import { advanceDay, careDay } from "../public/care-plans.js";
import { CENTRAL, PACIFIC, wallInstants } from "../public/time-zone.js";

export async function seedShowcase(stores, now = Date.now()) {
  const home = hash("winnie-local-demo"),
    key = "home/" + home;
  const today = careDay(now),
    events = [];
  for (let n = 398; n >= 0; n--) {
    const day = advanceDay(today, -n, "day");
    if (day < "2025-10-04" || (n > 5 && n % 19 === 0)) continue;
    const texas = n >= 3 && n <= 8;
    const timezone = texas ? CENTRAL : PACIFIC;
    const [noon] = wallInstants(day + "T12:00", timezone);
    const by = n % 3 === 0 ? "kim" : "brandon";
    const pin = texas
      ? { lat: 32.777, lng: -96.798 }
      : { lat: 37.77, lng: -122.467 };
    const add = (type, minute, extra = {}) => {
      const time = noon + (minute - 720) * 60000;
      const row = {
        id: "demo-" + events.length,
        type,
        time,
        timezone,
        time_precision: "exact",
        who: "us",
        note: "",
        tags: [],
        source: "manual",
        loggedBy: by,
        ...extra,
      };
      if (time > now || row.end_time > now) return;
      events.push(row);
      return row;
    };
    const first = 395 + Math.round(28 * Math.sin(n / 11)) + ((n * 7) % 23);
    const morning = add("pee", first, { tags: ["outdoors"] });
    if (morning && n % 3 !== 1)
      morning.placePin = { ...pin, accuracy: 42, capturedAt: morning.time };
    if (n % 6)
      add("poop", first + (n % 4 ? 12 : 96), {
        tags: ["outdoors", n % 7 ? "firm" : "soft"],
      });
    const foods =
      n % 9 === 0 ? ["Beef", "Rice"] : [n % 3 === 0 ? "Duck" : "Chicken"];
    add("meal", first + 32, { foods, loggedBy: "kim" });
    const walk = add("walk", first + 79);
    if (walk) {
      walk.end_time = walk.time + (16 + (n % 19)) * 60000;
      if (walk.end_time > now) events.pop();
    }
    if (n % 4) add("pee", 635 + (n % 83));
    if (n % 3 === 0)
      add("grooming", 750 + (n % 40), { careTitle: n % 12 ? "Brush" : "Bath" });
    if (n % 5 === 0) add("nap", 785, { end_time: noon + 117 * 60000 });
    add("pee", 847 + (n % 89), { loggedBy: "kim" });
    add("meal", 1050 + (n % 29), {
      foods: n % 5 ? ["Chicken"] : ["Duck"],
      loggedBy: "brandon",
    });
    if (n % 4)
      add("poop", 1090 + (n % 34), { tags: [n % 10 ? "firm" : "loose"] });
    add("pee", 1220 + (n % 69), { loggedBy: "brandon" });
    if (n % 6)
      add("slumber", 1310 + (n % 67), {
        end_time: noon + (1097 + (n % 38)) * 60000,
      });
  }
  const album = [
    [
      112,
      "winnie-story.png",
      "First stop on the road trip",
      "He paused to watch the leaves tumble across the lawn.",
    ],
    [37, "winnie-wall.jpg", "", "A sunny spot by the window."],
    [
      4,
      "winnie-smile.png",
      "A visit to Texas",
      "He chose a spot right by the door.",
    ],
  ];
  for (const [i, [n, name, milestone, note]] of album.entries()) {
    const day = advanceDay(today, -n, "day");
    const timezone = i === 2 ? CENTRAL : PACIFIC;
    const [time] = wallInstants(day + "T14:10", timezone);
    const id = "tour-image-" + i;
    const data = await readFile(
      new URL("../public/photos/" + name, import.meta.url),
    );
    await stores.photos.set(home + "/" + id, data, {
      metadata: {
        type: name.endsWith(".png") ? "image/png" : "image/jpeg",
        sha256: hash(data),
        createdAt: time,
      },
    });
    events.push({
      id: "tour-moment-" + i,
      type: "moment",
      time,
      time_precision: "exact",
      timezone,
      source: "manual",
      who: "us",
      loggedBy: i === 1 ? "kim" : "brandon",
      tags: [],
      note,
      ...(milestone ? { milestone } : {}),
      photos: [
        {
          id,
          addedAt: time,
          metadata: {
            wall: day + "T14:10",
            timezone,
            capturedAt: time,
            origin: "manual",
          },
        },
      ],
    });
  }
  const doc = migrate({
    schemaVersion: 3,
    events: events.sort((a, b) => a.time - b.time),
  });
  await stores.main.setJSON(key, doc, { onlyIfNew: true });
  await checkpoint(stores, key);
}
