// Full restores of long histories can outgrow a single buffered response.
// Only new clients opt in. Ordinary changes still return plain compact JSON.
// The cursor identifies the public view, so private worker writes don't
// interrupt a download. A concurrent care edit starts a new version at 0.
import { assert, hash, snapshot } from "./core.mjs";
import { json } from "./http.mjs";

// Limit UTF-16 units. Even Japanese text and escaped characters have room
// in the envelope. JSON escapes a surrogate pair split across pages, and
// joining the fragments on the phone restores the original pair.
export const PAGE_UNITS = 512 * 1024;

export function syncResponse(req, doc, { cursor, extra = {}, page } = {}) {
  let data = snapshot(doc, cursor);
  if (req.headers.get("X-Winnie-Sync") !== "pages-v1") {
    assert(!page, "Update Winnie to download history.", 426);
    return json({ ...extra, ...data });
  }
  let content = JSON.stringify(data);
  if (content.length <= PAGE_UNITS) return json({ ...extra, ...data });
  // A bulk import or a large change to the photo catalogue can make a
  // delta unusually large. Use the same full download and recovery path.
  if (data.delta) {
    data = snapshot(doc);
    content = JSON.stringify(data);
  }
  const version = hash(content);
  let offset = 0;
  if (page) {
    const requested = Number(page.get("offset"));
    assert(
      Number.isSafeInteger(requested) &&
        requested > 0 &&
        requested % PAGE_UNITS === 0 &&
        /^[a-f0-9]{64}$/.test(page.get("version")),
      "Invalid history page.",
    );
    if (version === page.get("version")) {
      assert(requested < content.length, "Invalid history page.");
      offset = requested;
    }
  }
  return json({
    ...extra,
    revision: doc.revision,
    page: {
      offset,
      version,
      total: content.length,
      chunk: content.slice(offset, offset + PAGE_UNITS),
    },
  });
}
