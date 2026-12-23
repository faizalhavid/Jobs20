import { db, getSingletonUser } from "@/lib/db";
import { generateDraft } from "@/lib/jobs/generate";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

export const maxDuration = 60;

const busy409 = (status: string, id: string) => {
  const p = getAiProgress(id);
  return Response.json({ error: `Another AI step is already running for this job (${p?.label ?? status}) — wait for it to finish before starting a new one.`, aiProgress: p }, { status: 409 });
};
import { z } from "zod";

const Body = z.object({
  language: z.string().optional(), tone: z.string().optional(), coverLetter: z.boolean().optional(),
  sections: z.array(z.enum(["subject", "body", "coverLetter"])).optional(),
}).optional();

/** POST {language?, tone?, coverLetter?} -> async generation (draft_ready when done; poll job). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (isAiBusyStatus(job.status) || getAiProgress(id)) return busy409(job.status, id);
  if (!job.extractedAt) return Response.json({ error: "job not extracted yet" }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  await generateDraft(id, parsed.success ? parsed.data ?? {} : {});
  return Response.json({ ok: true, generated: id });
}

/** PATCH latest draft fields (editor autosave): {subject?, body?, coverLetter?, recipient?} */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (job.status === "generating" || getAiProgress(id)?.flow === "generate") return busy409(job.status, id);
  const draft = await db.applicationDraft.findFirst({ where: { jobId: id }, orderBy: { version: "desc" } });
  if (!draft) return Response.json({ error: "no draft yet" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const updated = await db.applicationDraft.update({
    where: { id: draft.id },
    data: {
      subject: typeof b.subject === "string" ? b.subject : draft.subject,
      body: typeof b.body === "string" ? b.body : draft.body,
      coverLetter: typeof b.coverLetter === "string" ? b.coverLetter : draft.coverLetter,
      recipient: typeof b.recipient === "string" ? b.recipient : draft.recipient,
    },
  });
  return Response.json(updated);
}
