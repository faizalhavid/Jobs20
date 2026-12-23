import { db } from "@/lib/db";

/** Deterministic draft templates (no AI). Each template maps a job + candidate
 * facts to a subject/body/coverLetter. Use for "New draft from template" and the
 * scripts/make-template-draft.ts CLI. */

export interface TemplateContext {
  company: string | null;
  title: string | null;
  requirements: string[];
  candidate: { fullName: string | null; headline: string | null };
}

export interface DraftContent {
  subject: string | null;
  body: string | null;
  coverLetter: string | null;
}

export interface DraftTemplate {
  id: string;
  label: string;
  build: (ctx: TemplateContext) => DraftContent;
}

function bullets(lines: string[]): string {
  return lines.map((l) => `- ${l}`).join("\n");
}

export const DEFAULT_TEMPLATES: Record<string, DraftTemplate> = {
  standard: {
    id: "standard",
    label: "Standard application email",
    build: (ctx: TemplateContext) => {
      const company = ctx.company ?? "the company";
      const title = ctx.title ?? "the role";
      const name = ctx.candidate.fullName ?? "there";
      const headline = ctx.candidate.headline ?? "";
      const body = [
        "Dear Hiring Team,",
        "",
        `I am writing to apply for the ${title} position at ${company}.`,
        headline ? `With my background: ${headline}.` : "",
        ctx.requirements.length ? `The requirements I can speak to:\n${bullets(ctx.requirements)}` : "",
        "",
        "Best regards,",
        name,
      ].filter((l) => l !== "").join("\n");
      return { subject: `Application: ${title}`, body, coverLetter: null };
    },
  },
  "cover-letter": {
    id: "cover-letter",
    label: "Cover letter",
    build: (ctx: TemplateContext) => {
      const company = ctx.company ?? "the company";
      const title = ctx.title ?? "the role";
      const name = ctx.candidate.fullName ?? "there";
      const headline = ctx.candidate.headline ?? "";
      const body = [
        "Dear Hiring Team,",
        "",
        `I am writing to express my interest in the ${title} position at ${company}.`,
        headline ? `With my background: ${headline}.` : "",
        "",
        "Best regards,",
        name,
      ].filter((l) => l !== "").join("\n");
      return { subject: null, body: null, coverLetter: body };
    },
  },
};

export function listTemplates(): { id: string; label: string }[] {
  return Object.values(DEFAULT_TEMPLATES).map((t) => ({ id: t.id, label: t.label }));
}

export function renderTemplate(templateId: string, ctx: TemplateContext): DraftContent | null {
  const t = DEFAULT_TEMPLATES[templateId];
  if (!t) return null;
  return t.build(ctx);
}

function parseRequirements(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Create (or get latest version logic: always new version) a template-based draft for a job.
 *  Requires the job to have extracted details. Returns the created draft. */
export async function createTemplateDraft(jobId: string, templateId: string = "standard") {
  const job = await db.job.findUnique({ where: { id: jobId } });
  if (!job) throw new Error("job not found");
  if (!job.extractedAt) throw new Error("job not extracted yet");
  const template = DEFAULT_TEMPLATES[templateId];
  if (!template) throw new Error(`unknown template: ${templateId}`);
  const profile = await db.candidateProfile.findUnique({ where: { userId: job.userId } });
  const ctx: TemplateContext = {
    company: job.company,
    title: job.title,
    requirements: parseRequirements(job.requirements),
    candidate: { fullName: profile?.fullName ?? null, headline: profile?.headline ?? null },
  };
  const content = template.build(ctx);
  const last = await db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" } });
  const draft = await db.applicationDraft.create({
    data: {
      jobId,
      version: (last?.version ?? 0) + 1,
      subject: content.subject,
      body: content.body,
      coverLetter: content.coverLetter,
    },
  });
  return draft;
}
