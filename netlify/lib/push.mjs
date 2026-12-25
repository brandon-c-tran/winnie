import webpush from "web-push";
import { randomUUID } from "node:crypto";
import { transact } from "./core.mjs";
export async function pushKeys(store) {
  let keys = await store.get("config/vapid", { type: "json" });
  if (!keys) {
    await store.setJSON("config/vapid", webpush.generateVAPIDKeys(), {
      onlyIfNew: true,
    });
    keys = await store.get("config/vapid", { type: "json" });
  }
  if (!keys?.privateKey || !keys.publicKey)
    throw new Error("Notification setup is unavailable.");
  return keys;
}
export function notification(job) {
  const person = job.actor === "kim" ? "Kim" : "Brandon";
  const labels = {
    slumber: "sleep",
    nap: "sleep",
    pee: "a pee",
    poop: "a poop",
    meal: "a meal",
    photo: "a photo",
    moment: "a moment",
  };
  if (job.type === "grooming") {
    // "Kim logged a bath"; plural or uncountable titles read without an article.
    const title = String(job.careTitle || "")
      .trim()
      .toLowerCase();
    labels.grooming = !title
      ? "grooming"
      : /s$|^teeth\b/.test(title)
        ? title
        : `${/^[aeiou]/.test(title) ? "an" : "a"} ${title}`;
  }
  const date = new Date(job.time).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    timeZoneName: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return {
    title:
      job.kind === "react"
        ? `${person} reacted ${job.emoji}`
        : `${person} ${job.action} ${labels[job.type] || job.type}`,
    // Older installed workers still get a fully labelled Pacific time.
    occurredAt: job.time,
    dateLabel: date,
    body:
      job.kind === "react"
        ? `To Winnie's ${job.type === "moment" ? "moment" : labels[job.type]?.replace(/^an? /, "") || job.type} on ${date}`
        : date,
    tag: `winnie-${job.kind === "react" ? "reaction-" : ""}${job.eventId}`,
    eventId: job.eventId,
    url: `/?event=${encodeURIComponent(job.eventId)}`,
  };
}
const DAY = 86400000;
const maxAttempts = 10;
const stale = (job) =>
  ["sent", "cancelled", "expired", "failed"].includes(job.status);

function finish(job, status, now) {
  job.status = status;
  job.completedAt = now;
  delete job.leaseId;
  delete job.leaseUntil;
  delete job.nextAt;
}

// Choose a job and give exactly one worker a lease. This callback can run
// again after a competing write. Only use the result of the winning attempt.
function claim(doc, now, leaseId) {
  let touched = false;
  for (const job of Object.values(doc.jobs)) {
    if (stale(job) || job.nextAt > now || job.leaseUntil > now) continue;
    if (job.status !== "pending") continue;
    const device = doc.devices[job.recipient];
    const event = doc.events.find((e) => e.id === job.eventId);
    const gone =
      !event || (job.kind === "delete" ? !event.deletedAt : !!event.deletedAt);
    // Never announce a retracted log, a removed reaction, or a restored deletion.
    if (
      !device?.subscription ||
      device.revoked ||
      gone ||
      (job.kind === "react" &&
        event.reactions?.[job.actor]?.emoji !== job.emoji)
    ) {
      finish(job, "cancelled", now);
      touched = true;
      continue;
    }
    if (job.attempts >= maxAttempts || now - job.createdAt >= DAY) {
      finish(job, "failed", now);
      touched = true;
      continue;
    }
    job.leaseId = leaseId;
    job.leaseUntil = now + 60000;
    job.attempts++;
    // A correction might have arrived while the push provider was down.
    const time = job.kind === "edit" ? event.end_time : event.time;
    if (Number.isFinite(time)) job.time = time;
    return {
      claimed: { job: structuredClone(job), subscription: device.subscription },
    };
  }
  return touched ? {} : { duplicate: true };
}

export async function dispatch(
  store,
  key,
  {
    send = webpush.sendNotification.bind(webpush),
    now = Date.now,
    limit = 8,
    budget = 20000,
  } = {},
) {
  const started = Date.now();
  let keys;
  for (let n = 0; n < limit && Date.now() - started < budget; n++) {
    const leaseId = randomUUID();
    const { claimed } = await transact(store, key, (doc) =>
      claim(doc, now(), leaseId),
    );
    if (!claimed) break;
    let status = "sent",
      code = 0;
    try {
      keys ||= await pushKeys(store);
      await send(
        claimed.subscription,
        JSON.stringify(notification(claimed.job)),
        {
          TTL: Math.max(
            1,
            Math.ceil((claimed.job.createdAt + DAY - now()) / 1000),
          ),
          timeout: 10000,
          vapidDetails: {
            subject: "https://winniecavapoo.netlify.app",
            publicKey: keys.publicKey,
            privateKey: keys.privateKey,
          },
        },
      );
    } catch (err) {
      code = Number(err?.statusCode) || 0;
      if (code === 404 || code === 410) status = "expired";
      else if (code >= 400 && code < 500 && ![408, 425, 429].includes(code))
        status = "failed";
      else status = "pending";
    }
    await transact(store, key, (doc) => {
      const job = doc.jobs[claimed.job.id];
      if (job?.leaseId !== leaseId || job.status !== "pending")
        return { duplicate: true };
      const at = now();
      job.lastCode = code;
      const device = doc.devices[job.recipient];
      const same =
        JSON.stringify(device?.subscription) ===
        JSON.stringify(claimed.subscription);
      if (status === "expired" && same) {
        delete device.subscription;
        // An expired subscription is visible to the phone on the next check.
        doc.revision++;
      }
      if (
        status === "pending" &&
        job.attempts < maxAttempts &&
        at - job.createdAt < DAY &&
        !device?.revoked &&
        device?.subscription
      ) {
        job.nextAt =
          at + Math.min(3600000, 15000 * 2 ** Math.min(job.attempts, 8));
        delete job.leaseId;
        delete job.leaseUntil;
      } else finish(job, status === "pending" ? "failed" : status, at);
      return {};
    });
  }
}
