import { backupStatus } from "./backup.mjs";

// No identities, notes, photo references or push addresses are needed to
// explain whether recovery and delivery are working.
export async function householdStatus(doc, backup, home, now = Date.now()) {
  let recovery;
  try {
    recovery = await backupStatus(backup, home);
  } catch {
    recovery = { unavailable: true };
  }
  const jobs = Object.values(doc.jobs);
  const waiting = jobs.filter((j) => j.status === "pending");
  const dayAgo = now - 86400000;
  return {
    checkedAt: now,
    revision: doc.revision,
    entries: doc.events.filter((e) => !e.deletedAt).length,
    recovery,
    delivery: {
      pending: waiting.length,
      retrying: waiting.filter((j) => j.attempts > 0 && !(j.leaseUntil > now))
        .length,
      failed: jobs.filter(
        (j) =>
          ["failed", "expired"].includes(j.status) && j.completedAt >= dayAgo,
      ).length,
      subscribed: Object.values(doc.devices).filter(
        (d) => !d.revoked && d.subscription,
      ).length,
    },
  };
}
