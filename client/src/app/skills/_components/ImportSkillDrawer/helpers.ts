import { ACCEPTED_EXTENSIONS, MAX_IMPORT_BYTES } from "./constants";

export type FileProblem = "badType" | "tooLarge";

export function checkImportFile(file: { name: string; size: number }): FileProblem | null {
  const lower = file.name.toLowerCase();
  if (!ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return "badType";
  if (file.size > MAX_IMPORT_BYTES) return "tooLarge";
  return null;
}

/** Strip the `data:<mime>;base64,` prefix a FileReader data URL carries. */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma === -1 ? dataUrl : dataUrl.slice(comma + 1);
}

/** Read a File as base64 (no prefix) — bytes go to the server as-is. */
export function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(dataUrlToBase64(String(reader.result ?? "")));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}
