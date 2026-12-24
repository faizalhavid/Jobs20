import { db, getSingletonUser } from "@/lib/db";
import { fetchJobUrl, saveJobUpload } from "@/lib/jobs/capture";
import {
  ALLOWED_JOB_IMAGE_MIMES,
  MAX_JOB_FILE_BYTES,
  MAX_OCR_TEXT_CHARS,
  getDailyUploadQuota,
  hasValidFileSignature,
} from "@/lib/jobs/limits";
import { processJob } from "@/lib/jobs/process";
import { getAiProgress } from "@/lib/ai/progress";

export const maxDuration = 60;

export async function GET(req: Request) {
  const user = await getSingletonUser();
  const withMeta = new URL(req.url).searchParams.get("meta") === "1";

  const jobsQuery = db.job.findMany({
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

  if (!withMeta) {
    const jobs = await jobsQuery;
    return Response.json(jobs.map((j) => ({ ...j, aiProgress: getAiProgress(j.id) })));
  }

  const [jobs, quota, profile, cvCount] = await Promise.all([
    jobsQuery,
    getDailyUploadQuota(user),
    db.candidateProfile.findUnique({
      where: { userId: user.id },
      select: { headline: true, _count: { select: { skills: true } } },
    }),
    db.cvDocument.count({ where: { userId: user.id } }),
  ]);

  const needsSetup = !profile?.headline?.trim() || (profile?._count.skills ?? 0) === 0 || cvCount === 0;
  return Response.json({
    jobs: jobs.map((j) => ({ ...j, aiProgress: getAiProgress(j.id) })),
    quota,
    needsSetup,
  });
}

async function createAndProcess(userId: string, data: { sourceType: string; rawSource: string; rawFilePath?: string }, useVisionAi = false) {
  const job = await db.job.create({ data: { userId, ...data } });
  await processJob(job.id, { useVisionAi });
  const updated = await db.job.findUnique({ where: { id: job.id } });
  return Response.json(updated ?? job, { status: 201 });
}

/** Capture: JSON {text} | {url} — or multipart {file, ocrText?} for image/pdf. */
export async function POST(req: Request) {
  const user = await getSingletonUser();
  const ct = req.headers.get("content-type") ?? "";

  if (ct.includes("multipart/form-data")) {
    const quota = await getDailyUploadQuota(user);
    if (!quota.allowed) {
      return Response.json(
        {
          error: `Daily file upload limit reached (${quota.used}/${quota.limit}). Paste text or try again tomorrow.`,
          quota,
        },
        { status: 429 },
      );
    }

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return Response.json({ error: "missing file field" }, { status: 400 });
    if (file.size === 0) return Response.json({ error: "file is empty" }, { status: 400 });
    if (file.size > MAX_JOB_FILE_BYTES) {
      return Response.json({ error: `file too large (max ${Math.round(MAX_JOB_FILE_BYTES / (1024 * 1024))} MB)` }, { status: 413 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const isPdf = ext === "pdf" || file.type === "application/pdf";
    const isImage = ALLOWED_JOB_IMAGE_MIMES.has(file.type) || ["jpg", "jpeg", "png", "webp"].includes(ext);
    if (!isPdf && !isImage) {
      return Response.json({ error: "unsupported file type (JPEG, PNG, WebP, or PDF only)" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!hasValidFileSignature(bytes, isPdf ? "pdf" : "image")) {
      return Response.json({ error: "invalid or corrupted file contents" }, { status: 400 });
    }

    const rawOcr = form?.get("ocrText");
    const useVisionAi = form?.get("useVisionAi") === "true";
    const ocrText = typeof rawOcr === "string" ? rawOcr.trim().slice(0, MAX_OCR_TEXT_CHARS) : "";
    const filePath = await saveJobUpload(user.id, file.name, bytes);
    const rawSource = ocrText.length >= 30
      ? ocrText
      : `[${isPdf ? "PDF" : "image"} upload: ${file.name}]`;

    return createAndProcess(user.id, {
      sourceType: isPdf ? "pdf" : "image",
      rawSource,
      rawFilePath: filePath,
    }, useVisionAi);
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
