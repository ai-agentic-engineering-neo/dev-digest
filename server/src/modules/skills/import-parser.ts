import { unzipSync } from 'fflate';
import type { SkillImportPreview, SkillImportRequest } from '@devdigest/shared';
import { BadRequestError } from '../../platform/errors.js';
import { ARCHIVE_MAX_ENTRIES, ARCHIVE_MAX_UNCOMPRESSED_BYTES, IMPORT_MAX_FILE_BYTES } from './constants.js';
import {
  assertArchiveWithinLimits,
  buildImportPreview,
  detectImportFileKind,
  getFileStem,
  pickArchiveMarkdown,
} from './helpers.js';
import type { ArchiveEntry, ImportedMarkdown } from './types.js';

/**
 * Skill import: turns an uploaded .md or .zip (base64) into a preview.
 *
 * Everything happens in memory. Nothing is written to disk, and nothing from
 * the upload is executed, required or evaluated: an archive is listed from its
 * central directory, only the one chosen markdown entry is inflated, and its
 * front matter is read by a hand-written `key: value` parser.
 */

const BASE64_BODY = /^[A-Za-z0-9+/]*={0,2}$/;
const DATA_URL_PREFIX = /^data:[^,]*;base64,/;

/** Parse an upload into the fields the user confirms before saving. Saves nothing. */
export function parseSkillImport(request: SkillImportRequest): SkillImportPreview {
  const kind = detectImportFileKind(request.filename);
  const bytes = decodeBase64Content(request.content_base64);

  if (kind === 'markdown') {
    return buildImportPreview({
      text: decodeUtf8(bytes),
      fallbackName: getFileStem(request.filename),
      skippedFiles: [],
    });
  }

  return buildImportPreview(readArchiveMarkdown(bytes, request.filename));
}

/** Decode base64 (an optional `data:…;base64,` prefix is allowed) and enforce the 1 MB limit. */
export function decodeBase64Content(content: string): Uint8Array {
  const compact = content.replace(DATA_URL_PREFIX, '').replace(/\s+/g, '');

  if (!BASE64_BODY.test(compact) || compact.length % 4 === 1) {
    throw new BadRequestError('The file content is not valid base64.');
  }

  const estimatedBytes = Math.floor((compact.length * 3) / 4);
  if (estimatedBytes > IMPORT_MAX_FILE_BYTES + 2) {
    throw new BadRequestError('The file is larger than 1 MB.');
  }

  const bytes = new Uint8Array(Buffer.from(compact, 'base64'));
  if (bytes.byteLength > IMPORT_MAX_FILE_BYTES) {
    throw new BadRequestError('The file is larger than 1 MB.');
  }

  if (bytes.byteLength === 0) {
    throw new BadRequestError('The file is empty.');
  }

  return bytes;
}

/** Strict UTF-8: a file with invalid byte sequences is refused rather than silently repaired. */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new BadRequestError('The markdown file is not valid UTF-8 text.');
  }
}

/**
 * List the archive, check its limits, then inflate only the chosen markdown
 * entry. fflate inflates into a buffer of the entry's declared size and never
 * grows it, so a lying header can't produce more than the size checked here.
 */
function readArchiveMarkdown(bytes: Uint8Array, archiveName: string): ImportedMarkdown {
  const entries = listArchiveEntries(bytes);
  const picked = pickArchiveMarkdown(entries, archiveName);

  const unzipped = unzipArchive(bytes, (entryName) => {
    return entryName === picked.entryName;
  });
  const content = unzipped[picked.entryName];

  if (!content) {
    throw new BadRequestError('The markdown file in the archive could not be read.');
  }

  if (content.byteLength > ARCHIVE_MAX_UNCOMPRESSED_BYTES) {
    throw new BadRequestError('The markdown file in the archive is too large.');
  }

  return {
    text: decodeUtf8(content),
    fallbackName: picked.fallbackName,
    skippedFiles: picked.skippedFiles,
  };
}

/** Read every entry's name and declared size without inflating anything. Stops early past the limits. */
function listArchiveEntries(bytes: Uint8Array): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  let totalOriginalSize = 0;

  unzipArchive(bytes, (entryName, originalSize) => {
    entries.push({ name: entryName, originalSize });
    totalOriginalSize += originalSize;

    if (entries.length > ARCHIVE_MAX_ENTRIES || totalOriginalSize > ARCHIVE_MAX_UNCOMPRESSED_BYTES) {
      assertArchiveWithinLimits(entries.length, totalOriginalSize);
    }

    return false;
  });

  assertArchiveWithinLimits(entries.length, totalOriginalSize);

  return entries;
}

function unzipArchive(
  bytes: Uint8Array,
  shouldInflate: (entryName: string, originalSize: number) => boolean,
): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes, {
      filter: (file) => {
        return shouldInflate(file.name, file.originalSize);
      },
    });
  } catch (error) {
    if (error instanceof BadRequestError) {
      throw error;
    }

    throw new BadRequestError('The archive could not be read. Upload a valid .zip file.');
  }
}
