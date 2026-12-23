import { db, getSingletonUser } from "@/lib/db";
import { analyzeJob } from "@/lib/jobs/analyze";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

export const maxDuration = 60;

/** Run fit analysis + CV recommendation (cloud-first, synchronous for Vercel). */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  const busy = getAiProgress(id);
  if (isAiBusyStatus(job.status) || busy) {
    return Response.json({ error: `Another AI step is already running for this job (${busy?.label ?? job.status}) — wait for it to finish first.`, aiProgress: busy }, { status: 409 });
  }
  if (!job.extractedAt) return Response.json({ error: "job not extracted yet" }, { status: 409 });
  await analyzeJob(id);
  return Response.json({ ok: true, analyzed: id });
}
