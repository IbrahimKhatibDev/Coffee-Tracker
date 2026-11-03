// Minimal ZIP writer and reader for backups. Files are stored uncompressed:
// photos and videos are already compressed, so deflating them gains little.

const ZIP_LOCAL_HEADER = 0x04034b50;
const ZIP_CENTRAL_HEADER = 0x02014b50;
const ZIP_END_RECORD = 0x06054b50;
const ZIP_UTF8_NAMES = 0x0800;
const ZIP_VERSION = 20;
const ZIP_MAX_BYTES = 0xffffffff;
const ZIP_MAX_FILES = 0xffff;
const CRC_CHUNK_BYTES = 4 * 1024 * 1024;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

// Read the blob in chunks so a large video never sits in memory all at once
const crc32 = async (blob) => {
  let crc = 0xffffffff;
  for (let offset = 0; offset < blob.size; offset += CRC_CHUNK_BYTES) {
    const bytes = new Uint8Array(
      await blob.slice(offset, offset + CRC_CHUNK_BYTES).arrayBuffer()
    );
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
};

// ZIP timestamps use the old MS-DOS packed format
const dosDateTime = (date) => ({
  time:
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2),
  date:
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate(),
});

// Build a zip from [{ name, blob }]; the result references the original blobs
// rather than copying them
const createZip = async (files) => {
  if (files.length > ZIP_MAX_FILES) throw new Error("Too many files for one zip.");

  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(new Date());
  const entries = [];
  const directory = [];
  let offset = 0;

  for (const { name, blob } of files) {
    const nameBytes = encoder.encode(name);
    const crc = await crc32(blob);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, ZIP_LOCAL_HEADER, true);
    local.setUint16(4, ZIP_VERSION, true);
    local.setUint16(6, ZIP_UTF8_NAMES, true);
    local.setUint16(8, 0, true); // stored, not compressed
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, nameBytes.length, true);
    entries.push(local, nameBytes, blob);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, ZIP_CENTRAL_HEADER, true);
    central.setUint16(4, ZIP_VERSION, true);
    central.setUint16(6, ZIP_VERSION, true);
    central.setUint16(8, ZIP_UTF8_NAMES, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, time, true);
    central.setUint16(14, date, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, blob.size, true);
    central.setUint32(24, blob.size, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);
    directory.push(central, nameBytes);

    offset += 30 + nameBytes.length + blob.size;
    if (offset > ZIP_MAX_BYTES) throw new Error("The backup is over 4 GB.");
  }

  const directorySize = directory.reduce((sum, part) => sum + part.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, ZIP_END_RECORD, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);

  return new Blob([...entries, ...directory, end], { type: "application/zip" });
};

const isZip = async (blob) => {
  const head = new DataView(await blob.slice(0, 4).arrayBuffer());
  return head.byteLength === 4 && head.getUint32(0, true) === ZIP_LOCAL_HEADER;
};

// Read a zip written by createZip into a Map of name -> Blob. Compressed
// entries are skipped, since this only needs to read its own backups.
const readZip = async (blob) => {
  const readView = async (start, length) => {
    if (start < 0 || start + length > blob.size) throw new Error("Corrupt zip.");
    return new DataView(await blob.slice(start, start + length).arrayBuffer());
  };

  // The end record sits at the very end, after an optional comment of up to 64 KB
  const tailLength = Math.min(blob.size, 22 + 0xffff);
  const tail = await readView(blob.size - tailLength, tailLength);
  let endAt = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === ZIP_END_RECORD) {
      endAt = i;
      break;
    }
  }
  if (endAt < 0) throw new Error("Not a zip file.");

  const count = tail.getUint16(endAt + 10, true);
  const directorySize = tail.getUint32(endAt + 12, true);
  const directoryStart = tail.getUint32(endAt + 16, true);
  const directory = await readView(directoryStart, directorySize);
  const decoder = new TextDecoder();
  const files = new Map();

  let at = 0;
  for (let n = 0; n < count; n++) {
    if (
      at + 46 > directory.byteLength ||
      directory.getUint32(at, true) !== ZIP_CENTRAL_HEADER
    ) {
      throw new Error("Corrupt zip.");
    }
    const method = directory.getUint16(at + 10, true);
    const size = directory.getUint32(at + 20, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extraLength = directory.getUint16(at + 30, true);
    const commentLength = directory.getUint16(at + 32, true);
    const localStart = directory.getUint32(at + 42, true);
    if (at + 46 + nameLength > directory.byteLength) throw new Error("Corrupt zip.");
    const name = decoder.decode(
      new Uint8Array(directory.buffer, directory.byteOffset + at + 46, nameLength)
    );
    at += 46 + nameLength + extraLength + commentLength;

    if (method !== 0) continue;

    const local = await readView(localStart, 30);
    if (local.getUint32(0, true) !== ZIP_LOCAL_HEADER) throw new Error("Corrupt zip.");
    const dataStart =
      localStart + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    if (dataStart + size > blob.size) throw new Error("Corrupt zip.");
    files.set(name, blob.slice(dataStart, dataStart + size));
  }

  return files;
};
