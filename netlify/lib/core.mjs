import { hasClock, mealContext, nearbyMedLogs } from "../../public/care-context.js";
import { validZone } from "../../public/time-zone.js";
import { validatePhotoMetadata } from '../../public/photo-fields.js';
import { validateMemoryLibrary } from '../../public/photo-discovery.js';
import { winniePhotos } from '../../public/keepsakes.js';
import { publicPhotoAI } from './photo-ai.mjs';
import { validateFridge } from "../../public/fridge-model.js";
import { validatePantry } from "../../public/pantry.js";
import { validateSupplies } from "../../public/routine.js";
import {
  validateCarePlans,
  planState,
  completionId,
  validDay,
} from "../../public/care-plans.js";
import { writeMetadata } from "./household.mjs";
import { beforeChange, currentStream, recordChange, changesSince } from "./changes.mjs";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { validateTrainerImport, normalizeFood } from "../../public/everyday.js";

export const hash = (value) =>
  createHash("sha256")
    .update(
      typeof value === "string" || Buffer.isBuffer(value)
        ? value
        : JSON.stringify(value),
    )
    .digest("hex");
export const TYPES = [
  "pee",
  "poop",
  "meal",
  "enrichment",
  "medication",
  "vomit",
  "nap",
  "slumber",
  "walk",
  "outing",
  "episode",
  "appointment",
  "travel",
  "covered_gap",
  "note",
  "moment",
  "grooming",
];
const SLEEP = ["nap", "slumber"];
export class Fault extends Error {
  constructor(status, message, detail = {}) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}
export function assert(ok, message, status = 400, detail) {
  if (!ok) throw new Fault(status, message, detail);
}
export function validId(id) {
  return (
    typeof id === "string" &&
    /^[a-zA-Z0-9_-]{1,100}$/.test(id) &&
    !["__proto__", "constructor", "prototype"].includes(id)
  );
}
export function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, stable(value[k])]),
    );
  return value;
}
export function migrate(raw, now = Date.now()) {
  assert(
    raw && Array.isArray(raw.events),
    "The existing log could not be read.",
    503,
  );
  const ids = new Set();
  for (const e of raw.events) {
    assert(
      validId(e.id) && !ids.has(e.id),
      "History needs review before upgrading: invalid or duplicate IDs.",
      409,
    );
    ids.add(e.id);
  }
  // Every legacy field stays intact. New provenance is separate from old who/source fields.
  return {
    schemaVersion: 4,
    revision: 1,
    events: raw.events.map((e) => ({ ...e, revision: 1 })),
    devices: {},
    receipts: {},
    jobs: {},
    profile: { revision: 1, routine: "", goal: "", withPerson: "" },
    migratedAt: now,
    migration: {
      count: raw.events.length,
      sha256: hash(stable(raw)),
      version: 1,
    },
  };
}
export function snapshot(doc, {base, stream} = {}) {
  const delta = changesSince(doc, base, stream);
  const data = {
    schemaVersion: 4,
    revision: doc.revision,
    stream: currentStream(doc),
    ...(delta ? {delta:true, base, count:doc.events.length, rows:delta.rows} : {
      events: doc.events, migration: doc.migration,
    }),
    usage: Object.fromEntries(
      ["brandon", "kim"].map((p) => [
        p,
        doc.events.filter((e) => !e.deletedAt && e.loggedBy === p).length,
      ]),
    ),
  };
  const included = name => !delta || delta.fields.has(name);
  if (included("profile")) data.profile = doc.profile;
  if (included("calendar")) data.calendar = doc.calendar || null;
  if (included("photoAI")) data.photoAI = publicPhotoAI(doc);
  if (included("devices")) data.devices = Object.values(doc.devices).map(
      ({ id, person, name, created, revoked, subscription }) => ({
        id,
        person,
        name,
        created,
        revoked,
        notifications: !!subscription,
      }),
    );
  return data;
}
export function authenticate(doc, token) {
  const [id,secret,...extra] = (typeof token==="string" ? token : "").split(".");
  const device = validId(id) && Object.hasOwn(doc.devices,id) && doc.devices[id];
  const digest = hash(secret || "");
  assert(
    device && device.id===id && !extra.length && /^[a-zA-Z0-9_-]{40,100}$/.test(secret) &&
      !device.revoked && /^[a-f0-9]{64}$/.test(device.tokenHash) &&
      timingSafeEqual(Buffer.from(device.tokenHash), Buffer.from(digest)),
    "Please reconnect this device.",
    401,
  );
  return device;
}
function eventFields(input, old = {}) {
  assert(
    input && typeof input === "object" && !Array.isArray(input),
    "Invalid event details.",
  );
  const allowed = [
    "type",
    "time",
    "end_time",
    "time_precision",
    "timezone",
    "tags",
    "who",
    "location",
    "note",
    "retroactive",
    "subkind",
    "kind",
    "enrichment_kind",
    "episode_kind",
    "appointment_kind",
    "signal",
    "foods",
    "calendarVisitId",
    "placePin",
    "carePlanId",
    "careDue",
    "careTitle",
    "historical",
    "provenance",
    "analysisExcluded",
    "milestone",
  ];
  const fields = Object.fromEntries(
    allowed.filter((k) => Object.hasOwn(input, k)).map((k) => [k, input[k]]),
  );
  if (Object.hasOwn(fields, "placePin") && fields.placePin !== null) {
    const p = fields.placePin;
    assert(
      p &&
        Number.isFinite(p.lat) &&
        Math.abs(p.lat) <= 90 &&
        Number.isFinite(p.lng) &&
        Math.abs(p.lng) <= 180 &&
        Number.isFinite(p.accuracy) &&
        p.accuracy >= 0 &&
        Number.isFinite(p.capturedAt) &&
        p.capturedAt > 0 &&
        p.capturedAt <= Date.now() + 60000,
      "Invalid place pin.",
    );
    fields.placePin = {
      lat: p.lat,
      lng: p.lng,
      accuracy: p.accuracy,
      capturedAt: p.capturedAt,
    };
  }
  for (const key of ['historical', 'analysisExcluded'])
    if (Object.hasOwn(fields, key)) assert(typeof fields[key] === 'boolean', 'Invalid history flag.');
  if (Object.hasOwn(fields, 'provenance'))
    assert(fields.provenance && typeof fields.provenance === 'object' && JSON.stringify(fields.provenance).length <= 12000, 'Invalid source note.');
  if (Object.hasOwn(fields, 'milestone'))
    assert(fields.milestone === null || (typeof fields.milestone === 'string' && fields.milestone.trim().length > 0 && fields.milestone.length <= 120), 'Name this milestone in 120 characters or fewer.');
  const event = { ...old, ...fields };
  if (old.carePlanId)
    assert(
      !["carePlanId", "careDue"].some(
        (k) => Object.hasOwn(fields, k) && fields[k] !== old[k],
      ),
      "The original care link must be preserved.",
    );
  if (event.carePlanId) {
    assert(
      validId(event.carePlanId) &&
        validDay(event.careDue) &&
        typeof event.careTitle === "string" &&
        event.careTitle.length <= 200,
      "Invalid care completion.",
    );
    assert(event.time <= Date.now(), "Completed care cannot be in the future.");
  }
  for (const key of [
    "type",
    "time_precision",
    "timezone",
    "who",
    "location",
    "note",
    "subkind",
    "kind",
    "enrichment_kind",
    "episode_kind",
    "appointment_kind",
    "signal",
    "calendarVisitId",
    "carePlanId",
    "careDue",
    "careTitle",
  ])
    if (Object.hasOwn(fields, key))
      assert(typeof fields[key] === "string", "Invalid event text.");
  if(fields.timezone) assert(validZone(fields.timezone),"Choose a valid time zone.");
  if(Object.hasOwn(fields,"time_precision")) assert(
    ["exact","minute","approx","unknown","day","date","interval"].includes(fields.time_precision),
    "Choose a valid time or a date without a time.",
  );
  if(Object.hasOwn(fields,"retroactive"))assert(typeof fields.retroactive==="boolean","Invalid history flag.");
  if(fields.provenance?.calendarDate)assert(validDay(fields.provenance.calendarDate),"Choose a valid date.");
  assert(TYPES.includes(event.type), "Choose an event type.");
  if (event.type === "grooming") {
    // Grooming names what was done. Free text up to 60 characters; a care-plan
    // completion keeps the plan title, which the plan rules already cap at 200.
    if (typeof fields.careTitle === "string")
      fields.careTitle = event.careTitle = fields.careTitle.trim();
    assert(
      typeof event.careTitle === "string" &&
        event.careTitle.length > 0 &&
        (event.carePlanId || event.careTitle.length <= 60),
      "Name the grooming in 60 characters or fewer.",
    );
  }
  if (Object.hasOwn(fields, "foods")) {
    assert(
      Array.isArray(fields.foods) &&
        fields.foods.length <= 12 &&
        fields.foods.every(
          (f) => typeof f === "string" && f.trim().length > 0 && f.length <= 40,
        ),
      "Choose food names under 40 characters.",
    );
    fields.foods = [...new Set(fields.foods.map(normalizeFood))];
  }
  assert(
    Number.isFinite(event.time) &&
      event.time > 0 &&
      event.time <= Date.now() + 86400000,
    "Choose a valid event time.",
  );
  if (event.end_time != null)
    assert(
      Number.isFinite(event.end_time) &&
        event.end_time >= event.time &&
        event.end_time <= Date.now() + 86400000,
      "The end must be after the start.",
    );
  assert(
    !event.tags ||
      (Array.isArray(event.tags) &&
        event.tags.length <= 30 &&
        event.tags.every((t) => typeof t === "string" && t.length < 100)),
    "Invalid tags.",
  );
  for (const [key, value] of Object.entries(fields))
    if (typeof value === "string")
      assert(
        value.length <= (key === "note" ? 10000 : 500),
        "This text is too long.",
      );
  assert(
    ["us", "trainer", "sitter", "unknown"].includes(event.who || "us"),
    "Choose who provided care.",
  );
  return fields;
}
function ensureActivity(doc, event) {
  if (
    !event.deletedAt &&
    !event.historical &&
    event.end_time == null &&
    (SLEEP.includes(event.type) || event.type === "walk")
  ) {
    const other = doc.events.find(
      (e) =>
        e.id !== event.id &&
        !e.deletedAt &&
        !e.historical &&
        e.end_time == null &&
        (SLEEP.includes(event.type)
          ? SLEEP.includes(e.type)
          : e.type === "walk"),
    );
    assert(
      !other,
      SLEEP.includes(event.type)
        ? "A sleep is already started. Review it before starting another."
        : "A walk is already started.",
      409,
      { current: other },
    );
  }
}
export function applyCommand(doc, command, device, now = Date.now()) {
  assert(
    command?.protocol === 4 && validId(command.operationId),
    "Update Winnie to continue.",
    426,
  );
  assert(command.payload===undefined || (command.payload && typeof command.payload==="object" && !Array.isArray(command.payload)),
    "Invalid action details.");
  const digest = hash(stable(command));
  const prior = Object.hasOwn(doc.receipts,command.operationId) && doc.receipts[command.operationId];
  if (prior) {
    assert(
      prior.digest === digest && prior.deviceId === device.id,
      "This action ID was already used.",
      409,
    );
    return { duplicate: true, receipt: prior };
  }
  const { kind, eventId, payload = {}, expectedRevision } = command;
  let event = doc.events.find((e) => e.id === eventId);
  let notify = false;
  if (kind === "profile") {
    assert(
      expectedRevision === doc.profile.revision,
      "Shared settings changed. Review the latest version.",
      409,
      { current: doc.profile },
    );
    if (Object.hasOwn(payload, 'memoryLibrary')) {
      const ids = new Set(doc.events.filter(e=>!e.deletedAt).flatMap(e=>winniePhotos(e).map(p=>p.id)));
      try { doc.profile.memoryLibrary = validateMemoryLibrary(payload.memoryLibrary, ids); }
      catch (error) { throw new Fault(400, error.message); }
    }
    if (Object.hasOwn(payload, 'cgcMemory')) {
      const link = payload.cgcMemory;
      assert(link && typeof link === 'object' && validId(link.eventId) && validId(link.photoId), 'Choose a saved graduation photo.');
      const source = doc.events.find(e => e.id === link.eventId && !e.deletedAt);
      assert(source?.photos?.some(p => p.id === link.photoId), 'This graduation photo is no longer available.');
      doc.profile.cgcMemory = { eventId:link.eventId, photoId:link.photoId };
    }
    if (Object.hasOwn(payload, 'storyCovers')) {
      const covers = payload.storyCovers;
      assert(covers && typeof covers === 'object' && !Array.isArray(covers) && Object.keys(covers).length <= 300, 'Invalid story covers.');
      assert(Object.entries(covers).every(([month, id]) => /^\d{1,3}$/.test(month) && (id === null || validId(id))), 'Invalid story cover.');
      doc.profile.storyCovers = covers;
    }
    if (Object.hasOwn(payload, 'historyArchive')) {
      const value=payload.historyArchive;
      assert(value && typeof value==='object' && typeof value.batch==='string' && Array.isArray(value.held) && value.held.length<=500 && value.held.every(row=>typeof row.raw==='string' && row.raw.length<=10000) && JSON.stringify(value).length<=100000, 'Invalid history source archive.');
      doc.profile.historyArchive=value;
    }
    if (Object.hasOwn(payload, "roomOutfit")) {
      assert(['bandanna', 'harness', 'stripes'].includes(payload.roomOutfit), 'Choose an available outfit.');
      doc.profile.roomOutfit = payload.roomOutfit;
    }
    if (Object.hasOwn(payload, "carePlans")) {
      try {
        doc.profile.carePlans = validateCarePlans(payload.carePlans);
      } catch (err) {
        throw new Fault(400, err.message);
      }
    }
    if (Object.hasOwn(payload, "trainerSchedule")) {
      try {
        doc.profile.trainerSchedule = validateTrainerImport(
          payload.trainerSchedule,
        );
      } catch (err) {
        throw new Fault(400, err.message);
      }
    }
    if (Object.hasOwn(payload, "supplies")) {
      try {
        doc.profile.supplies = validateSupplies(payload.supplies);
      } catch (err) {
        throw new Fault(400, err.message);
      }
    }
    if (Object.hasOwn(payload, "pantry")) {
      try {
        doc.profile.pantry = validatePantry(payload.pantry);
      } catch (err) {
        throw new Fault(400, err.message);
      }
    }
    if (Object.hasOwn(payload, "fridge")) {
      try {
        doc.profile.fridge = validateFridge(payload.fridge);
      } catch (err) {
        throw new Fault(400, err.message);
      }
    }
    if (Object.hasOwn(payload, "nextCare")) {
      const p = payload.nextCare;
      assert(
        p === null ||
          (p &&
            typeof p.label === "string" &&
            p.label.trim().length > 0 &&
            p.label.length <= 200 &&
            (p.dueAt === null || (Number.isFinite(p.dueAt) && p.dueAt > 0)) &&
            ["", "brandon", "kim"].includes(p.claimedBy)),
        "Choose a next step, valid time, and person.",
      );
      doc.profile.nextCare =
        p === null
          ? null
          : { label: p.label.trim(), dueAt: p.dueAt, claimedBy: p.claimedBy };
    }
    for (const field of ["routine", "goal", "withPerson"])
      if (Object.hasOwn(payload, field)) {
        assert(
          typeof payload[field] === "string" && payload[field].length <= 2000,
          "Keep your shared plan under 2,000 characters.",
        );
        if (field === "withPerson")
          assert(
            ["", "brandon", "kim"].includes(payload[field]),
            "Choose a person.",
          );
        doc.profile[field] = payload[field];
        if (field === "routine") {
          doc.profile.routineUpdatedBy = device.person;
          doc.profile.routineUpdatedAt = now;
        }
      }
    doc.profile.revision++;
    doc.profile.updatedBy = device.person;
    doc.profile.updatedAt = now;
  } else {
    assert(validId(eventId), "Invalid event ID.");
    if (kind === "create" || kind === "recover") {
      assert(
        !event,
        "This entry already exists. Review it before adding it again.",
        409,
        { current: event },
      );
      if (kind === "recover") {
        assert(
          payload.id === eventId &&
            typeof payload.type === "string" &&
            Number.isFinite(payload.time),
          "This saved entry needs review.",
        );
        assert(JSON.stringify(payload).length <= 30000, "Entry too large.");
        // Explicit recovery preserves historical fields, including unusual durations. Never sends a new-care push.
        event = {
          ...payload,
          id: eventId,
          revision: 1,
          recoveredAt: now,
          recoveredBy: device.person,
        };
        delete event.deletedAt;
        delete event.loggedBy;
        delete event.deviceId;
        delete event.photos;
      } else {
        // The picker can only check the copy already on the phone. Check
        // again under the write lock, including after a long offline delay.
        if (["meal", "medication"].includes(payload.type) &&
            Object.hasOwn(payload, "checkedNearby") && hasClock(payload)) {
          const seen = payload.checkedNearby;
          assert(Array.isArray(seen) && seen.every(pair => Array.isArray(pair) &&
            typeof pair[0] === "string" && Number.isInteger(pair[1])),
            "Check the recent entries again.");
          const acknowledged = new Map(seen);
          const remaining = acknowledged.size
            ? doc.events.filter(e => acknowledged.get(e.id) !== e.revision)
            : doc.events;
          const meal = payload.type === "meal";
          const other = meal
            ? mealContext(remaining, device.person, payload.time, Infinity).overlap
            : nearbyMedLogs(remaining, payload.time, Infinity)[0];
          assert(!other, meal
            ? "Another meal was logged within 15 minutes. Is this a separate meal?"
            : "Another medication entry was logged within 15 minutes. Is this a separate entry?",
            409, { current: other });
        }
        // Optional precondition for the one-tap shortcut only. A second
        // phone can have served a meal since the last poll. Check under
        // the same write transaction, before creating or notifying anyone.
        if (payload.type === "meal" && Object.hasOwn(payload, "repeatOf")) {
          let last = null;
          for (const row of doc.events) {
            if (row.type === "meal" && !row.deletedAt && Number.isFinite(row.time) &&
                row.time <= payload.time + 60000 && (!last || row.time > last.time)) last = row;
          }
          assert(
            last && last.id === payload.repeatOf && payload.time - last.time >= 4 * 3600000 &&
            last.foods?.length === 1 && payload.foods?.length === 1 &&
            normalizeFood(last.foods[0]) === normalizeFood(payload.foods[0]) &&
            !doc.profile.pantry?.hiddenFoods?.some(name => normalizeFood(name) === normalizeFood(payload.foods[0])),
            "The last meal or food changed. Check before recording a separate meal.",
            409,
            { current: last || doc.events.find(e => e.id === payload.repeatOf) },
          );
        }
        if (payload.carePlanId) {
          const plan = doc.profile.carePlans?.find(
            (p) => p.id === payload.carePlanId,
          );
          assert(
            plan && !plan.paused,
            "This care plan is unavailable. Refresh Care.",
            409,
          );
          const state = planState(plan, doc.events, now);
          assert(
            state.due === payload.careDue &&
              eventId === completionId(plan, state.due),
            "This care occurrence changed. Refresh Care before completing it.",
            409,
          );
          assert(
            !state.done || payload.time > state.done.time,
            "Complete this occurrence after the previous one.",
          );
        }
        event = {
          ...eventFields(payload),
          id: eventId,
          created: now,
          source: "manual",
          revision: 1,
          loggedBy: device.person,
          deviceId: device.id,
          photos: [],
        };
        ensureActivity(doc, event);
        notify = true;
      }
      doc.events.push(event);
    } else {
      assert(event, "This entry is missing.", 404);
      assert(
        ["react", "recollect"].includes(kind) || event.revision === expectedRevision,
        "This entry changed on another device. Review both versions.",
        409,
        { current: event },
      );
      assert(
        !event.deletedAt || kind === "restore",
        "This entry was removed. Restore it explicitly to keep it.",
        409,
        { current: event },
      );
      if (kind === "recollect") {
        assert(typeof payload.text === 'string' && payload.text.length <= 1200 && typeof payload.previous === 'string', 'Keep your recollection to 1,200 characters.');
        const priorText = event.recollections?.[device.person]?.text || '';
        assert(priorText === payload.previous, 'Your recollection changed on another device. Reopen it to see the latest words.', 409, {current:event});
        event.recollections ||= {};
        if (payload.text.trim()) event.recollections[device.person] = {text:payload.text.trim(),at:now};
        else delete event.recollections[device.person];
      } else if (kind === "react") {
        assert(
          ["", "❤️", "😂", "👏"].includes(payload.emoji),
          "Choose an available reaction.",
        );
        event.reactions ||= {};
        notify =
          !!payload.emoji &&
          event.reactions[device.person]?.emoji !== payload.emoji;
        if (payload.emoji)
          event.reactions[device.person] = { emoji: payload.emoji, at: now };
        else delete event.reactions[device.person];
      } else if (kind === "edit") {
        const updated = { ...event, ...eventFields(payload, event) };
        ensureActivity(doc, updated);
        notify =
          event.end_time == null &&
          updated.end_time != null &&
          (SLEEP.includes(event.type) || event.type === "walk");
        Object.assign(event, updated);
      } else if (kind === "delete") {
        event.deletedAt = now;
        notify = true;
      } else if (kind === "restore") {
        if (event.carePlanId && event.deletedAt) {
          const plan = doc.profile.carePlans?.find(p => p.id === event.carePlanId);
          assert(plan && !plan.paused && planState(plan, doc.events, now).due === event.careDue,
            "This care occurrence changed. Refresh Care before restoring it.", 409);
        }
        delete event.deletedAt;
        ensureActivity(doc, event);
      } else if (kind === "attach") {
        assert(validId(payload.photoId), "Invalid photo.");
        let metadata;
        try { metadata = validatePhotoMetadata(payload.metadata); } catch (error) { throw new Fault(400, error.message); }
        event.photos ||= [];
        assert(event.photos.length < 20, "This moment already has 20 photos.");
        if (!event.photos.some((p) => p.id === payload.photoId)) {
          event.photos.push({
            id: payload.photoId,
            ...(metadata ? {metadata} : {}),
            addedAt: now,
            addedBy: device.person,
          });
          notify = true;
        }
      } else if (kind === "photoMetadata") {
        const photo=event.photos?.find(p=>p.id===payload.photoId);
        assert(photo, 'This photo is no longer attached.', 409);
        try { photo.metadata=validatePhotoMetadata(payload.metadata); } catch(error) { throw new Fault(400,error.message); }
      } else if (kind === "keepPhoto") {
        assert(typeof payload.keep === "boolean", "Choose whether to keep this photo.");
        const photo = event.photos?.find(p => p.id === payload.photoId);
        assert(photo, "This photo is no longer attached.", 409);
        photo.keepsake = payload.keep;
      } else if (kind === "removePhoto")
        event.photos = (event.photos || []).filter(
          (p) => p.id !== payload.photoId,
        );
      else throw new Fault(400, "Unknown action.");
      event.revision++;
      event.updatedAt = now;
      event.editedBy = device.person;
    }
  }
  doc.revision++;
  const receipt = {
    operationId: command.operationId,
    digest,
    deviceId: device.id,
    revision: event?.revision || doc.profile.revision,
    committedAt: now,
    eventId,
  };
  doc.receipts[command.operationId] = receipt;
  if (notify && !event?.historical) {
    const recipient = device.person === "kim" ? "brandon" : "kim";
    for (const target of Object.values(doc.devices).filter(
      (d) => !d.revoked && d.person === recipient && d.subscription,
    )) {
      const id = `${command.operationId}_${target.id}`;
      doc.jobs[id] = {
        id,
        eventId,
        actor: device.person,
        recipient: target.id,
        kind,
        ...(kind === "react" ? { emoji: payload.emoji } : {}),
        ...(event.type === "grooming" && kind !== "attach"
          ? { careTitle: event.careTitle }
          : {}),
        action:
          kind === "attach"
            ? "added"
            : kind === "edit"
              ? "ended"
              : kind === "delete"
                ? "removed"
                : "logged",
        type: kind === "attach" ? "photo" : event.type,
        time: kind === "edit" ? event.end_time : event.time,
        createdAt: now,
        attempts: 0,
        nextAt: now,
        status: "pending",
      };
    }
  }
  return { receipt };
}

export async function transact(store, key, change, attempts = 12, initial) {
  for (let i = 0; i < attempts; i++) {
    const row = i === 0 && initial ? initial : await store.getWithMetadata(key, { type: "json" });
    assert(row, "Shared log not found. Reconnect this device.", 404);
    assert(
      row.etag,
      "Storage did not return a version. Your action remains pending.",
      503,
    );
    const before = beforeChange(row.data);
    const result = await change(row.data);
    if (result?.duplicate) return { doc: row.data, etag: row.etag, ...result };
    recordChange(before, row.data);
    const metadata = writeMetadata(row.data);
    const write = await store.setJSON(key, row.data, { onlyIfMatch: row.etag, metadata });
    if (write.modified) {
      assert(write.etag, "Storage did not confirm a write version.", 503);
      return { doc: row.data, etag: write.etag, ...result };
    }
    await new Promise((r) =>
      setTimeout(r, Math.random() * Math.min(15 * (i + 1), 120)),
    );
  }
  throw new Fault(
    503,
    "Still syncing. Your action is safe on this device; retry shortly.",
  );
}
export const operationId = () => randomUUID();
