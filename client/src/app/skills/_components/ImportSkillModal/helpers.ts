import type { SkillImportFile } from "@devdigest/shared";
import { BASE64_CHUNK_BYTES, IMPORT_MAX_BYTES } from "./constants";

/** Base64 of raw bytes, encoded in chunks so large files don't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK_BYTES));
  }
  return btoa(binary);
}

/** Error key (under `skills`) for a file we won't even send, or null. */
export function checkSkillFile(file: { name: string; size: number }): "import.unsupported" | "import.tooLarge" | null {
  if (!/\.(md|markdown|zip)$/i.test(file.name)) return "import.unsupported";
  if (file.size > IMPORT_MAX_BYTES) return "import.tooLarge";
  return null;
}

/** Used files first, then skipped, each alphabetical. */
export function sortImportFiles(files: SkillImportFile[]): SkillImportFile[] {
  return [...files].sort((a, b) =>
    a.status === b.status ? a.path.localeCompare(b.path) : a.status === "used" ? -1 : 1,
  );
}
