import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const BLOB_API = "https://blob.vercel-storage.com";

export function sanitizeFileName(name: string, fallback = "file.bin"): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || fallback;
}

/** Unified file storage: uses Vercel Blob when BLOB_READ_WRITE_TOKEN is set,
 *  falling back to local data/files/ in development. */
export async function saveStoredFile(
  folder: "cvs" | "jobs",
  userId: string,
  fileName: string,
  bytes: Buffer,
  contentType = "application/octet-stream",
): Promise<{ storedName: string; filePath: string }> {
  const safe = sanitizeFileName(fileName);
  const storedName = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

  if (blobToken) {
    const pathname = `job20/${folder}/${storedName}`;
    const res = await fetch(`${BLOB_API}/${pathname}`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${blobToken}`,
        "x-api-version": "7",
        "content-type": contentType,
      },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) {
      throw new Error(`Blob upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
    const data = (await res.json()) as { url: string };
    return { storedName, filePath: data.url };
  }

  const dir = join(process.cwd(), "data", "files", folder);
  await mkdir(dir, { recursive: true });
  const filePath = join(dir, storedName);
  await writeFile(filePath, bytes);
  return { storedName, filePath };
}

export async function readStoredFile(filePath: string): Promise<Buffer | null> {
  if (filePath.startsWith("https://") || filePath.startsWith("http://")) {
    try {
      const headers: Record<string, string> = {};
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        headers.authorization = `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`;
      }
      const res = await fetch(filePath, { headers });
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return null;
    }
  }
  return readFile(filePath).catch(() => null);
}

export async function deleteStoredFile(filePath: string): Promise<void> {
  if (filePath.startsWith("https://") || filePath.startsWith("http://")) {
    const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
    if (!blobToken) return;
    await fetch(`${BLOB_API}/delete`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${blobToken}`,
        "x-api-version": "7",
        "content-type": "application/json",
      },
      body: JSON.stringify({ urls: [filePath] }),
    }).catch(() => {});
    return;
  }
  await unlink(filePath).catch(() => {});
}
