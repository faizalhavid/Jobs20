import { after } from "next/server";
import { db, getSingletonUser } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";
import { createGmailDraft, sendGmail, resolveEncryptedRefreshToken, type MailAttachment } from "@/lib/gmail";
import { recordDraftFeedback } from "@/lib/training/feedback";
import { z } from "zod";
import { getAiProgress } from "@/lib/ai/progress";

const Body = z.object({
  action: z.enum(["draft", "send"]),
  cvId: z.string().optional(),
  confirmUnsupported: z.boolean().optional(), // explicit user override of claim-validation warnings
});

/**
 * Create Gmail Draft OR Send — only via this explicit per-action endpoint (D-4).
 * Guards: draft exists, recipient+subject+body present, claim validation ok (or explicit override),
 * Gmail connected. Records Application + GmailMessage + snapshot; job status advances.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { action, cvId, confirmUnsupported } = parsed.data;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  const busyP = getAiProgress(id);
  if (busyP || job.status === "generating" || job.status === "extracting" || job.status === "analyzing")
    return Response.json({ error: `An AI step is still running for this job (${busyP?.label ?? job.status}) — wait for it to finish before sending or drafting.`, aiProgress: busyP }, { status: 409 });
  const draft = await db.applicationDraft.findFirst({ where: { jobId: id }, orderBy: { version: "desc" } });
  if (!draft) return Response.json({ error: "no draft to send — generate one first" }, { status: 409 });
  // Idempotency guard (bug fix): this exact draft version already sent/created — never duplicate.
  const existing = await db.application.findFirst({ where: { draftId: draft.id, channel: action === "draft" ? "gmail_draft" : "gmail_send" } });
  if (existing) return Response.json({ error: `this draft v${draft.version} was already ${action === "draft" ? "created as a Gmail draft" : "sent"} (${existing.status}) — regenerate to create a new version`, existing }, { status: 409 });
  if (!draft.recipient || !draft.subject?.trim() || !draft.body?.trim())
    return Response.json({ error: "recipient, subject and body are all required" }, { status: 422 });

  const validation = (() => { try { return draft.validation ? JSON.parse(draft.validation) : null; } catch { return null; } })();
  if (validation && validation.ok === false && !confirmUnsupported)
    return Response.json({ error: "claim validation found unsupported claims — fix the draft or explicitly confirm override", validation }, { status: 409 });

  const token = await resolveEncryptedRefreshToken(user.id);
  if (!token) return Response.json({ error: "Gmail not connected — connect in Settings first" }, { status: 428 });

  // Attachments: chosen/default CV + cover letter text (if present).
  const attachments: MailAttachment[] = [];
  const cv = cvId
    ? await db.cvDocument.findFirst({ where: { id: cvId, userId: user.id } })
    : await db.cvDocument.findFirst({ where: { userId: user.id, isDefault: true } }) ?? await db.cvDocument.findFirst({ where: { userId: user.id } });
  if (cv) {
    const bytes = await readStoredFile(cv.filePath);
    if (bytes) attachments.push({ fileName: cv.fileName, bytes, mimeType: cv.filePath.endsWith(".pdf") ? "application/pdf" : "application/octet-stream" });
  }
  if (draft.coverLetter?.trim()) {
    attachments.push({ fileName: "Cover_Letter.txt", bytes: Buffer.from(draft.coverLetter, "utf8"), mimeType: "text/plain" });
  }

  const msg = { to: draft.recipient, subject: draft.subject, body: draft.body, attachments };
  try {
    const gmailId = action === "draft" ? await createGmailDraft(token, msg) : await sendGmail(token, msg);
    const application = await db.application.create({
      data: {
        jobId: id, draftId: draft.id, channel: action === "draft" ? "gmail_draft" : "gmail_send",
        status: action === "draft" ? "draft_created" : "sent",
        sentAt: action === "send" ? new Date() : null,
        snapshot: JSON.stringify({ to: msg.to, subject: msg.subject, body: msg.body, attachments: attachments.map((a) => a.fileName), draftVersion: draft.version }),
        messages: { create: { gmailId, action: action === "draft" ? "draft_created" : "sent" } },
      },
    });
    await db.job.update({ where: { id }, data: { status: action === "draft" ? "draft_created" : "sent" } });
    if (action === "send") {
      after(async () => {
        const firstDraft = await db.applicationDraft.findFirst({
          where: { jobId: id },
          orderBy: { version: "asc" },
          select: { subject: true, body: true },
        });
        await recordDraftFeedback({
          userId: user.id,
          jobId: id,
          channel: "gmail_send",
          tone: draft.tone,
          language: draft.language,
          draftVersion: draft.version,
          initialSubject: firstDraft?.subject ?? draft.subject ?? "",
          initialBody: firstDraft?.body ?? draft.body ?? "",
          finalSubject: draft.subject ?? "",
          finalBody: draft.body ?? "",
        });
      });
    }
    return Response.json({ ok: true, action, gmailId, applicationId: application.id });
  } catch (e) {
    console.error(`[gmail] ${action} failed for job ${id}:`, e);
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 400) : String(e) }, { status: 502 });
  }
}
