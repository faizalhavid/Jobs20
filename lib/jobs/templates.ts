import { db } from "@/lib/db";

/** Smart deterministic draft templates (ZERO AI cost).
 *  Uses real candidate facts (CV profile, summary/personality, skills, experience, projects)
 *  plus job context (language, instructions, matched fit evidence) to produce concise,
 *  human-sounding, recruiter-ready emails (< 120 words, no generic AI fluff). */

export interface TemplateCandidate {
  fullName: string | null;
  headline: string | null;
  summary?: string | null;
  email?: string | null;
  phone?: string | null;
  links?: string | null;
  skills?: string[];
  experience?: { title: string; company: string; description?: string | null }[];
  projects?: { name: string; tech?: string | null; description?: string | null }[];
}

export interface TemplateContext {
  company: string | null;
  title: string | null;
  location?: string | null;
  language?: string | null;
  applicationInstructions?: string | null;
  requirements: string[];
  matched?: { requirement: string; evidence: string }[];
  candidate: TemplateCandidate;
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

function isIndonesian(ctx: TemplateContext): boolean {
  if (ctx.language?.toLowerCase() === "id") return true;
  if (ctx.language?.toLowerCase() === "en") return false;
  const sample = `${ctx.title ?? ""} ${ctx.requirements.join(" ")} ${ctx.applicationInstructions ?? ""}`.toLowerCase();
  return /\b(lowongan|posisi|pengalaman|kirim|lamaran|kualifikasi|persyaratan|kami)\b/.test(sample);
}

/** Honor explicit subject format inside recruiter/application instructions when present. */
function buildSubject(ctx: TemplateContext, fallbackPrefix?: string): string {
  const title = ctx.title ?? "Open Role";
  const name = ctx.candidate.fullName?.trim();
  const instr = ctx.applicationInstructions ?? "";
  const subjMatch = instr.match(/subject[:\s]+["“']?([^\n"”';]{4,80})["”']?/i);
  if (subjMatch?.[1]) {
    let custom = subjMatch[1].trim();
    if (name) custom = custom.replace(/\[(?:your\s+name|name|nama(?:\s+lengkap)?)\]/gi, name);
    custom = custom.replace(/\[(?:job\s+title|position|role|posisi)\]/gi, title);
    return custom;
  }
  const prefix = fallbackPrefix ?? (isIndonesian(ctx) ? "Lamaran" : "Application");
  return `${prefix}: ${title}${name ? ` — ${name}` : ""}`;
}

function buildSignature(c: TemplateCandidate, idLang: boolean): string {
  const lines = [idLang ? "Salam hangat," : "Best,", c.fullName?.trim() || (idLang ? "Kandidat" : "Candidate")];
  const contact = [c.phone?.trim(), c.email?.trim()].filter(Boolean).join(" · ");
  if (contact) lines.push(contact);
  if (c.links?.trim()) lines.push(c.links.trim());
  return lines.join("\n");
}

function topSkillsLine(ctx: TemplateContext): string | null {
  const skills = ctx.candidate.skills ?? [];
  if (!skills.length) return null;
  const reqText = `${ctx.title ?? ""} ${ctx.requirements.join(" ")}`.toLowerCase();
  const matched = skills.filter((s) => s.length >= 2 && reqText.includes(s.toLowerCase()));
  const chosen = (matched.length ? matched : skills).slice(0, 4);
  return chosen.length ? chosen.join(", ") : null;
}

function proofBullets(ctx: TemplateContext, idLang: boolean): string[] {
  const bullets: string[] = [];
  const latestExp = ctx.candidate.experience?.[0];
  if (latestExp) {
    const desc = latestExp.description?.trim().split(/[.!?\n]/)[0]?.trim();
    bullets.push(
      desc && desc.length >= 12
        ? `${latestExp.title} di ${latestExp.company} — ${desc.slice(0, 120)}`.replace(" di ", idLang ? " di " : " at ")
        : idLang
          ? `Pengalaman sebagai ${latestExp.title} di ${latestExp.company}.`
          : `Recent experience as ${latestExp.title} at ${latestExp.company}.`,
    );
  }
  const skillsLine = topSkillsLine(ctx);
  if (skillsLine) {
    bullets.push(
      idLang
        ? `Fokus teknis yang relevan: ${skillsLine}.`
        : `Relevant hands-on stack: ${skillsLine}.`,
    );
  }
  const project = ctx.candidate.projects?.[0];
  if (project) {
    bullets.push(
      idLang
        ? `Proyek terkait: ${project.name}${project.tech ? ` (${project.tech})` : ""}.`
        : `Notable project: ${project.name}${project.tech ? ` (${project.tech})` : ""}.`,
    );
  }
  if (!bullets.length && ctx.matched?.length) {
    for (const m of ctx.matched.slice(0, 2)) {
      bullets.push(`${m.requirement} (${m.evidence})`);
    }
  }
  return bullets.slice(0, 3);
}

function firstSentence(text: string | null | undefined, maxLen = 140): string | null {
  if (!text?.trim()) return null;
  const s = text.trim().split(/[.!?\n]/)[0]?.trim();
  if (!s || s.length < 10) return null;
  return s.length > maxLen ? s.slice(0, maxLen).trim() + "…" : s;
}

function buildSmartBody(ctx: TemplateContext): string {
  const idLang = isIndonesian(ctx);
  const company = ctx.company ?? (idLang ? "tim Anda" : "your team");
  const title = ctx.title ?? (idLang ? "posisi ini" : "this role");
  const c = ctx.candidate;
  const bullets = proofBullets(ctx, idLang);
  const voice = firstSentence(c.summary, 150);

  const greeting = idLang ? `Halo Tim Rekrutmen ${company},` : `Hi ${company} Hiring Team,`;
  const opener = idLang
    ? `Saya mengirim lamaran untuk posisi ${title} di ${company}.${c.headline ? ` Saat ini saya berfokus sebagai ${c.headline}.` : ""}`
    : `I saw the ${title} opening at ${company} and wanted to share my profile directly.${c.headline ? ` I focus on ${c.headline}.` : ""}`;

  const parts: string[] = [greeting, "", opener];

  if (bullets.length > 0) {
    parts.push("", idLang ? "Ringkasan singkat yang paling relevan:" : "A quick snapshot of what matches:", ...bullets.map((b) => `- ${b}`));
  }

  if (voice && !bullets.some((b) => b.includes(voice))) {
    parts.push("", `${voice}.`);
  }

  parts.push(
    "",
    idLang
      ? "CV saya sudah terlampir. Jika latar belakang saya cocok dengan kebutuhan tim, saya senang meluangkan 10–15 menit untuk diskusi singkat minggu ini."
      : "My CV is attached for context. If this looks aligned with what your team needs, I'd be happy to jump on a quick 10–15 minute chat this week.",
    "",
    buildSignature(c, idLang),
  );

  return parts.join("\n");
}

function buildConciseBody(ctx: TemplateContext): string {
  const idLang = isIndonesian(ctx);
  const company = ctx.company ?? (idLang ? "tim Anda" : "your team");
  const title = ctx.title ?? (idLang ? "posisi ini" : "this role");
  const c = ctx.candidate;
  const skillsLine = topSkillsLine(ctx);
  const latestExp = c.experience?.[0];

  const proof = latestExp
    ? idLang
      ? `Sebelumnya saya bekerja sebagai ${latestExp.title} di ${latestExp.company}${skillsLine ? ` dengan fokus ${skillsLine}` : ""}.`
      : `Most recently I worked as ${latestExp.title} at ${latestExp.company}${skillsLine ? `, focused on ${skillsLine}` : ""}.`
    : skillsLine
      ? idLang
        ? `Fokus utama saya meliputi ${skillsLine}.`
        : `My core hands-on stack includes ${skillsLine}.`
      : c.headline
        ? `${c.headline}.`
        : "";

  return [
    idLang ? `Halo Tim ${company},` : `Hi ${company} Team,`,
    "",
    idLang
      ? `Tertarik dengan posisi ${title} di ${company}. ${proof}`.trim()
      : `Reaching out regarding the ${title} role at ${company}. ${proof}`.trim(),
    "",
    idLang
      ? "CV sudah terlampir — terbuka untuk obrolan singkat 10 menit bila sesuai dengan kebutuhan tim."
      : "CV attached — open to a quick 10-minute intro chat if my background fits.",
    "",
    buildSignature(c, idLang),
  ].join("\n");
}

export const DEFAULT_TEMPLATES: Record<string, DraftTemplate> = {
  smart: {
    id: "smart",
    label: "Smart & Human (Recommended)",
    build: (ctx: TemplateContext) => ({
      subject: buildSubject(ctx),
      body: buildSmartBody(ctx),
      coverLetter: null,
    }),
  },
  standard: {
    id: "standard",
    label: "Standard application email",
    build: (ctx: TemplateContext) => ({
      subject: buildSubject(ctx),
      body: buildSmartBody(ctx),
      coverLetter: null,
    }),
  },
  concise: {
    id: "concise",
    label: "Ultra-short direct outreach",
    build: (ctx: TemplateContext) => ({
      subject: buildSubject(ctx),
      body: buildConciseBody(ctx),
      coverLetter: null,
    }),
  },
  "cover-letter": {
    id: "cover-letter",
    label: "Cover letter",
    build: (ctx: TemplateContext) => {
      const idLang = isIndonesian(ctx);
      const company = ctx.company ?? (idLang ? "Perusahaan" : "your team");
      const title = ctx.title ?? (idLang ? "posisi ini" : "this role");
      const c = ctx.candidate;
      const bullets = proofBullets(ctx, idLang);
      const cover = [
        idLang ? `Kepada Tim Rekrutmen ${company},` : `Dear ${company} Hiring Team,`,
        "",
        idLang
          ? `Saya menulis surat ini untuk melamar posisi ${title} di ${company}.${c.headline ? ` Latar belakang saya adalah ${c.headline}.` : ""}`
          : `I am applying for the ${title} role at ${company}.${c.headline ? ` My background is centered on ${c.headline}.` : ""}`,
        ...(bullets.length ? ["", ...bullets.map((b) => `- ${b}`)] : []),
        ...(c.summary?.trim() ? ["", c.summary.trim()] : []),
        "",
        idLang
          ? "Terima kasih atas waktu Anda. Saya menantikan kesempatan untuk berdiskusi lebih lanjut."
          : "Thank you for your time and consideration. I'd welcome the chance to discuss how I can contribute to the team.",
        "",
        buildSignature(c, idLang),
      ].join("\n");
      return { subject: null, body: null, coverLetter: cover };
    },
  },
};

export function listTemplates(): { id: string; label: string }[] {
  return [
    { id: "smart", label: DEFAULT_TEMPLATES.smart.label },
    { id: "concise", label: DEFAULT_TEMPLATES.concise.label },
    { id: "cover-letter", label: DEFAULT_TEMPLATES["cover-letter"].label },
  ];
}

export function renderTemplate(templateId: string, ctx: TemplateContext): DraftContent | null {
  const t = DEFAULT_TEMPLATES[templateId] ?? DEFAULT_TEMPLATES.smart;
  return t.build(ctx);
}

function parseJsonArray<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Creates a new versioned smart template draft using full candidate profile + job fit data. */
export async function createTemplateDraft(jobId: string, templateId: string = "smart") {
  const job = await db.job.findUnique({ where: { id: jobId }, include: { fit: true } });
  if (!job) throw new Error("job not found");
  if (!job.extractedAt) throw new Error("job not extracted yet");
  const template = DEFAULT_TEMPLATES[templateId] ?? DEFAULT_TEMPLATES.smart;

  const [profile, defaultCv, last] = await Promise.all([
    db.candidateProfile.findUnique({
      where: { userId: job.userId },
      include: { skills: true, experience: true, projects: true },
    }),
    db.cvDocument.findFirst({ where: { userId: job.userId, isDefault: true }, select: { id: true } }),
    db.applicationDraft.findFirst({ where: { jobId }, orderBy: { version: "desc" } }),
  ]);

  const ctx: TemplateContext = {
    company: job.company,
    title: job.title,
    location: job.location,
    language: job.language,
    applicationInstructions: job.applicationInstructions,
    requirements: parseJsonArray<string>(job.requirements),
    matched: parseJsonArray<{ requirement: string; evidence: string }>(job.fit?.matched ?? null),
    candidate: {
      fullName: profile?.fullName ?? null,
      headline: profile?.headline ?? null,
      summary: profile?.summary ?? null,
      email: profile?.email ?? null,
      phone: profile?.phone ?? null,
      links: profile?.links ?? null,
      skills: profile?.skills.map((s) => s.name) ?? [],
      experience: profile?.experience.map((e) => ({ title: e.title, company: e.company, description: e.description })) ?? [],
      projects: profile?.projects.map((p) => ({ name: p.name, tech: p.tech, description: p.description })) ?? [],
    },
  };

  const content = template.build(ctx);
  return db.applicationDraft.create({
    data: {
      jobId,
      version: (last?.version ?? 0) + 1,
      subject: content.subject,
      body: content.body,
      coverLetter: content.coverLetter,
      recipient: job.recruiterEmail,
      language: job.language ?? (isIndonesian(ctx) ? "id" : "en"),
      tone: `template:${template.id}`,
      recommendedCvId: last?.recommendedCvId ?? defaultCv?.id ?? null,
      validation: JSON.stringify({ ok: true, unsupported: [] }),
    },
  });
}
