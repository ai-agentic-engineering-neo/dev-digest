import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, SKIP_REASONS, type SkipReason } from "./constants";

/** Why a picked file is refused before upload, or null when it can be sent. */
export type FileProblem = { kind: "unsupported" } | { kind: "tooLarge"; size: number; max: number };

export function hasAcceptedExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function checkFile(file: { name: string; size: number }): FileProblem | null {
  if (!hasAcceptedExtension(file.name)) return { kind: "unsupported" };
  if (file.size > MAX_UPLOAD_BYTES) return { kind: "tooLarge", size: file.size, max: MAX_UPLOAD_BYTES };
  return null;
}

/** Human size: "512 B", "12.3 KB", "1.0 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** A server skip-reason code we have a string for, else null (render the raw code). */
export function knownReason(reason: string | null | undefined): SkipReason | null {
  return reason && (SKIP_REASONS as readonly string[]).includes(reason) ? (reason as SkipReason) : null;
}

/** Read a picked file as base64 (no `data:` prefix) for `SkillImportRequest.content_base64`. */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.onload = () => {
      const url = String(reader.result ?? "");
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}
