import { hash } from "./core.mjs";

export function mediaType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (
    bytes.subarray(0, 4).toString() === "RIFF" &&
    bytes.subarray(8, 12).toString() === "WEBP"
  )
    return "image/webp";
  return null;
}

// Legacy uploads predate checksums. Validate any digest on record and
// always require the file signature to agree with its stored content type.
export function checkedMedia(row, expected) {
  if (!row?.data || !row.metadata?.type) return null;
  const bytes = Buffer.from(row.data);
  if (mediaType(bytes) !== row.metadata.type) return null;
  const digest = hash(bytes);
  if (
    (row.metadata.sha256 && row.metadata.sha256 !== digest) ||
    (expected && digest !== expected)
  )
    return null;
  return { bytes, digest };
}
