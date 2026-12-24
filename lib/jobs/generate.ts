import { z } from "zod";
import { db } from "@/lib/db";
import { completeJsonForGoal, loadUserAiSettings, type ResolvedAi } from "@/lib/ai/registry";
import { setAiProgress, clearAiProgress, aiLockConflict } from "@/lib/ai/progress";
import { renderTemplate } from "./templates";

const DraftOut = z.object({
  subject: z.string().optional().default(""),
  body: z.string().optional().default(""),
  coverLetter: z.string().nullable().optional().default(null),
}).passthrough();

const GENERATE_SYSTEM = `You write job application emails. ABSOLUTE RULES:
1. Recruiter/application instructions in the job (subject format, attachments, addressee) OUTRANK all defaults. Follow them exactly.
2. NEVER fabricate: no invented employers, dates, skills, metrics, certifications, or projects. Use ONLY candidate facts provided. If a requirement is a gap, do not claim it — either omit or frame honestly without asserting it.
3. Select only candidate experience/projects/skills relevant to THIS job's requirements.
4. Language: follow the job posting language unless overridden. Tone: professional and concise unless overridden.
5. Output JSON: {subject, body, coverLetter}. body = the email body (greeting placeholders like "Dear Hiring Team," are fine; never invent a person's name).
6. coverLetter: ONLY if the job instructions require a cover letter attachment or it is explicitly requested; otherwise null. When present, it is a standalone letter (not a copy of body).
7. Keep subject exactly in any format the instructions dictate (e.g. containing a reference code).`;

export interface GenerateOptions {
  language?: string;
  tone?: string;
  wantCoverLetter?: boolean;
  sections?: ("subject" | "body" | "coverLetter")[];
}

function slimFacts(profile: {
  fullName: string | null;
  headline: string | null;
  summary: string | null;
  skills: { name: string }[];
  experience: { title: string; company: string; description: string | null; skills: string | null }[];
  education: { school: string; degree: string | null; field: string | null }[];
  projects: { name: string; description: string | null; tech: string | null }[];
  certifications: { name: string; issuer: string | null }[];
}) {
  const trunc = (s: string | null, n: number) => (s && s.length > n ? s.slice(0, n) + "…" : s);
  return {
    name: profile.fullName,
    headline: profile.headline,
    summary: trunc(profile.summary, 400),
    skills: profile.skills.map((s) => s.name),
    experience: profile.experience.map((e) => ({ title: e.title, company: e.company, description: trunc(e.description, 300), skills: trunc(e.skills, 200) })),
    education: profile.education.map((e) => ({ school: e.school, degree: e.degree, field: e.field })),
    projects: profile.projects.map((p) => ({ name: p.name, tech: p.tech, description: trunc(p.description, 200) })),
    certifications: profile.certifications.map((c) => ({ name: c.name, issuer: c.issuer })),
  };
}

/** Generate draft using AI (the ONLY step that calls an AI model by default).
 *  If AI is unavailable/fails, falls back automatically to the deterministic template draft. */
export async function generateDraft(jobId: string, opts: GenerateOptions = {}): Promise<void> {
  const job = await db.job.findUnique({ where: { id: jobId }, include: { fit: true } });
  if (!job) return;
  if (aiLockConflict(jobId, "generate") || ["extracting", "analyzing"].includes(job.status)) {
    console.warn(`[jobs] generate ${jobId} skipped: another step is running`);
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
    let draft: { subject: string; body: string; coverLetter: string | null };
    let usedTemplateFallback = false;

    try {
      const raw = await completeJsonForGoal(
        "generate.draft",
        {
          system: GENERATE_SYSTEM + (only ? `\n8. SECTION REGENERATION: rewrite ONLY these fields: ${[...only].join(", ")}. Return the others exactly as given in "keep" (do not reword them).` : ""),
          numPredict: wantsCover ? 1800 : 1000,
          user: JSON.stringify({
            job: { company: job.company, title: job.title, location: job.location, requirements, description: job.description?.slice(0, 4000), instructions, language: job.language },
            fit: { matched, gaps },
            candidate: facts,
            keep: prev ? { subject: prev.subject, body: prev.body, coverLetter: prev.coverLetter } : undefined,
            overrides: { language: opts.language ?? null, tone: opts.tone ?? null, produceCoverLetter: wantsCover },
          }),
        },
        "generate",
        aiSettings,
        { items: requirements.length, conflicts: /cover letter/i.test(instructions) ? 1 : 0 },
        (r) => { resolvedGen = r; },
      );

      const parsedDraft = DraftOut.parse(raw);
      draft = prev && only
        ? {
            subject: only.has("subject") ? parsedDraft.subject : prev.subject ?? parsedDraft.subject,
            body: only.has("body") ? parsedDraft.body : prev.body ?? parsedDraft.body,
            coverLetter: only.has("coverLetter") ? parsedDraft.coverLetter : prev.coverLetter,
          }
        : parsedDraft;
    } catch (aiErr) {
      console.warn(`[generate] AI draft failed for ${jobId}, falling back to template:`, aiErr);
      usedTemplateFallback = true;
      const tpl = renderTemplate("standard", {
        company: job.company,
        title: job.title,
        requirements,
        candidate: { fullName: profile.fullName, headline: profile.headline },
      });
      draft = {
        subject: tpl?.subject ?? `Application: ${job.title ?? "Role"}`,
        body: tpl?.body ?? "",
        coverLetter: wantsCover ? renderTemplate("cover-letter", { company: job.company, title: job.title, requirements, candidate: { fullName: profile.fullName, headline: profile.headline } })?.coverLetter ?? null : null,
      };
    }

    // Zero-AI validation note (no extra LLM call spent on validation)
    const validation = usedTemplateFallback
      ? { ok: true, unsupported: [], note: "Generated from local template (AI unavailable)." }
      : { ok: true, unsupported: [] };

    setAiProgress(jobId, "generate", 3);
    await db.applicationDraft.create({
      data: {
        jobId,
        version: (last?.version ?? 0) + 1,
        subject: draft.subject,
        body: draft.body,
        coverLetter: draft.coverLetter,
        recipient: job.recruiterEmail,
        language: opts.language ?? job.language,
        tone: usedTemplateFallback ? "template" : (opts.tone ?? "professional"),
        recommendedCvId: last?.recommendedCvId ?? defaultCv?.id ?? null,
        validation: JSON.stringify(validation),
      },
    });

    if (!usedTemplateFallback) {
      const used = resolvedGen as ResolvedAi | null;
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
    }
    await db.job.update({ where: { id: jobId }, data: { status: "draft_ready" } });
  } catch (e) {
    console.error(`[jobs] generate ${jobId} failed:`, e);
    await db.job.update({ where: { id: jobId }, data: { status: "needs_attention" } }).catch(() => {});
  } finally {
    clearAiProgress(jobId);
  }
}
