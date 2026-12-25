// A bounded journal of *identities*, never copies of notes or credentials.
// The journal and the edit share the same conditional write. Losing the
// journal is safe: a phone can always read the full public snapshot.
import { randomUUID } from "node:crypto";

const limit = 128;
const maxIds = 512;
const sections = ["profile", "devices", "calendar", "photoAI"];

// A revisioned event is updated in place, appended, or tombstoned. Capture
// the order as well as the revisions so a future reorder forces a reset.
// Section strings stay in this invocation and are never written to the log.
export function beforeChange(doc) {
  return {
    revision: doc.revision,
    events: doc.events.map((e) => [e.id, e.revision, !!e.photos?.length]),
    sections: sections.map((name) => JSON.stringify(doc[name])),
  };
}

export function currentStream(doc) {
  return doc.changes?.through === doc.revision ? doc.changes.stream : null;
}

export function recordChange(before, doc) {
  if (doc.revision === before.revision) return;
  const journal =
    doc.changes?.through === before.revision &&
    Array.isArray(doc.changes.entries)
      ? doc.changes
      : { stream: randomUUID(), entries: [] };
  const ids = [];
  let reset = doc.events.length < before.events.length;
  let photos = false;
  for (let i = 0; i < doc.events.length && !reset; i++) {
    const e = doc.events[i],
      old = before.events[i];
    if (old && old[0] !== e.id) reset = true;
    else if (!old || old[1] !== e.revision) {
      ids.push(e.id);
      // Removal of the final photo also changes the public AI selection.
      if (e.photos?.length || old?.[2]) photos = true;
    }
  }
  if (reset || ids.length > maxIds) {
    doc.changes = { stream: randomUUID(), through: doc.revision, entries: [] };
    return;
  }
  const fields = sections.filter(
    (name, i) =>
      (name === "photoAI" && photos) ||
      before.sections[i] !== JSON.stringify(doc[name]),
  );
  journal.entries.push({
    from: before.revision,
    to: doc.revision,
    ids,
    fields,
  });
  let total = 0;
  for (let i = journal.entries.length - 1; i >= 0; i--) {
    total += journal.entries[i].ids.length;
    if (total > maxIds || journal.entries.length - i > limit) {
      journal.entries.splice(0, i + 1);
      break;
    }
  }
  journal.through = doc.revision;
  doc.changes = journal;
}

// Changes are the latest complete versions of affected records. A deletion
// is an ordinary row carrying its tombstone. No client operation is replayed.
export function changesSince(doc, base, stream) {
  if (
    !stream ||
    stream !== currentStream(doc) ||
    !Number.isSafeInteger(base) ||
    base <= 0 ||
    base >= doc.revision
  )
    return null;
  const log = doc.changes.entries;
  const first = log.findIndex((entry) => entry.from === base);
  if (first < 0) return null;
  const ids = new Set(),
    fields = new Set();
  let revision = base;
  for (let i = first; i < log.length; i++) {
    const step = log[i];
    if (step.from !== revision || step.to <= step.from) return null;
    revision = step.to;
    for (const id of step.ids) ids.add(id);
    for (const field of step.fields)
      if (sections.includes(field)) fields.add(field);
  }
  if (revision !== doc.revision) return null;
  const rows = doc.events.filter((e) => ids.has(e.id));
  if (rows.length !== ids.size) return null;
  return { rows, fields };
}
