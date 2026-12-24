import { db, getSingletonUser } from "@/lib/db";
import { processJob } from "@/lib/jobs/process";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

export const maxDuration = 60;

const busy409 = (job: { status: string }, id: string) => {
  const p = getAiProgress(id);
  return Response.json({ error: `Another AI step is already running for this job (${p?.label ?? job.status}) — wait for it to finish first.`, aiProgress: p }, { status: 409 });
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({
    where: { id, userId: user.id },
    include: { fit: true, drafts: true, applications: { include: { messages: true, followUps: true, notes: true }, orderBy: { createdAt: "desc" } } },
  });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  const duplicates = await db.duplicateLink.findMany({
    where: { OR: [{ jobAId: id }, { jobBId: id }], resolution: "pending" },
    include: { jobA: { select: { id: true, company: true, title: true } }, jobB: { select: { id: true, company: true, title: true } } },
  });
  return Response.json({ ...job, duplicates, aiProgress: getAiProgress(id) });
}

/** Retry extraction (rule-based by default; pass {useVisionAi: true} to opt into Vision AI). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (isAiBusyStatus(job.status) || getAiProgress(id)) return busy409(job, id);
  const body = await req.json().catch(() => ({}));
  const useVisionAi = body?.useVisionAi === true;
  await processJob(id, { useVisionAi });
  const updated = await db.job.findUnique({ where: { id } });
  return Response.json({ ok: true, job: updated });
}

/** Manual pipeline status update (e.g. mark applied/archived). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (isAiBusyStatus(job.status) || getAiProgress(id)) return busy409(job, id);
  const body = await req.json().catch(() => ({}));
  const allowed = new Set(["captured","extracted","needs_attention","duplicate_review","draft_ready","draft_created","sent","archived","analyzing"]);
  const status = typeof body?.status === "string" ? body.status : "";
  if (!allowed.has(status)) return Response.json({ error: "invalid status" }, { status: 400 });
  const updated = await db.job.update({ where: { id }, data: { status } });
  return Response.json(updated);
}
