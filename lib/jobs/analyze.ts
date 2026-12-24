import { db } from "@/lib/db";
import { setAiProgress, clearAiProgress, aiLockConflict } from "@/lib/ai/progress";

/** Normalize provider variance (kept exported for tests / compatibility). */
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

const STOP_WORDS = new Set([
  "with", "from", "that", "this", "have", "your", "will", "able", "work", "team",
  "good", "plus", "must", "year", "years", "strong", "skills", "skill", "experience",
  "working", "knowledge", "understanding", "minimum", "using", "preferred", "required",
  "yang", "dengan", "untuk", "dalam", "minimal", "tahun", "pengalaman", "mampu", "baik",
  "menguasai", "memiliki", "diutamakan", "nilai", "lebih", "serta", "atau", "dan",
]);

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9#+./ -]/g, " ")
    .split(/[\s,/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function recommendCvLocal(
  cvs: { id: string; fileName: string; category: string | null; tags: string | null; isDefault: boolean }[],
  jobTokens: Set<string>,
): { cvId: string | null; rationale: string } {
  if (!cvs.length) return { cvId: null, rationale: "no CVs uploaded yet" };
  let best = cvs.find((c) => c.isDefault) ?? cvs[0];
  let bestHits = -1;
  for (const cv of cvs) {
    const cvTokens = tokenize(`${cv.fileName} ${cv.category ?? ""} ${cv.tags ?? ""}`);
    const hits = cvTokens.filter((t) => jobTokens.has(t)).length;
    if (hits > bestHits || (hits === bestHits && cv.isDefault)) {
      bestHits = hits;
      best = cv;
    }
  }
  const rationale = bestHits > 0
    ? `Recommended ${best.fileName} (${bestHits} keyword match${bestHits === 1 ? "" : "es"} with job tags).`
    : `Defaulted to ${best.fileName} (no category/tag keyword overlap).`;
  return { cvId: best.id, rationale };
}

/** Deterministic, zero-AI fit analysis: matches job requirements against candidate profile facts. */
export async function analyzeJob(jobId: string): Promise<void> {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (aiLockConflict(jobId, "fit") || ["extracting", "generating"].includes(job.status)) {
    console.warn(`[jobs] analyze ${jobId} skipped: another step is running`);
    return;
  }
  try {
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

    const requirements: string[] = (() => {
      try {
        const parsed = job.requirements ? JSON.parse(job.requirements) : [];
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
      } catch {
        return [];
      }
    })();

    setAiProgress(jobId, "fit", 1);
    const skillNames = profile.skills.map((s) => s.name);
    const corpusParts = [
      profile.headline ?? "",
      profile.summary ?? "",
      ...skillNames,
      ...profile.experience.map((e) => `${e.title} ${e.company} ${e.description ?? ""} ${e.skills ?? ""}`),
      ...profile.education.map((e) => `${e.school} ${e.degree ?? ""} ${e.field ?? ""}`),
    ];
    const profileTokens = new Set(tokenize(corpusParts.join(" ")));
    const profileLower = corpusParts.join(" \n ").toLowerCase();

    const matched: { requirement: string; evidence: string }[] = [];
    const gaps: string[] = [];

    if (requirements.length > 0) {
      for (const req of requirements) {
        const skillHit = skillNames.find((sk) => sk.length >= 2 && req.toLowerCase().includes(sk.toLowerCase()));
        if (skillHit) {
          matched.push({ requirement: req, evidence: `Matched skill: ${skillHit}` });
          continue;
        }
        const reqTokens = [...new Set(tokenize(req))];
        const hits = reqTokens.filter((t) => profileTokens.has(t) || (t.length >= 4 && profileLower.includes(t)));
        const ratio = reqTokens.length ? hits.length / reqTokens.length : 0;
        if (hits.length >= 2 || ratio >= 0.35) {
          matched.push({ requirement: req, evidence: `Matched keywords: ${hits.slice(0, 5).join(", ")}` });
        } else {
          gaps.push(req);
        }
      }
    } else {
      // No parsed requirements list: compare job title/description against candidate skills
      const jobText = `${job.title ?? ""} ${job.description ?? job.rawSource}`.toLowerCase();
      for (const sk of skillNames) {
        if (sk.length >= 2 && jobText.includes(sk.toLowerCase())) {
          matched.push({ requirement: sk, evidence: "Found in profile skills and job posting" });
        }
      }
    }

    const total = matched.length + gaps.length;
    const score = total > 0 ? Math.round((matched.length / total) * 100) : 0;
    const priority = score >= 70 ? "high" : score >= 45 ? "medium" : "low";

    setAiProgress(jobId, "fit", 2);
    const jobTokens = new Set(tokenize(`${job.title ?? ""} ${requirements.join(" ")} ${job.description ?? ""}`));
    const cvRec = recommendCvLocal(cvs, jobTokens);

    const summary = requirements.length > 0
      ? `Matched ${matched.length} of ${requirements.length} requirement(s) locally against your profile (no AI used).`
      : `Found ${matched.length} matching profile skill(s) in the posting (no requirements list parsed; no AI used).`;

    setAiProgress(jobId, "fit", 3);
    await db.fitAnalysis.upsert({
      where: { jobId },
      update: {
        score,
        matched: JSON.stringify(matched),
        gaps: JSON.stringify(gaps),
        priority,
        rationale: `${summary} | CV: ${cvRec.rationale}`,
        provider: "local",
        model: "keyword-match",
      },
      create: {
        jobId,
        score,
        matched: JSON.stringify(matched),
        gaps: JSON.stringify(gaps),
        priority,
        rationale: `${summary} | CV: ${cvRec.rationale}`,
        provider: "local",
        model: "keyword-match",
      },
    });
    if (cvRec.cvId) {
      const latestDraft = await db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" }, select: { id: true } });
      if (latestDraft) {
        await db.applicationDraft.update({ where: { id: latestDraft.id }, data: { recommendedCvId: cvRec.cvId } });
      }
    }
    await db.job.update({ where: { id: jobId }, data: { status: "analyzed" } });
  } catch (e) {
    console.error(`[jobs] analyze ${jobId} failed:`, e);
    await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } }).catch(() => {});
  } finally {
    clearAiProgress(jobId);
  }
}
