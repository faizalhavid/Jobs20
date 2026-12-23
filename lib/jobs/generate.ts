import { z } from "zod";
import { db } from "@/lib/db";
import { completeJsonForGoal, loadUserAiSettings, type ResolvedAi } from "@/lib/ai/registry";
import { setAiProgress, clearAiProgress, aiLockConflict } from "@/lib/ai/progress";

const DraftOut = z.object({
  subject: z.string().optional().default(""),
  body: z.string().optional().default(""),
  coverLetter: z.string().nullable().optional().default(null),
}).passthrough();
const ValidationOut = z.object({
  ok: z.boolean().optional().default(true),
  unsupported: z.array(z.object({ claim: z.string().default(""), reason: z.string().default("") }).passthrough()).optional().default([]),
}).passthrough();

const GENERATE_SYSTEM = `You write job application emails. ABSOLUTE RULES:
1. Recruiter/application instructions in the job (subject format, attachments, addressee) OUTRANK all defaults. Follow them exactly.
2. NEVER fabricate: no invented employers, dates, skills, metrics, certifications, or projects. Use ONLY candidate facts provided. If a requirement is a gap, do not claim it — either omit or frame honestly without asserting it.
3. Select only candidate experience/projects/skills relevant to THIS job's requirements.
4. Language: follow the job posting language unless overridden. Tone: professional and concise unless overridden.
5. Output JSON: {subject, body, coverLetter}. body = the email body (greeting placeholders like "Dear Hiring Team," are fine; never invent a person's name).
6. coverLetter: ONLY if the job instructions require a cover letter attachment or it is explicitly requested; otherwise null. When present, it is a standalone letter (not a copy of body).
7. Keep subject exactly in any format the instructions dictate (e.g. containing a reference code).`;

const VALIDATE_SYSTEM = `You are a strict claim validator. Given a draft application and candidate facts, list every factual claim in the draft
(employers, titles, dates, skills, metrics, projects, certifications) that is NOT supported by the candidate facts.
Ignore greetings, enthusiasm, intent/willingness statements ("willing to relocate", "eager to learn", "committed to mastering X" as aspiration), and role-title references (e.g. "your Backend Engineer opening" is the job, not a claim). Only flag assertions presented as existing fact/skill/experience.
If a skill/experience is asserted but absent from facts, it is unsupported — even if plausible.
Output JSON: {ok: boolean, unsupported: [{claim, reason}]}. ok=true iff unsupported is empty.`;

export interface GenerateOptions { language?: string; tone?: string; wantCoverLetter?: boolean; sections?: ("subject" | "body" | "coverLetter")[] }

function slimFacts(profile: {
  fullName: string | null; headline: string | null; summary: string | null;
  skills: { name: string }[]; experience: { title: string; company: string; description: string | null; skills: string | null }[];
  education: { school: string; degree: string | null; field: string | null }[];
  projects: { name: string; description: string | null; tech: string | null }[];
  certifications: { name: string; issuer: string | null }[];
}) {
  const trunc = (s: string | null, n: number) => (s && s.length > n ? s.slice(0, n) + "…" : s);
  return {
    name: profile.fullName, headline: profile.headline, summary: trunc(profile.summary, 400),
    skills: profile.skills.map((s) => s.name),
    experience: profile.experience.map((e) => ({ title: e.title, company: e.company, description: trunc(e.description, 300), skills: trunc(e.skills, 200) })),
    education: profile.education.map((e) => ({ school: e.school, degree: e.degree, field: e.field })),
    projects: profile.projects.map((p) => ({ name: p.name, tech: p.tech, description: trunc(p.description, 200) })),
    certifications: profile.certifications.map((c) => ({ name: c.name, issuer: c.issuer })),
  };
}

export async function generateDraft(jobId: string, opts: GenerateOptions = {}): Promise<void> {
  const job = await db.job.findUnique({ where: { id: jobId }, include: { fit: true } });
  if (!job) return;
  if (aiLockConflict(jobId, "generate") || ["extracting", "analyzing"].includes(job.status)) {
    console.warn(`[jobs] generate ${jobId} skipped: another AI step is running`);
    return;
  }
  try {
    const aiSettings = await loadUserAiSettings(job.userId);
    let resolvedGen: ResolvedAi | null = null;
    await db.job.update({ where: { id: jobId }, data: { status: "generating" } });
    setAiProgress(jobId, "generate", 0);

    const [profile, defaultCv, last] = await Promise.all([
      db.candidateProfile.findUnique({
        where: { userId: job.userId },
        include: { skills: true, experience: true, education: true, projects: true, certifications: true },
      }),
      db.cvDocument.findFirst({ where: { userId: job.userId, isDefault: true }, select: { id: true } }),
      db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" } }),
    ]);
    if (!profile) throw new Error("candidate profile not found");
    const requirements: string[] = (() => { try { return job.requirements ? JSON.parse(job.requirements) : []; } catch { return []; } })();
    const matched = (() => { try { return job.fit?.matched ? JSON.parse(job.fit.matched) : []; } catch { return []; } })();
    const gaps = (() => { try { return job.fit?.gaps ? JSON.parse(job.fit.gaps) : []; } catch { return []; } })();
    const instructions = job.applicationInstructions ?? "";
    const wantsCover = opts.wantCoverLetter ?? /cover letter/i.test(instructions);

    const facts = slimFacts(profile);
    const prev = opts.sections?.length ? last : null;
    const only = prev ? new Set(opts.sections) : null;
    setAiProgress(jobId, "generate", 1);
    const raw = await completeJsonForGoal("generate.draft", {
      system: GENERATE_SYSTEM + (only ? `\n8. SECTION REGENERATION: rewrite ONLY these fields: ${[...only].join(", ")}. Return the others exactly as given in "keep" (do not reword them).` : ""),
      numPredict: wantsCover ? 1800 : 1000,
      user: JSON.stringify({
        job: { company: job.company, title: job.title, location: job.location, requirements, description: job.description?.slice(0, 4000), instructions, language: job.language },
        fit: { matched, gaps },
        candidate: facts,
        keep: prev ? { subject: prev.subject, body: prev.body, coverLetter: prev.coverLetter } : undefined,
        overrides: { language: opts.language ?? null, tone: opts.tone ?? null, produceCoverLetter: wantsCover },
      }),
    }, "generate", aiSettings, { items: requirements.length, conflicts: /cover letter/i.test(instructions) ? 1 : 0 }, (r) => { resolvedGen = r; });

    const parsedDraft = DraftOut.parse(raw);
    const draft = prev && only ? {
      subject: only.has("subject") ? parsedDraft.subject : prev.subject ?? parsedDraft.subject,
      body: only.has("body") ? parsedDraft.body : prev.body ?? parsedDraft.body,
      coverLetter: only.has("coverLetter") ? parsedDraft.coverLetter : prev.coverLetter,
    } : parsedDraft;

    let validation = { ok: false, unsupported: [{ claim: "(validation unavailable)", reason: "validator did not run" }] };
    try {
      setAiProgress(jobId, "generate", 2);
      const vRaw = await completeJsonForGoal("validate.claims", {
        system: VALIDATE_SYSTEM,
        numPredict: 600,
        user: JSON.stringify({ draft: { subject: draft.subject, body: draft.body, coverLetter: draft.coverLetter }, candidateFacts: facts }),
      }, "validate", aiSettings, { chars: (draft.body?.length ?? 0) + (draft.coverLetter?.length ?? 0) });
      validation = ValidationOut.parse(vRaw);
    } catch (e) {
      console.warn("[generate] claim validation failed, draft saved unvalidated:", e);
    }

    setAiProgress(jobId, "generate", 3);
    const used = resolvedGen as ResolvedAi | null;
    await db.applicationDraft.create({
      data: {
        jobId,
        version: (last?.version ?? 0) + 1,
        subject: draft.subject,
        body: draft.body,
        coverLetter: draft.coverLetter,
        recipient: job.recruiterEmail,
        language: opts.language ?? job.language,
        tone: opts.tone ?? "professional",
        recommendedCvId: last?.recommendedCvId ?? defaultCv?.id ?? null,
        validation: JSON.stringify(validation),
      },
    });
    await db.aiUsageLog.create({
      data: {
        jobId,
        capability: "generate",
        goal: "generate.draft",
        provider: used?.providerId ?? "unknown",
        model: used?.model ?? "unknown",
        effort: "medium",
      },
    });
    await db.job.update({ where: { id: jobId }, data: { status: "draft_ready" } });
  } catch (e) {
    console.error(`[jobs] generate ${jobId} failed:`, e);
    await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } }).catch(() => {});
  } finally {
    clearAiProgress(jobId);
  }
}
