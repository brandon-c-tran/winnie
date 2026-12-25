import { assert, hash, validId } from "./core.mjs";
import { readProtectedPhoto } from "./backup.mjs";
import { bytesOf, json } from "./http.mjs";

import { mediaType, checkedMedia } from "./media.mjs";

export async function savePhoto(
  req,
  { photos, backup },
  home,
  id,
  device,
  doc,
) {
  assert(validId(id), "Invalid photo ID.");
  const bytes = await bytesOf(
    req,
    2500000,
    "Choose a photo smaller than 2.5 MB.",
  );
  assert(
    bytes.length > 12 && bytes.length <= 2500000,
    "Choose a photo smaller than 2.5 MB.",
    413,
  );
  const type = mediaType(bytes),
    digest = hash(bytes),
    photoKey = `${home}/${id}`;
  assert(type, "Choose a JPEG, PNG, or WebP photo.", 415);
  const existing = await photos.getMetadata(photoKey);
  if (existing) {
    assert(
      existing.metadata.sha256 === digest,
      "A different photo already uses this ID.",
      409,
    );
    return json({ id });
  }
  // A missing blob doesn't free its ID. A retry may only restore the
  // original bytes, including when a deleted moment could be restored.
  if (doc.events.some((e) => e.photos?.some((p) => p.id === id))) {
    const saved = backup && (await readProtectedPhoto(backup, home, id));
    assert(
      saved && saved.metadata.sha256 === digest && saved.metadata.type === type,
      "This ID belongs to a photo already in the log.",
      409,
    );
  }
  const result = await photos.set(photoKey, bytes, {
    onlyIfNew: true,
    metadata: {
      type,
      sha256: digest,
      createdAt: Date.now(),
      addedBy: device.person,
    },
  });
  if (result.modified)
    assert(result.etag, "Photo upload was not confirmed.", 503);
  else {
    const current = await photos.getMetadata(photoKey);
    assert(
      current?.metadata.sha256 === digest,
      "A different photo already uses this ID.",
      409,
    );
  }
  return json({ id });
}

export async function readPhoto(photos, home, id, doc, backup) {
  assert(validId(id), "Invalid photo ID.");
  assert(
    doc.events.some((e) => !e.deletedAt && e.photos?.some((p) => p.id === id)),
    "Photo not found.",
    404,
  );
  let row;
  try {
    row = await photos.getWithMetadata(`${home}/${id}`, {
      type: "arrayBuffer",
    });
  } catch {
    // The main store is temporarily unavailable. This is different from a
    // confirmed absence, even if a verified backup isn't available yet.
    row = undefined;
  }
  let verified = checkedMedia(row);
  if (!verified) {
    const copy =
      backup &&
      (await readProtectedPhoto(backup, home, id, row?.metadata?.sha256));
    if (!copy && row === null) assert(false, "Photo not found.", 404);
    assert(
      copy,
      "This photo is temporarily unavailable. Please try again.",
      503,
    );
    row = copy;
    verified = checkedMedia(row);
  }
  const type = row.metadata.type;
  return new Response(row.data, {
    headers: {
      "Content-Type": type,
      "X-Winnie-SHA256": verified.digest,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
