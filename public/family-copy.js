// A portable copy of live, shared entries. This is never a raw storage
// dump and is never used to replace the active household.
import { esc, person, TYPES } from "./app/format.js?v=4.40";
import { hasClock, recordDay } from "./care-context.js?v=4.40";
import {
  dateAt,
  labelDay,
  timeAt,
  zoneTag,
  validZone,
  PACIFIC,
} from "./time-zone.js?v=4.40";
import { icon } from "./icons.js?v=4.40";
import { sha256 } from "./snapshot.js?v=4.40";
import { saveZip } from "./zip.js?v=4.40";

const extensions = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);
const encoder = new TextEncoder();
const size = 24; // At most 60 MB of original photo files in memory at a time.
const number = (n) => n.toLocaleString("en-US");
const count = (n, single, plural = single + "s") =>
  number(n) + " " + (n === 1 ? single : plural);

export function planCopy(snapshot, at = Date.now()) {
  const { schemaVersion, revision, profile, calendar, photoAI } = snapshot;
  const events = snapshot.events
    .filter((e) => !e.deletedAt)
    .map(({ deviceId: _device, ...e }) => e);
  const photos = new Map();
  for (const e of events)
    for (const p of e.photos || []) {
      if (!photos.has(p.id))
        photos.set(p.id, {
          id: p.id,
          index: photos.size,
          part: 1 + Math.floor(photos.size / size),
        });
    }
  const shared = {
    schemaVersion,
    revision,
    profile,
    events,
    calendar,
    photoAI,
  };
  return {
    shared,
    at,
    photos,
    parts: Math.max(1, Math.ceil(photos.size / size)),
  };
}

function stamp(e) {
  if (!hasClock(e)) return "";
  const media =
    e.type === "moment" && e.photos?.length === 1 ? e.photos[0].metadata : null;
  if (
    media?.offset &&
    !media.timezone &&
    media.capturedAt === e.time &&
    media.wall
  )
    return media.wall.slice(11, 16) + " UTC" + media.offset;
  const zone = validZone(e.timezone) ? e.timezone : PACIFIC;
  let time =
    (e.time_precision === "approx" ? "About " : "") + timeAt(e.time, zone);
  if (e.end_time > e.time && Number.isFinite(e.end_time)) {
    const end = dateAt(e.end_time, zone);
    time +=
      " – " +
      (end !== dateAt(e.time, zone) ? end + " " : "") +
      timeAt(e.end_time, zone);
  }
  return time + " " + zoneTag(zone, e.time);
}

function offlineReader(plan, part, images) {
  const { shared, at, parts, photos } = plan;
  const days = new Map();
  for (const e of shared.events) {
    const day = recordDay(e);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(e);
  }
  const ordered = [...days.keys()].sort().reverse();
  const row = (e) => {
    const title = e.milestone || e.careTitle || TYPES[e.type]?.[1] || e.type;
    const context = [stamp(e), person(e.loggedBy), e.location].filter(Boolean);
    const details = [e.foods?.join(" + "), e.note].filter(Boolean);
    const pictures = (e.photos || []).map((photo) => {
      const p = photos.get(photo.id),
        image = images.get(photo.id);
      return image
        ? `<a href="${image.file}"><img loading="lazy" src="${image.file}" alt="Photo ${p.index + 1}"></a>`
        : `<span>Photo ${p.index + 1} in part ${p.part}</span>`;
    });
    const words = ["brandon", "kim"]
      .map((who) =>
        e.recollections?.[who]?.text
          ? `<blockquote><b>${person(who)}</b> ${esc(e.recollections[who].text)}</blockquote>`
          : "",
      )
      .join("");
    return `<article><strong>${esc(title)}</strong> <small>${context.map(esc).join(" / ")}</small>
      ${details.map((d) => "<p>" + esc(d) + "</p>").join("")}
      ${pictures.length ? `<div>${pictures.join("")}</div>` : ""}${words}</article>`;
  };
  let month = "";
  const links = [];
  const log = ordered
    .map((day) => {
      let heading = "";
      if (month !== day.slice(0, 7)) {
        month = day.slice(0, 7);
        const label = new Date(month + "-01T12:00Z").toLocaleDateString(
          "en-US",
          { month: "long", year: "numeric", timeZone: "UTC" },
        );
        const id = "month-" + links.length;
        links.push(`<a href="#${id}">${esc(label)}</a>`);
        heading = `<h2 id="${id}">${esc(label)}</h2>`;
      }
      return `${heading}<h3>${esc(labelDay(day))}</h3>${days
        .get(day)
        .sort((a, b) => a.time - b.time)
        .map(row)
        .join("")}`;
    })
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' file:">
    <title>Winnie’s log</title>
    <style>
    *{box-sizing:border-box} body{margin:0 auto;max-width:760px;padding:16px;font:16px/1.5 system-ui,sans-serif;background:#eef1fb;color:#22264a;overflow-wrap:anywhere}
    header{padding:20px;background:#22264a;color:white}h1{margin:0;font-size:34px;color:#ffdc6a}svg{width:26px;height:26px}
    header p{margin:.4em 0}nav{display:flex;gap:8px 16px;flex-wrap:wrap;padding:16px 0}a{font-weight:600;color:inherit}
    h2{border-bottom:4px solid;padding:10px 0}h3{margin:24px 0 6px}article{padding:12px 16px;background:white;border-bottom:1px solid #c5c9df;break-inside:avoid}
    article p,blockquote{white-space:pre-wrap;margin:4px 0}blockquote{border-left:4px solid #ffdc6a;padding-left:10px}
    article div{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;margin-top:8px}
    small{display:block;color:#505980}img{max-width:100%;width:180px;height:auto;display:block}
    @media print{nav{display:none}header,h1{color:#22264a}}
    </style></head><body><header><h1>${icon("walk")} Winnie’s log</h1>
    <p>${count(shared.events.length, "entry", "entries")} across ${count(days.size, "day")}</p>
    <p>Private family copy from ${esc(dateAt(at))}. ${count(images.size, "photo")} in part ${part} of ${parts}.</p></header>
    <nav>${links.join("")}</nav>${log || "<p>No saved entries yet.</p>"}</body></html>`;
}

export async function makePart(plan, part, getPhoto, progress = () => {}) {
  if (!Number.isInteger(part) || part < 1 || part > plan.parts)
    throw Error("Choose a part.");
  const files = [],
    images = new Map();
  const batch = [...plan.photos.values()].filter((item) => item.part === part);
  let bytes = 0;
  progress(0, batch.length);
  // One private read at a time. Reject the entire part on any interruption.
  for (const p of batch) {
    const media = await getPhoto(p.id);
    const extension = extensions.get(media.type);
    bytes += media.bytes?.length || 0;
    if (
      !extension ||
      !media.bytes?.length ||
      bytes > 60000000 ||
      (await sha256(media.bytes)) !== media.sha256
    )
      throw Error("Couldn’t verify a photo.");
    const file =
      "photos/" + String(p.index + 1).padStart(6, "0") + "." + extension;
    images.set(p.id, {
      id: p.id,
      file,
      sha256: media.sha256,
      bytes: media.bytes.length,
    });
    files.push([file, media.bytes]);
    progress(images.size, batch.length);
  }
  const exportedAt = new Date(plan.at).toISOString();
  const history = encoder.encode(
    JSON.stringify({ exportedAt, shared: plan.shared }, null, 2),
  );
  const reader = encoder.encode(offlineReader(plan, part, images));
  const manifest = {
    format: "winnie-family-copy",
    version: 1,
    exportedAt,
    revision: plan.shared.revision,
    part,
    parts: plan.parts,
    entries: plan.shared.events.length,
    photoCount: plan.photos.size,
    photos: [...images.values()],
    sha256: {
      "history.json": await sha256(history),
      "Winnie.html": await sha256(reader),
    },
  };
  files.push(
    ["Winnie.html", reader],
    ["history.json", history],
    ["contents.json", JSON.stringify(manifest, null, 2)],
  );
  return saveZip(files, plan.at);
}
