import { deleteStoredFile, saveStoredFile } from "./storage";

/** Local/Blob CV file storage. Randomized stored names prevent path traversal. */
export const MAX_CV_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_CV_EXTS = new Set(["pdf", "doc", "docx"]);

export function cvExt(fileName: string): string {
  return fileName.split(".").pop()?.toLowerCase() ?? "";
}

export async function saveCvFile(userId: string, fileName: string, bytes: Buffer) {
  const ext = cvExt(fileName);
  const contentType = ext === "pdf" ? "application/pdf" : "application/octet-stream";
  return saveStoredFile("cvs", userId, fileName, bytes, contentType);
}

export async function deleteCvFile(filePath: string) {
  return deleteStoredFile(filePath);
}
