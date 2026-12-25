// Only public enrollment and legacy code reads pass through here. Never
// compete with a paired phone's saves, offline queue, photos or polling.
// Use Netlify's server-supplied client IP, never a forwarded request header.
// A short, rotating bucket bounds the number of records. No addresses,
// device identities or codes are retained in these counters.
import { hash, assert, Fault } from "./core.mjs";

export async function admitConnection(
  store,
  context,
  kind = "enroll",
  now = Date.now(),
) {
  if (!context?.ip) return; // local handler or test invocation
  const seconds = kind === "legacy" ? 60 : 300;
  const limit = kind === "legacy" ? 90 : 20;
  const slot = Math.floor(now / 1000 / seconds);
  const bucket = hash([kind, slot, context.ip]).slice(0, 3);
  const key = "limits/" + kind + "/" + bucket;
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await store.getWithMetadata(key, {
      type: "json",
      consistency: "strong",
    });
    if (row)
      assert(row.etag, "Couldn’t confirm this connection. Try again.", 503);
    const count = row?.data?.slot === slot ? row.data.count : 0;
    if (count >= limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil((slot + 1) * seconds - now / 1000),
      );
      throw new Fault(
        429,
        "Too many connection attempts. Try again in a few minutes.",
        { retryAfter },
      );
    }
    const result = await store.setJSON(
      key,
      { slot, count: count + 1 },
      row ? { onlyIfMatch: row.etag } : { onlyIfNew: true },
    );
    if (result.modified) {
      assert(result.etag, "Couldn’t confirm this connection. Try again.", 503);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 25));
  }
  throw new Fault(503, "Another connection is in progress. Try again shortly.");
}
