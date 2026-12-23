import { z } from "zod";
import { db } from "@/lib/db";
import { completeJsonForGoal, loadUserAiSettings, type ResolvedAi } from "@/lib/ai/registry";
import { setAiProgress, clearAiProgress, aiLockConflict } from "@/lib/ai/progress";

const FitOut = z.object({
  score: z.number().optional().default(0).transform((n) => Math.round(n <= 1 && n > 0 ? n * 100 : n)).pipe(z.number().min(0).max(100)),
  matched: z.array(z.object({ requirement: z.string().default(""), evidence: z.string().default("") }).passthrough()).optional().default([]),
  gaps: z.array(z.string()).optional().default([]),
  priority: z.string().optional().default("medium").transform((s) => s.toLowerCase()).pipe(z.enum(["high", "medium", "low"]).catch("medium")),
  rationale: z.string().optional().default(""),
}).passthrough();
const CvRecOut = z.object({ cvId: z.string().nullable(), rationale: z.string() });

/** Normalize provider variance: handles both {score, matched, gaps, rationale} and
 *  {job_fit_analysis: {overall_score, summary, requirements_coverage[] | requirements_assessment[]}}. */
export function normalizeFitRaw(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  const inner = (r.job_fit_analysis ?? r.fit_analysis ?? r.analysis ?? r) as Record<string, unknown>;
  const coverage = Array.isArray(inner.requirements_coverage)
    ? inner.requirements_coverage
    : Array.isArray(inner.requirements_assessment)
      ? inner.requirements_assessment
      : null;
  if (!coverage) return inner;

  const matched: { requirement: string; evidence: string }[] = [];
  const gaps: string[] = [];
  for (const c of coverage as Record<string, unknown>[]) {
    const req = String(c.requirement ?? "");
    const ev = String(c.evidence ?? "");
    const ms = typeof c.match_score === "number"
      ? c.match_score
      : typeof c.coverage_score === "number"
        ? c.coverage_score
        : ev.toLowerCase() === "gap" ? 0 : 1;
    if (ms > 0 && ev.toLowerCase() !== "gap") matched.push({ requirement: req, evidence: ev });
    else if (req) gaps.push(req);
  }
  const score = typeof inner.overall_score === "number" ? inner.overall_score : typeof inner.score === "number" ? inner.score : 0;
  return {
    score,
    matched,
    gaps,
    priority: score >= 70 ? "high" : score >= 45 ? "medium" : "low",
    rationale: String(inner.score_justification ?? inner.summary ?? inner.rationale ?? ""),
  };
}

export function profileContext(p: {
  fullName: string | null; headline: string | null; summary: string | null;
  skills: { name: string; category: string | null }[];
  experience: { title: string; company: string; description: string | null; skills: string | null }[];
  education: { school: string; degree: string | null; field: string | null }[];
}): string {
  return JSON.stringify({
    name: p.fullName, headline: p.headline, summary: p.summary,
    skills: p.skills.map((s) => s.name),
    experience: p.experience.map((e) => ({ title: e.title, company: e.company, description: e.description, skills: e.skills })),
    education: p.education.map((e) => ({ school: e.school, degree: e.degree, field: e.field })),
  });
}

const FIT_SYSTEM = `You analyze job fit. Use ONLY the candidate facts provided — never invent employers, skills, dates, or metrics.
For each requirement, cite the candidate evidence verbatim or mark it a gap. Gaps are honest absences, not failures.
Score 0-100 by requirement coverage weighted by importance in the posting. priority: high>=70 matched-weighted, medium>=45, else low.
Return JSON: {score, matched: [{requirement, evidence}], gaps: [string], priority, rationale}.`;

const CV_SYSTEM = `You recommend which CV document to attach for a job. Choose by category/tags fit to the job's requirements.
Return cvId as the exact id string from the list, or null if none fit. rationale: one sentence.`;

export async function analyzeJob(jobId: string): Promise<void> {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (aiLockConflict(jobId, "fit") || ["extracting", "generating"].includes(job.status)) {
    console.warn(`[jobs] analyze ${jobId} skipped: another AI step is running`);
    return;
  }
  try {
    const aiSettings = await loadUserAiSettings(job.userId);
    let resolvedFit: ResolvedAi | null = null;
    await db.job.update({ where: { id: jobId }, data: { status: "analyzing" } });
    setAiProgress(jobId, "fit", 0);

    const [profile, cvs] = await Promise.all([
      db.candidateProfile.findUnique({
        where: { userId: job.userId },
        include: { skills: true, experience: true, education: true },
      }),
      db.cvDocument.findMany({
        where: { userId: job.userId },
        select: { id: true, fileName: true, category: true, tags: true, isDefault: true },
      }),
    ]);
    if (!profile) throw new Error("candidate profile not found");
    const requirements: string[] = (() => { try { return job.requirements ? JSON.parse(job.requirements) : []; } catch { return []; } })();

    setAiProgress(jobId, "fit", 1);
    const fitRaw = await completeJsonForGoal("fit.analyze", {
      system: FIT_SYSTEM,
      user: JSON.stringify({
        job: { company: job.company, title: job.title, location: job.location, requirements, description: job.description },
        candidate: JSON.parse(profileContext(profile)),
      }),
    }, "fit", aiSettings, { items: requirements.length }, (r) => { resolvedFit = r; });

    const fit = FitOut.parse(normalizeFitRaw(fitRaw));

    let recommendedCvId: string | null = null;
    let cvRationale = "no CVs uploaded yet";
    if (cvs.length) {
      setAiProgress(jobId, "fit", 2);
      const recRaw = await completeJsonForGoal("fit.cv-recommend", {
        system: CV_SYSTEM,
        user: JSON.stringify({
          job: { company: job.company, title: job.title, requirements },
          fit: { matched: fit.matched, gaps: fit.gaps },
          cvs,
        }),
      }, "validate", aiSettings, { items: cvs.length });
      const rec = CvRecOut.parse(recRaw);
      if (rec.cvId && cvs.some((c) => c.id === rec.cvId)) {
        recommendedCvId = rec.cvId;
        cvRationale = rec.rationale;
      } else {
        cvRationale = rec.rationale;
      }
    }

    setAiProgress(jobId, "fit", 3);
    const used = resolvedFit as ResolvedAi | null;
    await db.fitAnalysis.upsert({
      where: { jobId },
      update: {
        score: Math.round(fit.score),
        matched: JSON.stringify(fit.matched),
        gaps: JSON.stringify(fit.gaps),
        priority: fit.priority,
        rationale: `${fit.rationale}${cvRationale ? ` | CV: ${cvRationale}` : ""}`,
        provider: used?.providerId ?? null,
        model: used?.model ?? null,
      },
      create: {
        jobId,
        score: Math.round(fit.score),
        matched: JSON.stringify(fit.matched),
        gaps: JSON.stringify(fit.gaps),
        priority: fit.priority,
        rationale: `${fit.rationale}${cvRationale ? ` | CV: ${cvRationale}` : ""}`,
        provider: used?.providerId ?? null,
        model: used?.model ?? null,
      },
    });
    if (recommendedCvId) {
      const latestDraft = await db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" }, select: { id: true } });
      if (latestDraft) {
        await db.applicationDraft.update({ where: { id: latestDraft.id }, data: { recommendedCvId } });
      }
    }
    await db.aiUsageLog.create({
      data: {
        jobId,
        capability: "fit",
        goal: "fit.analyze",
        provider: used?.providerId ?? "unknown",
        model: used?.model ?? "unknown",
        effort: "medium",
      },
    });
    await db.job.update({ where: { id: jobId }, data: { status: "analyzed" } });
  } catch (e) {
    console.error(`[jobs] analyze ${jobId} failed:`, e);
    await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } }).catch(() => {});
  } finally {
    clearAiProgress(jobId);
  }
}
