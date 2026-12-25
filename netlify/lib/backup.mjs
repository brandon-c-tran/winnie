// Recovery copies use a separate private store. They cover an accidental
// overwrite or lost photo in the live store, not loss of the Netlify account.
import { assert, hash, stable, validId } from "./core.mjs";
import { checkedMedia } from "./media.mjs";

const keyOf = (home) => "status/" + home;
const imageKey = (home, id) => "media/" + home + "/" + id;
const manifestKey = (home, digest) => "manifest/" + home + "/" + digest;
const checksum = (value) => hash(stable(value));
const validDigest = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const verify = (ok) =>
  assert(ok, "The recovery copy could not be verified.", 503);
const photoIds = (doc) =>
  [
    ...new Set(doc.events.flatMap((e) => (e.photos || []).map((p) => p.id))),
  ].sort();

export async function verifiedJSON(store, key, value) {
  const digest = checksum(value);
  await store.setJSON(key, value, { onlyIfNew: true });
  const found = await store.get(key, { type: "json", consistency: "strong" });
  verify(found != null && checksum(found) === digest);
  return digest;
}

function photoBytes(row, expected) {
  const photo = checkedMedia(row, expected);
  verify(photo);
  return photo;
}

// Called after an attachment commits, then independently by the daily
// sweep. An interrupted copy is never considered proof of a backup.
export async function protectPhoto({ photos, backup }, home, id, expected) {
  verify(validDigest(home) && validId(id));
  const target = imageKey(home, id);
  const original = await photos.getWithMetadata(home + "/" + id, {
    type: "arrayBuffer",
  });
  if (!original) {
    // The post-commit copy may predate the first daily inventory.
    const existing = await readProtectedPhoto(backup, home, id, expected);
    verify(existing?.etag);
    return { sha256: existing.metadata.sha256, etag: existing.etag };
  }
  const { bytes, digest } = photoBytes(original, expected);
  await backup.set(target, bytes, {
    onlyIfNew: true,
    metadata: { ...original.metadata, sha256: digest },
  });
  const copy = await backup.getWithMetadata(target, {
    type: "arrayBuffer",
    consistency: "strong",
  });
  photoBytes(copy, digest);
  verify(copy.etag && copy.metadata.type === original.metadata.type);
  return { sha256: digest, etag: copy.etag };
}

// A fallback read must still be gated by a live, nondeleted attachment
// in the canonical household. It never restores data into the live store.
export async function readProtectedPhoto(backup, home, id, expected) {
  verify(validDigest(home) && validId(id));
  const row = await backup.getWithMetadata(imageKey(home, id), {
    type: "arrayBuffer",
  });
  if (!row) return null;
  verify(validDigest(row.metadata?.sha256));
  photoBytes(row, expected);
  return row;
}

function checkRecord(doc) {
  verify(
    doc?.schemaVersion === 4 &&
      Number.isSafeInteger(doc.revision) &&
      Array.isArray(doc.events) &&
      doc.profile &&
      doc.receipts &&
      doc.devices &&
      doc.jobs,
  );
  const ids = new Set();
  for (const event of doc.events) {
    verify(
      event &&
        validId(event.id) &&
        !ids.has(event.id) &&
        Number.isSafeInteger(event.revision),
    );
    ids.add(event.id);
  }
}

async function publishStatus(backup, home, value) {
  const key = keyOf(home);
  for (let i = 0; i < 5; i++) {
    const current = await backup.getWithMetadata(key, { type: "json" });
    if (current) {
      const prior = current.data;
      if (
        prior.revision > value.revision ||
        (prior.revision === value.revision && prior.checkedAt > value.checkedAt)
      )
        return;
      verify(current.etag);
    }
    const result = await backup.setJSON(
      key,
      value,
      current ? { onlyIfMatch: current.etag } : { onlyIfNew: true },
    );
    if (result.modified) {
      verify(result.etag);
      return;
    }
  }
  verify(false);
}

export async function checkpoint(
  stores,
  key,
  { now = Date.now, budget = 18000, limit = 96 } = {},
) {
  const { main, backup } = stores;
  const start = now(),
    home = key.slice(5);
  verify(key.startsWith("home/") && validDigest(home));
  const doc = await main.get(key, { type: "json", consistency: "strong" });
  checkRecord(doc);
  // Retain the existing backup path. Verify the record before touching the
  // media inventory so an unavailable image cannot prevent a log backup.
  const day = new Date(start).toISOString().slice(0, 10);
  const record = `daily/${home}/${day}/${hash(doc)}`;
  const digest = await verifiedJSON(backup, record, doc);
  const ids = photoIds(doc),
    pending = [],
    copies = Object.create(null);
  const prior = await backup.get(keyOf(home), { type: "json" });
  // A verified write is immutable. Recheck its version against the store,
  // and read the bytes again if that version ever disappears or changes.
  const versions = new Map();
  if (ids.length) {
    const prefix = imageKey(home, "");
    for await (const page of backup.list({ prefix, paginate: true })) {
      for (const blob of page.blobs)
        versions.set(blob.key.slice(prefix.length), blob.etag);
    }
  }
  for (const id of ids) {
    const known = prior?.copies?.[id];
    if (
      known?.etag &&
      known.etag === versions.get(id) &&
      validDigest(known.sha256)
    )
      copies[id] = known;
    else pending.push(id);
  }
  // Rotate the start so one permanently missing old photo never starves
  // later uploads. Four bounded copies fit comfortably in memory.
  const after = pending.findIndex((id) => id > (prior?.after || ""));
  if (after > 0) pending.push(...pending.splice(0, after));
  let failures = 0,
    last = prior?.after || "";
  const batch = pending.slice(0, limit);
  for (let i = 0; i < batch.length && now() - start < budget; i += 4) {
    const group = batch.slice(i, i + 4);
    await Promise.all(
      group.map(async (id) => {
        try {
          copies[id] = await protectPhoto(
            stores,
            home,
            id,
            prior?.copies?.[id]?.sha256,
          );
        } catch {
          failures++;
        }
      }),
    );
    last = group.at(-1);
  }
  const protectedCount = Object.keys(copies).length;
  let manifest = null;
  if (protectedCount === ids.length) {
    const data = {
      version: 1,
      home,
      day,
      record,
      digest,
      revision: doc.revision,
      photos: ids.map((id) => ({ id, sha256: copies[id].sha256 })),
    };
    manifest = checksum(data);
    await verifiedJSON(backup, manifestKey(home, manifest), data);
  }
  const status = {
    version: 1,
    record,
    digest,
    manifest,
    revision: doc.revision,
    capturedAt: start,
    checkedAt: now(),
    entries: doc.events.filter((e) => !e.deletedAt).length,
    photos: ids.length,
    protectedCount,
    failures,
    copies,
    after: last,
  };
  await publishStatus(backup, home, status);
  return status;
}

// Only pass this allowlist to authenticated clients. A recovery document
// includes device verifiers, delivery jobs and private calendar settings.
export async function backupStatus(backup, home) {
  const state = await backup.get(keyOf(home), { type: "json" });
  if (state?.version !== 1) return null;
  const {
    revision,
    capturedAt,
    checkedAt,
    entries,
    photos,
    protectedCount,
    failures,
  } = state;
  return {
    revision,
    capturedAt,
    checkedAt,
    entries,
    photos,
    protectedCount,
    failures,
    complete: !!state.manifest,
  };
}

// For recovery rehearsals only. There is deliberately no HTTP restore
// route. Never replace a live household or activate an incomplete restore.
// The target must be an isolated pair of stores with no active workers.
export async function restoreIntoEmpty(backup, home, manifest, target) {
  verify(validDigest(home) && validDigest(manifest));
  const key = "home/" + home;
  verify(!(await target.main.getMetadata(key)));
  const info = await backup.get(manifestKey(home, manifest), { type: "json" });
  verify(
    info?.version === 1 &&
      info.home === home &&
      checksum(info) === manifest &&
      info.record.startsWith("daily/" + home + "/"),
  );
  const doc = await backup.get(info.record, { type: "json" });
  checkRecord(doc);
  verify(doc.revision === info.revision && checksum(doc) === info.digest);
  const ids = photoIds(doc);
  verify(ids.length === info.photos.length);
  for (const [i, { id, sha256 }] of info.photos.entries()) {
    verify(id === ids[i] && validId(id) && validDigest(sha256));
    const row = await backup.getWithMetadata(imageKey(home, id), {
      type: "arrayBuffer",
    });
    const { bytes } = photoBytes(row, sha256);
    const name = home + "/" + id;
    await target.photos.set(name, bytes, {
      metadata: row.metadata,
      onlyIfNew: true,
    });
    const saved = await target.photos.getWithMetadata(name, {
      type: "arrayBuffer",
    });
    photoBytes(saved, sha256);
    verify(row.metadata.type === saved.metadata.type);
  }
  const result = await target.main.setJSON(key, doc, { onlyIfNew: true });
  verify(result.modified && result.etag);
  const saved = await target.main.get(key, {
    type: "json",
    consistency: "strong",
  });
  verify(saved && checksum(saved) === info.digest);
  return {
    revision: doc.revision,
    records: doc.events.length,
    photos: ids.length,
  };
}
