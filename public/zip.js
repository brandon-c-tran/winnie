// A bounded, store-only ZIP for local exports. Files are already compressed
// images or small text files. No workers, external scripts or uploads.
// APPNOTE 4.3.7, 4.3.12 and 4.3.16 https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data) {
  let value = 0xffffffff;
  for (let i = 0; i < data.length; i++)
    value = table[(value ^ data[i]) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

export function saveZip(files, stamp) {
  const contents = [],
    index = [],
    paths = new Set();
  const today = new Date(stamp);
  const time =
    (today.getHours() << 11) |
    (today.getMinutes() << 5) |
    (today.getSeconds() >>> 1);
  const day =
    ((today.getFullYear() - 1980) << 9) |
    ((today.getMonth() + 1) << 5) |
    today.getDate();
  let offset = 0,
    length = 0;
  for (const [path, source] of files) {
    // Paths here are generated from sequence numbers, never user text.
    if (
      !/^(?:photos\/)?[\w-]+\.(?:json|html|webp|jpg|png)$/.test(path) ||
      paths.has(path) ||
      path.length > 100
    )
      throw Error("Invalid file name.");
    paths.add(path);
    const name = encoder.encode(path);
    const data = typeof source === "string" ? encoder.encode(source) : source;
    if (
      !(data instanceof Uint8Array) ||
      offset + data.length > 0x7fffffff ||
      paths.size > 65534
    )
      throw Error("This copy is too large.");
    const local = new Uint8Array(30 + name.length),
      file = new DataView(local.buffer);
    file.setUint32(0, 0x04034b50, true);
    file.setUint16(4, 20, true);
    file.setUint16(6, 0x800, true);
    file.setUint16(10, time, true);
    file.setUint16(12, day, true);
    file.setUint32(14, crc32(data), true);
    file.setUint32(18, data.length, true);
    file.setUint32(22, data.length, true);
    file.setUint16(26, name.length, true);
    local.set(name, 30);

    const record = new Uint8Array(46 + name.length),
      entry = new DataView(record.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    record.set(local.subarray(4, 30), 6);
    entry.setUint32(42, offset, true);
    record.set(name, 46);
    contents.push(local, data);
    index.push(record);
    offset += local.length + data.length;
    length += record.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, index.length, true);
  end.setUint16(10, index.length, true);
  end.setUint32(12, length, true);
  end.setUint32(16, offset, true);
  return new Blob([...contents, ...index, end.buffer], {
    type: "application/zip",
  });
}
