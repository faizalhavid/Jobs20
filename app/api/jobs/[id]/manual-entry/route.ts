import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";
import { getAiProgress, isAiBusyStatus } from "@/lib/ai/progress";

const Body = z.object({
  title: z.string().min(1, "Title is required."),
  company: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  recruiterEmail: z.string().nullable().optional(),
  applicationInstructions: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  requirements: z.array(z.string()).optional(),
}).strict();

/** PATCH manual entry for a job that has no extracted details yet.
 *  Marks the job as extracted (extractedAt set) without running any AI step. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const job = await db.job.findFirst({ where: { id, userId: user.id } });
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  if (job.extractedAt) return Response.json({ error: "job already extracted" }, { status: 409 });
  if (isAiBusyStatus(job.status) || getAiProgress(id)) return Response.json({ error: "Another AI step is already running for this job — wait for it to finish first.", aiProgress: getAiProgress(id) }, { status: 409 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "invalid input" }, { status: 400 });
  const data: Record<string, unknown> = { title: parsed.data.title.trim() };
  for (const key of ["company", "location", "employmentType", "language", "deadline", "recruiterEmail", "applicationInstructions", "description"] as const) {
    if (parsed.data[key] != null) data[key] = parsed.data[key];
  }
  if (parsed.data.requirements) data.requirements = JSON.stringify(parsed.data.requirements);
  const updated = await db.job.update({
    where: { id },
    data: { ...data, extractedAt: new Date(), status: "extracted" },
  });
  return Response.json(updated);
}
