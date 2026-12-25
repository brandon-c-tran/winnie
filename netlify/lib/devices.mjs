import { randomInt } from "node:crypto";
import {
  assert,
  authenticate,
  Fault,
  hash,
  migrate,
  stable,
  transact,
  validId,
} from "./core.mjs";
import { verifiedJSON } from "./backup.mjs";

// Short-lived join codes: no 0/O/1/I/L so they read aloud and type cleanly.
const JOIN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789",
  JOIN_TTL = 15 * 60000,
  JOIN_FAILED = "That code didn't work. Codes last 15 minutes and work once.";
export function normalizeJoinCode(code) {
  if (typeof code !== "string" || code.length > 40) return null;
  const normalized = code.toUpperCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${JOIN_ALPHABET}]{8}$`).test(normalized)
    ? normalized
    : null;
}
function checkDevice({ person, deviceId, secret }) {
  assert(
    ["brandon", "kim"].includes(person) &&
      validId(deviceId) &&
      typeof secret === "string" &&
      /^[a-zA-Z0-9_-]{40,100}$/.test(secret),
    "Choose who is using this device.",
  );
}
const storageError = "The connection couldn’t be confirmed. Please try again.";

// Registration retries authenticate the exact same device. They never
// reactivate revoked devices or change the person attached to a device.
async function register(
  main,
  home,
  { person, deviceId, secret, name },
  { invite, row } = {},
) {
  const result = await transact(
    main,
    "home/" + home,
    (d) => {
      if (Object.hasOwn(d.devices, deviceId)) {
        const previous = authenticate(d, deviceId + "." + secret);
        assert(
          previous.person === person,
          "Reconnect to change the person on this device.",
          409,
        );
        return { duplicate: true };
      }
      if (invite) {
        const issuer =
          Object.hasOwn(d.devices, invite.createdBy) &&
          d.devices[invite.createdBy];
        assert(
          issuer && !issuer.revoked && invite.expires > Date.now(),
          JOIN_FAILED,
          404,
        );
      }
      assert(
        Object.values(d.devices).filter((x) => !x.revoked).length < 30,
        "Remove an old device before connecting another.",
      );
      d.devices[deviceId] = {
        id: deviceId,
        person,
        tokenHash: hash(secret),
        name:
          typeof name === "string" && name.trim()
            ? name.trim().slice(0, 60)
            : "Phone",
        created: Date.now(),
      };
      d.revision++;
      return {};
    },
    12,
    row,
  );
  return {
    doc: result.doc,
    session: { home, token: deviceId + "." + secret, person },
  };
}

// Keep the original long-code path for existing phones. Do not create a
// home without a known log and a verified copy of its complete history.
export async function pair({ main, legacy, backup }, input, preview = false) {
  const { code } = input;
  assert(
    typeof code === "string" && /^[a-zA-Z0-9_-]{12,100}$/.test(code),
    "Enter your existing shared code.",
  );
  checkDevice(input);
  const home = hash(code),
    key = "home/" + home;
  const row = await main.getWithMetadata(key, { type: "json" });
  if (!row) {
    let raw = await legacy.get(code, { type: "json" });
    if (!raw && preview && code === "winnie-preview-demo") {
      const demo = {
        schemaVersion: 3,
        events: [
          {
            id: "preview-pee",
            type: "pee",
            time: Date.now() - 3600000,
            who: "us",
            note: "Preview example",
            tags: [],
          },
        ],
      };
      await legacy.setJSON(code, demo, { onlyIfNew: true });
      raw = await legacy.get(code, { type: "json" });
    }
    assert(
      raw && Array.isArray(raw.events),
      "No existing log was found for that code. Please check it.",
      404,
    );
    const digest = hash(stable(raw));
    await verifiedJSON(backup, "migration/" + home + "/" + digest, raw);
    const created = await main.setJSON(key, migrate(raw), { onlyIfNew: true });
    assert(!created.modified || created.etag, storageError, 503);
  }
  return register(main, home, input, { row });
}

export async function createInvite(main, home, device) {
  const code = Array.from(
    { length: 8 },
    () => JOIN_ALPHABET[randomInt(JOIN_ALPHABET.length)],
  ).join("");
  const expires = Date.now() + JOIN_TTL;
  const write = await main.setJSON(
    "invite/" + hash(code),
    {
      home,
      expires,
      createdBy: device.id,
      createdAt: Date.now(),
    },
    { onlyIfNew: true },
  );
  assert(
    write.modified && write.etag,
    "Could not create a code. Try again.",
    503,
  );
  return { code: code.slice(0, 4) + "-" + code.slice(4), expires };
}

export async function join(main, input) {
  const normalized = normalizeJoinCode(input.code);
  assert(normalized, "Enter the 8-character join code.");
  checkDevice(input);
  const key = "invite/" + hash(normalized);
  const { deviceId, secret, person } = input;
  // Claim before registering to serialize concurrent attempts. Bind the
  // claim to the complete pending identity, including across a lost reply.
  for (let i = 0; i < 9; i++) {
    const row = await main.getWithMetadata(key, { type: "json" });
    const invite = row?.data;
    assert(
      invite &&
        /^[a-f0-9]{64}$/.test(invite.home) &&
        (invite.usedBy
          ? invite.usedBy === deviceId
          : invite.expires > Date.now()),
      JOIN_FAILED,
      404,
    );
    if (invite.usedBy) {
      if (invite.claim)
        assert(
          invite.claim === hash([deviceId, secret, person]),
          JOIN_FAILED,
          401,
        );
      return register(main, invite.home, input, { invite });
    }
    assert(row.etag, storageError, 503);
    const write = await main.setJSON(
      key,
      {
        ...invite,
        usedBy: deviceId,
        usedAt: Date.now(),
        claim: hash([deviceId, secret, person]),
      },
      { onlyIfMatch: row.etag },
    );
    if (write.modified) {
      assert(write.etag, storageError, 503);
      return register(main, invite.home, input, { invite });
    }
  }
  throw new Fault(503, storageError);
}

function cleanSubscription(subscription) {
  if (subscription === null) return null;
  let endpoint;
  try {
    endpoint = new URL(subscription.endpoint);
  } catch {
    throw new Fault(400, "Invalid notification subscription.");
  }
  assert(
    endpoint.protocol === "https:" &&
      !endpoint.port &&
      !endpoint.username &&
      !endpoint.password &&
      !endpoint.hash &&
      /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        endpoint.hostname,
      ),
    "This push provider is not supported.",
  );
  const { p256dh, auth } = subscription.keys || {};
  assert(
    typeof p256dh === "string" &&
      typeof auth === "string" &&
      /^[\w-]{87}=?$/.test(p256dh) &&
      /^[\w-]{22}(?:==)?$/.test(auth),
    "Invalid notification keys.",
  );
  return { endpoint: endpoint.href, keys: { p256dh, auth } };
}

function stopNotifications(doc, device) {
  let changed = !!device.subscription;
  delete device.subscription;
  for (const job of Object.values(doc.jobs)) {
    if (job.recipient !== device.id || job.status !== "pending") continue;
    job.status = "cancelled";
    job.completedAt = Date.now();
    delete job.leaseId;
    delete job.leaseUntil;
    delete job.nextAt;
    changed = true;
  }
  return changed;
}

export async function subscribe(main, key, token, row, input) {
  const subscription = cleanSubscription(input.subscription);
  await transact(
    main,
    key,
    (d) => {
      const device = authenticate(d, token);
      let changed = false;
      if (subscription) {
        // The phone's push endpoint can survive a switch of person.
        for (const other of Object.values(d.devices)) {
          if (
            other.id !== device.id &&
            other.subscription?.endpoint === subscription.endpoint
          ) {
            stopNotifications(d, other);
            changed = true;
          }
        }
        if (
          JSON.stringify(device.subscription) !== JSON.stringify(subscription)
        ) {
          device.subscription = subscription;
          changed = true;
        }
      } else changed = stopNotifications(d, device);
      if (!changed) return { duplicate: true };
      d.revision++;
      return {};
    },
    12,
    row,
  );
  return { subscribed: !!subscription };
}

export async function revoke(main, key, token, row, { deviceId }) {
  assert(validId(deviceId), "Invalid device.");
  await transact(
    main,
    key,
    (d) => {
      authenticate(d, token);
      assert(Object.hasOwn(d.devices, deviceId), "Device not found.", 404);
      const device = d.devices[deviceId];
      if (device.revoked) return { duplicate: true };
      device.revoked = Date.now();
      stopNotifications(d, device);
      d.revision++;
      return {};
    },
    12,
    row,
  );
  return { revoked: true };
}
