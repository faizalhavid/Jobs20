import { saveStoredFile } from "@/lib/storage";

/** Capture preprocessing: URL fetch, PDF text layer via unpdf, image downscaling via sharp. */
export const MAX_JOB_FILE_BYTES = 15 * 1024 * 1024;

export function stripHtml(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export type UrlFetchResult =
  | { ok: true; text: string }
  | { ok: false; verdict: "blocked" | "js-shell" | "fetch-error"; detail: string };

export async function fetchJobUrl(url: string, timeoutMs = 15000): Promise<UrlFetchResult> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36" },
      redirect: "follow",
    });
    const text = stripHtml(await res.text());
    if (res.status === 403 || res.status === 429) return { ok: false, verdict: "blocked", detail: `HTTP ${res.status}` };
    if (text.length < 800) return { ok: false, verdict: "js-shell", detail: `only ${text.length} chars extracted (likely JS-rendered)` };
    return { ok: true, text };
  } catch (e) {
    return { ok: false, verdict: "fetch-error", detail: e instanceof Error ? e.message : String(e) };
  }
}

/** PDF text layer. Returns "" for scanned/image PDFs (caller routes those to vision). */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return (Array.isArray(text) ? text.join("\n") : text).trim();
}

/** Downscale image to <=1024px wide JPEG buffer (vision cost control, S3). */
export async function downscaleImage(bytes: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp(bytes).rotate().resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
}

export async function saveJobUpload(userId: string, fileName: string, bytes: Buffer): Promise<string> {
  const ext = fileName.split(".").pop()?.toLowerCase();
  const contentType = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const { filePath } = await saveStoredFile("jobs", userId, fileName, bytes, contentType);
  return filePath;
}
