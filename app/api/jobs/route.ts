import { db, getSingletonUser } from "@/lib/db";
import { MAX_JOB_FILE_BYTES, fetchJobUrl, saveJobUpload } from "@/lib/jobs/capture";
import { processJob } from "@/lib/jobs/process";
import { getAiProgress } from "@/lib/ai/progress";

export const maxDuration = 60;

export async function GET() {
  const user = await getSingletonUser();
  const jobs = await db.job.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      company: true,
      title: true,
      location: true,
      sourceType: true,
      status: true,
      deadline: true,
      createdAt: true,
      fit: { select: { score: true, priority: true } },
    },
  });
  return Response.json(jobs.map((j) => ({ ...j, aiProgress: getAiProgress(j.id) })));
}

async function createAndProcess(userId: string, data: { sourceType: string; rawSource: string; rawFilePath?: string }) {
  const job = await db.job.create({ data: { userId, ...data } });
  await processJob(job.id);
  const updated = await db.job.findUnique({ where: { id: job.id } });
  return Response.json(updated ?? job, { status: 201 });
}

/** Capture: JSON {text} | {url} — or multipart {file} for image/pdf. */
export async function POST(req: Request) {
  const user = await getSingletonUser();
  const ct = req.headers.get("content-type") ?? "";

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return Response.json({ error: "missing file field" }, { status: 400 });
    if (file.size > MAX_JOB_FILE_BYTES) return Response.json({ error: "file too large (>15MB)" }, { status: 400 });
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const isPdf = ext === "pdf" || file.type === "application/pdf";
    const isImage = file.type.startsWith("image/");
    if (!isPdf && !isImage) return Response.json({ error: "unsupported file (image or pdf only)" }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const filePath = await saveJobUpload(user.id, file.name, bytes);
    return createAndProcess(user.id, { sourceType: isPdf ? "pdf" : "image", rawSource: `[${isPdf ? "PDF" : "image"} upload: ${file.name}]`, rawFilePath: filePath });
  }

  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (url) {
    const fetched = await fetchJobUrl(url);
    if (!fetched.ok) return Response.json({ error: `URL fetch failed (${fetched.verdict}): ${fetched.detail}. Paste the posting text or upload a screenshot instead.` }, { status: 422 });
    return createAndProcess(user.id, { sourceType: "url", rawSource: fetched.text });
  }
  if (text.length < 30) return Response.json({ error: "paste at least a short job description as text" }, { status: 400 });
  return createAndProcess(user.id, { sourceType: "text", rawSource: text });
}
