import { db, getSingletonUser } from "@/lib/db";
import { createTemplateDraft } from "@/lib/jobs/templates";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

const busy409 = (job: { status: string }, id: string) => {
  const p = getAiProgress(id);
  return Response.json({ error: `Another AI step is already running for this job (${p?.label ?? job.status}) — wait for it to finish first.`, aiProgress: p }, { status: 409 });
};

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (isAiBusyStatus(job.status) || getAiProgress(id)) return busy409(job, id);
  if (!job.extractedAt) return Response.json({ error: "job not extracted yet" }, { status: 409 });
  let templateId: string | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    templateId = typeof body?.templateId === "string" ? body.templateId : undefined;
  } catch { /* ignore */ }
  try {
    await createTemplateDraft(id, templateId ?? "standard");
  } catch (e: any) {
    return Response.json({ error: e?.message ?? "template draft failed" }, { status: 400 });
  }
  // Return the job with relations (same shape as GET) so the client can refresh.
  const updated = await db.job.findFirst({
    where: { id, userId: user.id },
    include: { fit: true, drafts: true, applications: { include: { messages: true, followUps: true, notes: true }, orderBy: { createdAt: "desc" } } },
  });
  if (!updated) return Response.json({ error: "not found" }, { status: 404 });
  const duplicates = await db.duplicateLink.findMany({
    where: { OR: [{ jobAId: id }, { jobBId: id }], resolution: "pending" },
    include: { jobA: { select: { id: true, company: true, title: true } }, jobB: { select: { id: true, company: true, title: true } } },
  });
  return Response.json({ ...updated, duplicates, aiProgress: getAiProgress(id) });
}
