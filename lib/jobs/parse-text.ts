import type { JobExtraction } from "@/lib/ai/types";

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const DEADLINE_RE = /(?:deadline|batas(?:\s+akhir)?|close[sd]?|apply\s+before|paling\s+lambat|due)[:\s-]*([^\n,;]{4,40})/i;
const EMPLOYMENT_RE = /\b(full[\s-]?time|part[\s-]?time|contract|kontrak|freelance|internship|magang)\b/i;
const WORK_MODE_RE = /\b(remote|hybrid|on[\s-]?site)\b/i;
const LOCATION_RE = /(?:location|lokasi|penempatan|based\s+in)[:\s-]*([^\n;|]{2,60})/i;
const COMPANY_RE = /(?:company|perusahaan|at\s+|di\s+)([A-Z][A-Za-z0-9&.,' -]{1,50})/;
const APPLY_SECTION_RE = /(?:how\s+to\s+apply|cara\s+melamar|apply\s+via|send\s+(?:your\s+)?(?:cv|resume|application)|kirim(?:kan)?\s+(?:cv|lamaran|berkas)|subject)[:\s-]*([\s\S]{10,400})/i;
const REQ_HEADING_RE = /(?:requirements?|qualifications?|kualifikasi|persyaratan|what\s+we(?:'re|\s+are)\s+looking\s+for|must\s+have)/i;
const STOP_SECTION_RE = /(?:responsibilities|tanggung\s+jawab|benefits?|benefit|keuntungan|how\s+to\s+apply|cara\s+melamar|about\s+us|tentang\s+kami)/i;

function detectLanguage(text: string): string | null {
  const lower = text.toLowerCase();
  const idHits = (lower.match(/\b(yang|dan|dengan|untuk|kami|posisi|lowongan|kirim|lamaran|pengalaman|kualifikasi|persyaratan)\b/g) ?? []).length;
  const enHits = (lower.match(/\b(the|and|with|for|we|are|position|requirements|experience|apply|team|role|responsibilities)\b/g) ?? []).length;
  if (idHits === 0 && enHits === 0) return null;
  return idHits > enHits ? "id" : "en";
}

function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
}

function extractRequirements(lines: string[]): string[] {
  const startIdx = lines.findIndex((l) => REQ_HEADING_RE.test(l));
  const candidates = startIdx >= 0 ? lines.slice(startIdx + 1) : [];
  const reqs: string[] = [];

  for (const line of candidates) {
    if (reqs.length > 0 && STOP_SECTION_RE.test(line)) break;
    if (EMAIL_RE.test(line)) continue;
    const stripped = line.replace(/^[-*•·▪●◦\d.)\]]+\s*/, "").trim();
    if (stripped.length >= 4 && stripped.length <= 180) {
      const isBullet = /^[-*•·▪●◦\d.)\]]/.test(line);
      if (isBullet || startIdx >= 0) reqs.push(stripped);
    }
    if (reqs.length >= 20) break;
  }

  if (reqs.length > 0) return reqs;

  // Fallback: collect bulleted lines anywhere in the posting
  for (const line of lines) {
    if (!/^[-*•·▪●◦]\s+/.test(line)) continue;
    if (EMAIL_RE.test(line)) continue;
    const stripped = line.replace(/^[-*•·▪●◦]+\s*/, "").trim();
    if (stripped.length >= 6 && stripped.length <= 180) reqs.push(stripped);
    if (reqs.length >= 20) break;
  }
  return reqs;
}

function guessTitle(lines: string[]): string | null {
  const labeled = lines.find((l) => /^(?:position|role|job\s+title|lowongan|posisi|hiring)[:\s-]+(.{3,90})/i.test(l));
  if (labeled) {
    const m = labeled.match(/^(?:position|role|job\s+title|lowongan|posisi|hiring)[:\s-]+(.{3,90})/i);
    if (m?.[1]) return m[1].trim();
  }
  // Otherwise pick the first short non-email, non-URL line
  const first = lines.find((l) => l.length >= 4 && l.length <= 90 && !EMAIL_RE.test(l) && !/^https?:\/\//i.test(l));
  return first ?? null;
}

/** Deterministic, zero-AI job posting parser for OCR, PDF, URL, and pasted text. */
export function parseJobText(rawText: string): JobExtraction {
  const text = rawText.trim();
  const lines = cleanLines(text);

  const emails = text.match(EMAIL_RE) ?? [];
  const recruiterEmail = emails[0] ?? null;

  const deadlineMatch = text.match(DEADLINE_RE);
  const deadline = deadlineMatch?.[1]?.trim() ?? null;

  const empMatch = text.match(EMPLOYMENT_RE) ?? text.match(WORK_MODE_RE);
  const employmentType = empMatch?.[1]?.trim() ?? null;

  const locMatch = text.match(LOCATION_RE);
  const location = locMatch?.[1]?.trim() ?? null;

  const title = guessTitle(lines);
  let company: string | null = null;
  const companyLine = lines.find((l) => /^(?:PT|CV|TBK)\.?\s+[A-Z]/i.test(l));
  if (companyLine) {
    company = companyLine.slice(0, 60).trim();
  } else {
    const cm = text.match(COMPANY_RE);
    if (cm?.[1]) company = cm[1].trim();
  }

  const applyMatch = text.match(APPLY_SECTION_RE);
  const applicationInstructions = applyMatch?.[0]?.replace(/\s+/g, " ").trim().slice(0, 500) ?? (recruiterEmail ? `Send application to ${recruiterEmail}` : null);

  const requirements = extractRequirements(lines);
  const language = detectLanguage(text);
  const description = text.length > 0 ? text.slice(0, 8000) : null;

  return {
    company,
    title,
    location,
    employmentType,
    language,
    recruiterEmail,
    applicationInstructions,
    deadline,
    requirements,
    description,
  };
}
