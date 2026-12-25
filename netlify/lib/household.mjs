// The existing household stays the single compare-and-swap boundary for
// care, device permissions, receipts and notification intent. This metadata
// is written with the document; no private content is stored in the index.
import { createHash } from "node:crypto";

const DAY = 86400000;
export function writeMetadata(doc, now = Date.now()) {
  let nextPush = null;
  for (const [id, job] of Object.entries(doc.jobs)) {
    if (job.status === "pending") {
      const due = Math.max(job.nextAt || 0, job.leaseUntil || 0);
      nextPush = nextPush == null ? due : Math.min(nextPush, due);
    } else if ((job.completedAt || job.createdAt) < now - 14 * DAY) {
      // A terminal delivery is no longer needed for a retry. Its operation
      // receipt and any deletion tombstone must remain available indefinitely.
      delete doc.jobs[id];
    }
  }
  return {
    indexVersion: 1,
    revision: doc.revision,
    nextPush,
    calendar: !!doc.calendarConnection?.url,
    scan: !!doc.photoAI?.enabled,
  };
}

export function shouldRun(metadata, task, now = Date.now()) {
  if (metadata?.indexVersion !== 1) return true; // pre-index household
  if (task === "notifications")
    return metadata.nextPush !== null && !(metadata.nextPush > now);
  return metadata[task] !== false;
}

// Remember proof that a device was authorized for a particular strong
// read. No bearer, household data or notes enter this bounded warm cache.
// A matching revision alone is NOT proof: revocation or any write changes
// the storage ETag. Cold starts and absent versions take the full path.
export function createPollCache() {
  const seen = new Map();
  function cacheKey(origin, key, token) {
    return createHash("sha256")
      .update(JSON.stringify([origin, key, token]))
      .digest("hex");
  }
  return {
    async unchanged(store, origin, key, token, cursor) {
      if (!cursor.stream || !cursor.base || !store.getMetadata) return false;
      const id = cacheKey(origin, key, token);
      const previous = seen.get(id);
      if (
        !previous ||
        previous.revision !== cursor.base ||
        previous.stream !== cursor.stream
      )
        return false;
      const fresh = await store.getMetadata(key, { consistency: "strong" });
      if (!fresh?.etag || fresh.etag !== previous.etag) {
        seen.delete(id);
        return false;
      }
      return true;
    },
    remember(origin, key, token, doc, etag) {
      if (!etag || !doc.changes?.stream || doc.changes.through !== doc.revision)
        return;
      const id = cacheKey(origin, key, token);
      seen.delete(id);
      seen.set(id, {
        revision: doc.revision,
        stream: doc.changes.stream,
        etag,
      });
      if (seen.size > 128) seen.delete(seen.keys().next().value);
    },
  };
}

// Do not let one unavailable log keep an unrelated home from being swept.
// Errors are counted, not logged with household IDs or service details.
export async function visitHomes(
  main,
  task,
  action,
  { budget = 20000, now = Date.now } = {},
) {
  const start = now();
  const report = { checked: 0, processed: 0, failed: 0, stopped: false };
  for await (const page of main.list({ prefix: "home/", paginate: true })) {
    for (const { key } of page.blobs) {
      if (now() - start >= budget) {
        report.stopped = true;
        return report;
      }
      report.checked++;
      try {
        if (task !== "backup") {
          const row = await main.getMetadata(key, { consistency: "strong" });
          if (!row || !shouldRun(row.metadata, task, now())) continue;
        }
        const stop = await action(key, Math.max(0, budget - (now() - start)));
        report.processed++;
        if (stop === true) {
          report.stopped = true;
          return report;
        }
      } catch {
        report.failed++;
      }
    }
  }
  return report;
}
