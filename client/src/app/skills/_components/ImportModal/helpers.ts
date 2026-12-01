import { ACCEPTED_EXTENSIONS, MAX_IMPORT_BYTES } from "./constants";

export type FileProblem = "badType" | "emptyFile" | "tooLarge";

/** Why a picked file cannot be uploaded; `null` when it can. */
export function fileProblem(file: { name: string; size: number }): FileProblem | null {
  const name = file.name.toLowerCase();
  if (!ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext))) return "badType";
  if (file.size === 0) return "emptyFile";
  if (file.size > MAX_IMPORT_BYTES) return "tooLarge";
  return null;
}

/** File content as base64. The browser encodes it, so size does not hit any argument limit. */
export function readFileAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
