// Test-only independent parser. Follow the central directory, verify
// offsets, compare both headers and use Node's CRC implementation.
import { crc32 } from "node:zlib";
import assert from "node:assert/strict";

export function unzip(input) {
  const bytes = Buffer.from(input),
    end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const files = new Map();
  const count = bytes.readUInt16LE(end + 10);
  let ptr = bytes.readUInt32LE(end + 16);
  assert.equal(ptr + bytes.readUInt32LE(end + 12), end);
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(ptr), 0x02014b50);
    const n = bytes.readUInt16LE(ptr + 28);
    const name = bytes.subarray(ptr + 46, ptr + 46 + n).toString();
    const local = bytes.readUInt32LE(ptr + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    assert.equal(bytes.readUInt16LE(local + 8), 0);
    assert.equal(bytes.subarray(local + 30, local + 30 + n).toString(), name);
    const size = bytes.readUInt32LE(ptr + 24);
    assert.equal(bytes.readUInt32LE(local + 18), size);
    const start = local + 30 + n;
    const data = bytes.subarray(start, start + size);
    assert.equal(crc32(data), bytes.readUInt32LE(ptr + 16));
    assert.equal(crc32(data), bytes.readUInt32LE(local + 14));
    assert.ok(!files.has(name));
    files.set(name, data);
    ptr += 46 + n + bytes.readUInt16LE(ptr + 30) + bytes.readUInt16LE(ptr + 32);
  }
  assert.equal(ptr, end);
  return files;
}
