// Only expected, user-facing domain errors can cross the API boundary.
// Limit actual bytes while reading, even when Content-Length is absent.
import { assert, Fault } from "./core.mjs";

export const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

export function failure(error) {
  if (error instanceof Fault) {
    const response = json(
      { error: error.message, ...error.detail },
      error.status,
    );
    if (error.status === 429 && error.detail.retryAfter)
      response.headers.set("Retry-After", String(error.detail.retryAfter));
    return response;
  }
  return json(
    {
      error:
        "Could not reach the shared log. Your pending actions remain on this device.",
    },
    503,
  );
}

export async function bytesOf(
  req,
  max,
  message = "This request is too large.",
) {
  const length = Number(req.headers.get("content-length"));
  assert(
    Number.isSafeInteger(length) && length >= 0 && length <= max,
    message,
    413,
  );
  if (!req.body) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  for await (const part of req.body) {
    size += part.byteLength;
    assert(size <= max, message, 413);
    chunks.push(part);
  }
  return Buffer.concat(chunks, size);
}

export async function body(req, max = 50000) {
  const text = (await bytesOf(req, max)).toString("utf8");
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Fault(400, "Invalid request.");
  }
  assert(
    value && typeof value === "object" && !Array.isArray(value),
    "Invalid request.",
  );
  // Avoid recursive canonicalization of malformed, deeply nested JSON.
  const stack = [[value, 0]];
  while (stack.length) {
    const [item, depth] = stack.pop();
    assert(depth <= 32, "This request is too deeply nested.");
    for (const child of Object.values(item)) {
      if (child && typeof child === "object") stack.push([child, depth + 1]);
    }
  }
  return value;
}
