// A phone can miss an arbitrary number of changes or share IndexedDB with
// another tab. Merge against the copy read *inside* the write transaction.
// The queue is separate and must not be acknowledged on an incomplete read.
const sections = [
  "profile",
  "devices",
  "calendar",
  "photoAI",
  "usage",
  "migration",
];

export function syncQuery(snapshot) {
  return (
    "&revision=" +
    snapshot.revision +
    (snapshot.stream ? "&stream=" + encodeURIComponent(snapshot.stream) : "")
  );
}

export class SnapshotMismatch extends Error {
  constructor() {
    super(
      "The shared log needs a fresh copy. Your pending changes are safe on this phone.",
    );
  }
}

function check(ok) {
  if (!ok) throw new SnapshotMismatch();
}

export function mergeSnapshot(current, reply) {
  check(reply && Number.isSafeInteger(reply.revision) && reply.revision >= 1);
  if (reply.revision < current.revision) return current;
  if (reply.unchanged) {
    check(reply.revision === current.revision);
    return current;
  }
  check(reply.schemaVersion === 4);
  const next = {
    schemaVersion: 4,
    revision: reply.revision,
    stream: reply.stream || null,
  };
  for (const field of sections) {
    if (Object.hasOwn(reply, field)) next[field] = reply[field];
    else if (reply.delta && Object.hasOwn(current, field))
      next[field] = current[field];
  }
  check(next.profile && Array.isArray(next.devices));
  if (!reply.delta) {
    check(Array.isArray(reply.events));
    const seen = new Set();
    for (const row of reply.events) {
      check(
        row &&
          typeof row.id === "string" &&
          !seen.has(row.id) &&
          Number.isSafeInteger(row.revision) &&
          row.revision >= 1,
      );
      seen.add(row.id);
    }
    next.events = reply.events;
    return next;
  }
  check(next.stream && next.stream === current.stream);
  if (reply.revision === current.revision) return current;

  check(reply.base === current.revision && Array.isArray(reply.rows));
  const events = current.events.slice();
  const byId = new Map(events.map((e, i) => [e.id, i]));
  const seen = new Set();
  for (const row of reply.rows) {
    check(
      row &&
        typeof row.id === "string" &&
        !seen.has(row.id) &&
        Number.isSafeInteger(row.revision),
    );
    seen.add(row.id);
    const index = byId.get(row.id);
    if (index === undefined) events.push(row);
    else {
      check(row.revision >= events[index].revision);
      events[index] = row;
    }
  }
  check(events.length === reply.count);
  next.events = events;
  return next;
}

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

// Never install or acknowledge a partial snapshot, even if the first
// response carried a valid command receipt. Each page uses fresh device
// authorization. A changed household restarts at zero, at most twice.
export async function collectSnapshot(first, readPage) {
  const { page, revision, ...extra } = first;
  let current = page;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { version, total } = current;
    check(
      typeof version === "string" &&
        /^[a-f0-9]{64}$/.test(version) &&
        Number.isSafeInteger(total) &&
        total > 0,
    );
    let offset = 0;
    const fragments = [];
    while (true) {
      check(
        current.offset === offset &&
          current.total === total &&
          typeof current.chunk === "string" &&
          current.chunk.length > 0,
      );
      fragments.push(current.chunk);
      offset += current.chunk.length;
      check(offset <= total);
      if (offset === total) {
        const content = fragments.join("");
        const actual = await sha256(new TextEncoder().encode(content));
        check(actual === version);
        const complete = JSON.parse(content);
        check(!complete.delta && complete.revision >= revision);
        return { ...mergeSnapshot({ revision: 0 }, complete), ...extra };
      }
      const next = await readPage(version, offset);
      if (!next.page) {
        check(!next.delta && next.revision >= revision);
        return { ...mergeSnapshot({ revision: 0 }, next), ...extra };
      }
      current = next.page;
      if (current.version !== version) break;
    }
  }
  throw new SnapshotMismatch();
}
