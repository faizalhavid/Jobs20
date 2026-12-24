import { db } from "@/lib/db";

/** Anti-abuse & Vercel-safe upload limits. */
export const MAX_JOB_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (under Vercel's 4.5 MB body limit)
export const MAX_IMAGE_DIMENSION = 4096; // px
export const DAILY_FILE_UPLOAD_LIMIT = 5;
export const MAX_OCR_TEXT_CHARS = 30_000;
export const MIN_OCR_TEXT_FOR_TEXT_LLM = 150;

export const ALLOWED_JOB_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isSpecialUser(user: { email?: string | null; isUnlimited?: boolean }): boolean {
  if (user.isUnlimited) return true;
  const email = user.email?.trim().toLowerCase();
  if (!email) return false;
  const allowList = (process.env.UNLIMITED_USER_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allowList.includes(email);
}

/** Validate file magic bytes to prevent spoofed MIME types/extensions. */
export function hasValidFileSignature(bytes: Buffer, kind: "pdf" | "image"): boolean {
  if (bytes.length < 12) return false;
  if (kind === "pdf") {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return true;
  return false;
}

export async function getDailyUploadQuota(user: { id: string; email?: string | null; isUnlimited?: boolean }) {
  const unlimited = isSpecialUser(user);
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const used = await db.job.count({
    where: {
      userId: user.id,
      sourceType: { in: ["image", "pdf"] },
      createdAt: { gte: startOfDay },
    },
  });
  return {
    used,
    limit: DAILY_FILE_UPLOAD_LIMIT,
    remaining: unlimited ? null : Math.max(0, DAILY_FILE_UPLOAD_LIMIT - used),
    unlimited,
    allowed: unlimited || used < DAILY_FILE_UPLOAD_LIMIT,
  };
}
