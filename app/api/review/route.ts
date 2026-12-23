import { db, getSingletonUser } from "@/lib/db";
import { createGmailDraft, resolveEncryptedRefreshToken } from "@/lib/gmail";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

/** Review center data: every job with latest draft, fit, and applications. */
export async function GET() {
  const user = await getSingletonUser();
  const jobs = await db.job.findMany({
    where: { userId: user.id, status: { not: "archived" } },
    orderBy: { createdAt: "desc" },
    include: {
      fit: { select: { score: true, priority: true } },
      drafts: { orderBy: { version: "desc" }, take: 1 },
      applications: { orderBy: { createdAt: "desc" } },
    },
  });
  return Response.json(jobs.map((j) => ({ ...j, aiProgress: getAiProgress(j.id) })));
}

const BulkBody = z.object({ jobIds: z.array(z.string()).min(1) });

/**
 * Bulk: create Gmail DRAFTS for selected jobs (never bulk-send — D-4/no-mass-apply).
 * Per-job results returned; validation-failing jobs are skipped+reported.
 */
export async function POST(req: Request) {
  const parsed = BulkBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const token = await resolveEncryptedRefreshToken(user.id);
  if (!token) return Response.json({ error: "Gmail not connected — connect in Settings first" }, { status: 428 });

  const results: { jobId: string; ok: boolean; gmailId?: string; error?: string }[] = [];
  for (const jobId of parsed.data.jobIds) {
    try {
      const job = await db.job.findFirst({ where: { id: jobId, userId: user.id } });
      if (!job) { results.push({ jobId, ok: false, error: "not found" }); continue; }
      const busyP = getAiProgress(jobId);
      if (busyP || isAiBusyStatus(job.status)) { results.push({ jobId, ok: false, error: `AI step running (${busyP?.label ?? job.status}) — skipped` }); continue; }
      const draft = await db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" } });
      if (!draft?.recipient || !draft.subject?.trim() || !draft.body?.trim()) { results.push({ jobId, ok: false, error: "draft incomplete (recipient/subject/body)" }); continue; }
      const validation = (() => { try { return draft.validation ? JSON.parse(draft.validation) : null; } catch { return null; } })();
      if (validation && validation.ok === false) { results.push({ jobId, ok: false, error: "claim validation failed — review in job page first" }); continue; }

      const attachments = [];
      const cv = await db.cvDocument.findFirst({ where: { userId: user.id, isDefault: true } }) ?? await db.cvDocument.findFirst({ where: { userId: user.id } });
      if (cv) {
        const bytes = await readFile(cv.filePath).catch(() => null);
        if (bytes) attachments.push({ fileName: cv.fileName, bytes, mimeType: cv.filePath.endsWith(".pdf") ? "application/pdf" : "application/octet-stream" });
      }
      if (draft.coverLetter?.trim()) attachments.push({ fileName: "Cover_Letter.txt", bytes: Buffer.from(draft.coverLetter, "utf8"), mimeType: "text/plain" });

      const gmailId = await createGmailDraft(token, { to: draft.recipient, subject: draft.subject, body: draft.body, attachments });
      await db.application.create({
        data: {
          jobId, draftId: draft.id, channel: "gmail_draft", status: "draft_created",
          snapshot: JSON.stringify({ to: draft.recipient, subject: draft.subject, body: draft.body, attachments: attachments.map((a) => a.fileName), draftVersion: draft.version, bulk: true }),
          messages: { create: { gmailId, action: "draft_created" } },
        },
      });
      await db.job.update({ where: { id: jobId }, data: { status: "draft_created" } });
      results.push({ jobId, ok: true, gmailId });
    } catch (e) {
      results.push({ jobId, ok: false, error: e instanceof Error ? e.message.slice(0, 200) : String(e) });
    }
  }
  return Response.json({ results });
}
