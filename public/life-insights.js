import {
  BIRTHDAY,
  recordDay,
  selectedPhotos,
  usable,
  toileting,
  eraFor,
  destinationCollections,
} from "./lifetime.js?v=4.40";

import { logSummary } from "./log-summary.js?v=4.40";
import { viewDay } from "./time-zone.js?v=4.40";

const median = (values) => {
  const a = values.toSorted((x, y) => x - y),
    n = a.length;
  return n ? (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2 : null;
};
const formats = new Map();
function hourOf(e) {
  if (
    ["day", "date", "unknown", "interval"].includes(e.time_precision) ||
    e.provenance?.uncertainType
  )
    return null;
  const zone = e.timezone || "America/Los_Angeles";
  try {
    if (!formats.has(zone))
      formats.set(
        zone,
        new Intl.DateTimeFormat("en-US", {
          timeZone: zone,
          hour: "numeric",
          hourCycle: "h23",
        }),
      );
    return Number(formats.get(zone).format(e.time));
  } catch {
    return null;
  }
}
export function lifetimeInsights(events, now = Date.now()) {
  // An original calendar date can already be tomorrow on the main clock.
  // Keep its original month without including future instants.
  const latestLocalDay = new Date(now+86400000).toISOString().slice(0,10);
  let today = viewDay(now);
  for (const row of events) {
    if (usable(row) && Number.isFinite(row.time) && row.time <= now) {
      const day = recordDay(row);
      if (day>today && day<=latestLocalDay) today = day;
    }
  }
  const end = today.slice(0, 7),
    months = [];
  for (
    let d = new Date(BIRTHDAY.slice(0, 7) + "-01T12:00Z");
    d.toISOString().slice(0, 7) <= end;
    d.setUTCMonth(d.getUTCMonth() + 1)
  ) {
    const month = d.toISOString().slice(0, 7);
    months.push({
      month,
      days: new Set(),
      rows: [],
      photos: [],
      places: [],
      cumulativePlaces: 0,
      indoor: 0,
      outdoor: 0,
      unknown: 0,
      accidents: 0,
      pee: { counts: new Map(), bins: Array(12).fill(0), timed: 0 },
      poop: { counts: new Map(), bins: Array(12).fill(0), timed: 0 },
      nights: [],
      nightIds: [],
    });
  }
  const index = new Map(months.map((m) => [m.month, m]));
  const rows = events.filter(
    (e) =>
      usable(e) &&
      Number.isFinite(e.time) &&
      e.time <= now &&
      recordDay(e) >= BIRTHDAY &&
      recordDay(e) <= today,
  );
  for (const e of rows) {
    const day = recordDay(e),
      m = index.get(day.slice(0, 7));
    if (!m) continue;
    m.rows.push(e);
    if (
      ["pee", "poop", "meal"].includes(e.type) &&
      !e.provenance?.uncertainType
    )
      m.days.add(day);
    if (["pee", "poop"].includes(e.type) && !e.provenance?.uncertainType) {
      const p = m[e.type];
      p.counts.set(day, (p.counts.get(day) || 0) + 1);
      const h = hourOf(e);
      if (h !== null) {
        p.bins[Math.floor(h / 2)]++;
        p.timed++;
      }
      const t = toileting(e);
      m[t.setting]++;
      if (t.accident) m.accidents++;
    }
    if (
      e.type === "slumber" &&
      hourOf(e) !== null &&
      Number.isFinite(e.end_time) &&
      e.end_time <= now
    ) {
      const hours = (e.end_time - e.time) / 36e5;
      if (hours > 0 && hours <= 24) {
        m.nights.push(hours);
        m.nightIds.push(e.id);
      }
    }
  }
  for (const p of selectedPhotos(rows))
    if (p.time <= now && p.day >= BIRTHDAY && p.day <= today)
      index.get(p.day.slice(0, 7))?.photos.push(p);
  for (const place of destinationCollections(rows)) {
    const first = [...place.days]
      .filter((d) => d >= BIRTHDAY && d <= today)
      .sort()[0];
    if (first)
      index
        .get(first.slice(0, 7))
        ?.places.push({ key: place.key, name: place.name, day: first });
  }
  let cumulative = 0;
  for (const m of months) {
    cumulative += m.places.length;
    m.cumulativePlaces = cumulative;
    m.era = eraFor({ time: Date.parse(m.month + "-15T12:00Z") });
    m.pee.median = median([...m.pee.counts.values()]);
    m.poop.median = median([...m.poop.counts.values()]);
    m.nightMedian = median(m.nights);
    const last = new Date(
      Number(m.month.slice(0, 4)),
      Number(m.month.slice(5)),
      0,
    ).getDate();
    const firstDay = m.month === BIRTHDAY.slice(0, 7) ? 25 : 1;
    m.elapsedDays =
      (m.month === end ? Number(today.slice(8)) : last) - firstDay + 1;
  }
  return { months, today, rows };
}

// Each month has the same scale. Counts and sources travel together even
// when one of two series has no logs. Photos belong to the capture month.
export function monthProfile(months, topic, now = Date.now()) {
  const topics = {
    bathroom:["pee","poop"], sleep:["slumber"], memories:["photos"],
  };
  const types = topics[topic] || [topic];
  const labels = {
    pee:"Pee",poop:"Poop",meal:"Meals",walk:"Walks",
    grooming:"Grooming",slumber:"Nights",photos:"Photos",
  };
  const unit = {
    sleep:"Median length of completed night logs",
    walk:"Median length of completed walks",
    grooming:"Grooming entries each month",
    memories:"Selected photos by capture date",
  }[topic] || "Median logs per day with that activity";
  const points = months.map(m=>{
    const summary = logSummary(m.rows,now);
    const values = types.map(type=>{
      const rows = summary.types.get(type) || [];
      const ids = rows.map(row=>row.id);
      const days = new Map();
      for (const row of rows) {
        const day = recordDay(row);
        days.set(day,(days.get(day)||0)+1);
      }
      if (type==="photos") return {
        ids:[...new Set(m.photos.map(p=>p.event.id))],
        sample:m.photos.length,value:m.photos.length || null,
      };
      if (type==="slumber") return { ids:m.nightIds, sample:m.nights.length,
        value:m.nightMedian===null ? null : m.nightMedian*60 };
      if (type==="walk") return {ids:summary.walks.rows.map(w=>w.id),
        sample:summary.walks.rows.length,value:summary.walks.median};
      if (type==="grooming") return {ids,sample:days.size,value:ids.length || null};
      return {ids,sample:days.size,value:median([...days.values()])};
    });
    return {month:m.month,era:m.era,values};
  });
  const ceiling = Math.max(1, Math.ceil(Math.max(...points.flatMap(p=>p.values.map(v=>v.value || 0)))));
  return {topic,unit,points,ceiling,labels:types.map(t=>labels[t]),types,
    duration:["sleep","walk"].includes(topic)};
}
