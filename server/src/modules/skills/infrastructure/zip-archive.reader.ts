/**
 * Zip reader for skill imports. Lists entries from the central directory without
 * decompressing anything; `read` inflates a single entry in small steps (fflate)
 * and stops as soon as the output passes the limit, so a zip bomb that lies
 * about its size cannot exhaust memory or CPU. Nothing touches the disk.
 * ZIP64, encrypted and multi-disk archives are rejected.
 */
import { Inflate } from 'fflate';
import type { ArchiveReader } from '../application/ports.js';
import { importInvalid, importTooLarge } from '../domain/errors.js';
import type { ArchiveEntry } from '../domain/skill-import.js';

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_BYTES = 22;
const CENTRAL_BYTES = 46;
const LOCAL_BYTES = 30;
const MAX_COMMENT_BYTES = 0xffff;
const STORED = 0;
const DEFLATED = 8;
/** Compressed bytes fed per step: deflate expands at most ~1032×, so ~1 MB per step. */
const INFLATE_STEP_BYTES = 1024;

interface CentralRecord {
  flags: number;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

export class ZipArchiveReader implements ArchiveReader {
  list(data: Uint8Array, maxEntries: number): ArchiveEntry[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const end = findEnd(view);
    const total = view.getUint16(end + 10, true);
    if (total > maxEntries) {
      throw importTooLarge(`The archive has more than ${maxEntries} entries`);
    }

    const names = new TextDecoder('utf-8');
    const entries: ArchiveEntry[] = [];
    let at = view.getUint32(end + 16, true);
    for (let i = 0; i < total; i++) {
      if (at + CENTRAL_BYTES > end || view.getUint32(at, true) !== CENTRAL_SIGNATURE) {
        throw corrupt();
      }
      const nameLength = view.getUint16(at + 28, true);
      const next =
        at + CENTRAL_BYTES + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (next > end) throw corrupt();
      const record: CentralRecord = {
        flags: view.getUint16(at + 8, true),
        method: view.getUint16(at + 10, true),
        compressedSize: view.getUint32(at + 20, true),
        size: view.getUint32(at + 24, true),
        localOffset: view.getUint32(at + 42, true),
      };
      const path = names.decode(data.subarray(at + CENTRAL_BYTES, at + CENTRAL_BYTES + nameLength));
      entries.push({ path, read: (maxBytes) => readEntry(data, record, maxBytes) });
      at = next;
    }
    return entries;
  }
}

/** The end-of-central-directory record sits before an optional comment. */
function findEnd(view: DataView): number {
  const last = view.byteLength - END_BYTES;
  for (let at = last; at >= 0 && last - at <= MAX_COMMENT_BYTES; at--) {
    if (view.getUint32(at, true) === END_SIGNATURE) return at;
  }
  throw importInvalid('The file is not a zip archive');
}

function readEntry(data: Uint8Array, record: CentralRecord, maxBytes: number): Uint8Array {
  const tooLarge = () =>
    importTooLarge(`The markdown file is larger than ${Math.floor(maxBytes / 1024)} KB`);
  // The declared size is only an early exit; the real output is measured below.
  if (record.size > maxBytes) throw tooLarge();
  if (record.flags & 1) throw importInvalid('Encrypted archives are not supported');

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const at = record.localOffset;
  if (at + LOCAL_BYTES > data.byteLength || view.getUint32(at, true) !== LOCAL_SIGNATURE) {
    throw corrupt();
  }
  const start = at + LOCAL_BYTES + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const stop = start + record.compressedSize;
  if (stop > data.byteLength) throw corrupt();
  const compressed = data.subarray(start, stop);

  if (record.method === STORED) {
    if (compressed.byteLength > maxBytes) throw tooLarge();
    return compressed;
  }
  if (record.method !== DEFLATED) throw importInvalid('Unsupported zip compression method');

  const chunks: Uint8Array[] = [];
  let length = 0;
  const inflate = new Inflate((chunk) => {
    length += chunk.byteLength;
    if (length > maxBytes) throw tooLarge();
    chunks.push(chunk);
  });
  try {
    let offset = 0;
    do {
      const next = offset + INFLATE_STEP_BYTES;
      inflate.push(compressed.subarray(offset, next), next >= compressed.byteLength);
      offset = next;
    } while (offset < compressed.byteLength);
  } catch (err) {
    // fflate errors carry a numeric code; ours (too large) is rethrown as is.
    if (typeof (err as { code?: unknown }).code === 'number') throw corrupt();
    throw err;
  }

  const out = new Uint8Array(length);
  let written = 0;
  for (const chunk of chunks) {
    out.set(chunk, written);
    written += chunk.byteLength;
  }
  return out;
}

function corrupt() {
  return importInvalid('The zip archive is corrupt or uses an unsupported format');
}
