/**
 * archive adapter — read-only ZIP reader for the skill import flow.
 *
 * Built on node:zlib (no third-party unzip): it reads the central directory,
 * lists entries WITHOUT decompressing them, and inflates only the entries the
 * caller asks for, each capped by `maxOutputLength` (zip-bomb guard). Nothing is
 * ever written to disk or executed. ZIP64, encrypted and non-deflate entries are
 * rejected; any structural problem becomes a ValidationError.
 */
import { inflateRawSync } from 'node:zlib';
import { ValidationError } from '../../platform/errors.js';

export interface ArchiveEntry {
  path: string;
  /** Uncompressed size as declared in the central directory. */
  size: number;
  directory: boolean;
  symlink: boolean;
  encrypted: boolean;
}

export interface ArchiveReader {
  /** List entries from the central directory. Decompresses nothing. */
  list(bytes: Uint8Array, maxEntries: number): ArchiveEntry[];
  /** Inflate one entry as UTF-8. Throws when its real size exceeds `maxBytes`. */
  readText(bytes: Uint8Array, path: string, maxBytes: number): string;
}

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const EOCD_MIN = 22;
const MAX_COMMENT = 0xffff;
const UNIX_HOST = 3;
const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

interface CentralRecord extends ArchiveEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

function malformed(reason: string): ValidationError {
  return new ValidationError('Malformed zip archive', { reason });
}

function findEocd(buf: Buffer): number {
  const stop = Math.max(0, buf.length - EOCD_MIN - MAX_COMMENT);
  for (let i = buf.length - EOCD_MIN; i >= stop; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  throw malformed('end of central directory not found');
}

function readCentral(buf: Buffer, maxEntries: number): CentralRecord[] {
  if (buf.length < EOCD_MIN) throw malformed('file too small');
  const eocd = findEocd(buf);
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw malformed('ZIP64 archives are not supported');
  }
  if (total > maxEntries) {
    throw new ValidationError('Archive has too many entries', { entries: total, max: maxEntries });
  }
  if (cdOffset + cdSize > eocd) throw malformed('central directory out of bounds');

  const records: CentralRecord[] = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== CDH_SIG) throw malformed('bad central directory entry');
    const madeBy = buf.readUInt16LE(p + 4);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const externalAttrs = buf.readUInt32LE(p + 38);
    const localOffset = buf.readUInt32LE(p + 42);
    const nameEnd = p + 46 + nameLen;
    if (nameEnd > eocd) throw malformed('entry name out of bounds');
    const path = buf.toString((flags & 0x800) !== 0 ? 'utf8' : 'latin1', p + 46, nameEnd);
    const mode = (externalAttrs >>> 16) & 0xffff;
    records.push({
      path,
      size,
      compressedSize,
      method,
      localOffset,
      directory: path.endsWith('/'),
      symlink: madeBy >> 8 === UNIX_HOST && (mode & S_IFMT) === S_IFLNK,
      encrypted: (flags & 0x1) !== 0,
    });
    p = nameEnd + extraLen + commentLen;
  }
  return records;
}

export class ZipArchiveReader implements ArchiveReader {
  list(bytes: Uint8Array, maxEntries: number): ArchiveEntry[] {
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    try {
      return readCentral(buf, maxEntries).map(({ path, size, directory, symlink, encrypted }) => ({
        path,
        size,
        directory,
        symlink,
        encrypted,
      }));
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      throw malformed('unreadable central directory');
    }
  }

  readText(bytes: Uint8Array, path: string, maxBytes: number): string {
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let record: CentralRecord | undefined;
    try {
      record = readCentral(buf, Number.MAX_SAFE_INTEGER).find((r) => r.path === path);
    } catch (e) {
      if (e instanceof ValidationError) throw e;
      throw malformed('unreadable central directory');
    }
    if (!record || record.directory) throw new ValidationError('Archive entry not found', { path });
    if (record.encrypted) throw new ValidationError('Encrypted archive entries are not supported', { path });
    if (record.size > maxBytes) {
      throw new ValidationError('Archive entry is too large', { path, size: record.size, max: maxBytes });
    }

    const p = record.localOffset;
    if (p + 30 > buf.length || buf.readUInt32LE(p) !== LFH_SIG) throw malformed('bad local header');
    const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
    const end = start + record.compressedSize;
    if (end > buf.length) throw malformed('entry data out of bounds');
    const data = buf.subarray(start, end);

    let out: Buffer;
    if (record.method === 0) {
      out = data;
    } else if (record.method === 8) {
      try {
        // The declared size can lie; maxOutputLength caps the REAL output.
        out = inflateRawSync(data, { maxOutputLength: maxBytes });
      } catch {
        throw new ValidationError('Archive entry is too large or corrupt', { path, max: maxBytes });
      }
    } else {
      throw new ValidationError('Unsupported zip compression method', { path, method: record.method });
    }
    if (out.length > maxBytes) {
      throw new ValidationError('Archive entry is too large', { path, max: maxBytes });
    }
    return out.toString('utf8');
  }
}
