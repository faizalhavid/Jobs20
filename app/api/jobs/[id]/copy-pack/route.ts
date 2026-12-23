import { db, getSingletonUser } from "@/lib/db";

/** Portal-share logging (OQ-2, #2): record copy-pack usage as a copy_pack application so email-vs-portal share is measurable. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  const draft = await db.applicationDraft.findFirst({ where: { jobId: id }, orderBy: { version: "desc" } });
  if (!draft) return Response.json({ error: "no draft to copy" }, { status: 409 });
  const existing = await db.application.findFirst({ where: { draftId: draft.id, channel: "copy_pack" } });
  if (existing) return Response.json({ ok: true, already: true, applicationId: existing.id });
  const app = await db.application.create({
    data: {
      jobId: id, draftId: draft.id, channel: "copy_pack", status: "sent", sentAt: new Date(),
      snapshot: JSON.stringify({ to: draft.recipient, subject: draft.subject, body: draft.body, coverLetter: draft.coverLetter, draftVersion: draft.version, channel_note: "copied to portal/ATS by user" }),
    },
  });
  return Response.json({ ok: true, applicationId: app.id });
}
