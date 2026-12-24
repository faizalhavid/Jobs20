import { db } from "@/lib/db";
import { extractJobFromImageForGoal, loadUserAiSettings, type ResolvedAi } from "@/lib/ai/registry";
import { mapEffortForGoal } from "@/lib/ai/effort";
import { similarity, DUPLICATE_THRESHOLD } from "@/lib/spike/dedupe";
import { downscaleImage, extractPdfText } from "./capture";
import { parseJobText } from "./parse-text";
import { readStoredFile } from "@/lib/storage";
import { setAiProgress, clearAiProgress, aiLockConflict } from "@/lib/ai/progress";

export const MAX_EXTRACTED_DESCRIPTION_CHARS = 8000;
export const MAX_EXTRACTED_REQUIREMENTS = 20;

export function isExtractionTooLong(extracted: { description: string | null; requirements: string[] }): boolean {
  return (extracted.description?.length ?? 0) > MAX_EXTRACTED_DESCRIPTION_CHARS || extracted.requirements.length > MAX_EXTRACTED_REQUIREMENTS;
}

export const EXTRACT_VISION_TIMEOUT_MS = Number(process.env.EXTRACT_VISION_TIMEOUT_MS ?? 55_000);

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${Math.round(ms / 1000)}s`)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

/** Extraction pipeline: free rule-based parsing by default (zero AI cost).
 *  Vision AI is ONLY invoked when the caller explicitly sets `{ useVisionAi: true }`. */
export async function processJob(jobId: string, opts: { useVisionAi?: boolean } = {}): Promise<void> {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (aiLockConflict(jobId, "extract") || ["analyzing", "generating"].includes(job.status)) {
    console.warn(`[jobs] process ${jobId} skipped: another AI step is running`);
    return;
  }
  try {
    await db.job.update({ where: { id: jobId }, data: { status: "extracting" } });
    setAiProgress(jobId, "extract", 0);

    let extracted;
    let usedVision = false;
    let resolved: ResolvedAi | null = null;
    setAiProgress(jobId, "extract", 1);

    const isPlaceholder =
      job.rawSource.startsWith("[image upload:") || job.rawSource.startsWith("[PDF upload:");

    if (opts.useVisionAi && (job.sourceType === "image" || job.sourceType === "pdf") && job.rawFilePath) {
      usedVision = true;
      const aiSettings = await loadUserAiSettings(job.userId);
      const bytes = await readStoredFile(job.rawFilePath);
      if (!bytes) throw new Error("Uploaded file not found in storage");
      const small = await downscaleImage(bytes);
      const dataUrl = `data:image/jpeg;base64,${small.toString("base64")}`;
      extracted = await withTimeout(
        extractJobFromImageForGoal(dataUrl, aiSettings, {}, (r) => { resolved = r; }),
        EXTRACT_VISION_TIMEOUT_MS,
        "Vision AI extraction",
      );
    } else if (job.sourceType === "pdf" && job.rawFilePath && isPlaceholder) {
      const bytes = await readStoredFile(job.rawFilePath);
      if (!bytes) throw new Error("Uploaded PDF not found in storage");
      const text = await extractPdfText(new Uint8Array(bytes));
      if (text.length < 30) {
        // Scanned PDF with no text layer — let user fill manually or explicitly click Vision AI
        await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } });
        return;
      }
      extracted = parseJobText(text);
    } else if (job.sourceType === "image" && isPlaceholder) {
      // No client-side OCR text yet — avoid spending Vision AI automatically
      await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } });
      return;
    } else {
      // Zero-AI deterministic parser for OCR text, pasted text, URL text, or PDF text
      extracted = parseJobText(job.rawSource);
    }

    if (isExtractionTooLong(extracted)) {
      console.warn(`[jobs] process ${jobId}: extraction result too long — manual entry required`);
      throw new Error("extraction result too long");
    }

    setAiProgress(jobId, "extract", 2);
    await db.job.update({
      where: { id: jobId },
      data: {
        company: extracted.company,
        title: extracted.title,
        location: extracted.location,
        employmentType: extracted.employmentType,
        language: extracted.language,
        deadline: extracted.deadline,
        recruiterEmail: extracted.recruiterEmail,
        applicationInstructions: extracted.applicationInstructions,
        requirements: JSON.stringify(extracted.requirements),
        description: extracted.description,
        extractedAt: new Date(),
        status: "extracted",
      },
    });

    if (usedVision) {
      const used = resolved as ResolvedAi | null;
      await db.aiUsageLog.create({
        data: {
          jobId,
          capability: "vision",
          goal: "capture.extract-vision",
          provider: used?.providerId ?? "unknown",
          model: used?.model ?? "unknown",
          effort: mapEffortForGoal("capture.extract-vision"),
        },
      });
    }

    setAiProgress(jobId, "extract", 3);
    const others = await db.job.findMany({
      where: { id: { not: jobId }, userId: job.userId, status: { not: "archived" } },
      select: { id: true, company: true, title: true, rawSource: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    for (const o of others) {
      const score = similarity(
        { company: extracted.company, title: extracted.title, text: job.rawSource },
        { company: o.company, title: o.title, text: o.rawSource },
      );
      if (score >= DUPLICATE_THRESHOLD) {
        const [a, b] = [jobId, o.id].sort();
        await db.duplicateLink.upsert({
          where: { jobAId_jobBId: { jobAId: a, jobBId: b } },
          update: {},
          create: { jobAId: a, jobBId: b, score, resolution: "pending" },
        });
        await db.job.update({ where: { id: jobId }, data: { status: "duplicate_review" } });
      }
    }
  } catch (e) {
    console.error(`[jobs] process ${jobId} failed:`, e);
    await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } }).catch(() => {});
  } finally {
    clearAiProgress(jobId);
  }
}
