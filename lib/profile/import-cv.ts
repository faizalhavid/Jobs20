import { z } from "zod";
import { completeJsonForGoal } from "@/lib/ai/registry";
import { extractPdfText } from "@/lib/jobs/capture";

/** CV -> profile prefill (editable before save; nothing persists until user saves the form).
 *  PDF text layer only in this slice; scanned PDFs return a clear error. Docx: text via zip XML strip. */
export const CvProfile = z.object({
  fullName: z.string().nullable().default(null),
  headline: z.string().nullable().default(null),
  email: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  location: z.string().nullable().default(null),
  links: z.string().nullable().default(null),
  summary: z.string().nullable().default(null),
  skills: z.array(z.object({ name: z.string() }).passthrough()).optional().default([]),
  experience: z.array(z.object({
    title: z.string().default(""), company: z.string().default(""),
    startDate: z.string().nullable().optional(), endDate: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    // Local models return skills as array — normalize to comma string (DB storage format).
    skills: z.union([z.string(), z.array(z.string())]).nullable().optional().transform((v) => Array.isArray(v) ? v.join(", ") : v ?? null),
  }).passthrough()).optional().default([]),
}).passthrough();
export type CvProfile = z.infer<typeof CvProfile>;

const SYSTEM = `Extract candidate profile facts from this CV as JSON.
Keys: fullName, headline (title + specialization, one line), email, phone, location,
links (website/LinkedIn/GitHub URLs joined by spaces), summary (2-3 sentences from CV),
skills: [{name}], experience: [{title, company, startDate, endDate, description, skills}].
Verbatim facts only; null/[] instead of guessing. Never invent dates, employers, or metrics.
endDate null means current role. Do not embellish descriptions beyond the CV text.`;

export async function extractProfileFromCvText(text: string): Promise<CvProfile> {
  // Cap input: local CPU prefill is the bottleneck (12K chars ≈ minutes at ~6 tok/s); CV essentials fit in 15K.
  const raw = await completeJsonForGoal("profile.import-cv", {
    system: SYSTEM, user: text.slice(0, 15000),
  }, "extract", undefined, { chars: Math.min(text.length, 15000) });
  return CvProfile.parse(raw);
}

export async function extractProfileFromPdf(bytes: Uint8Array): Promise<CvProfile> {
  const text = await extractPdfText(bytes);
  if (text.length < 200) throw new Error("No readable text layer in this PDF (scanned CV?). Use a text-based PDF, or fill the profile manually.");
  return extractProfileFromCvText(text);
}

export async function extractProfileFromDocx(bytes: Buffer): Promise<CvProfile> {
  // Minimal docx text: unzip word/document.xml and strip tags (no extra deps for spike-grade import).
  const { execFileSync } = await import("node:child_process");
  const { writeFileSync, readFileSync, unlinkSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "cvdocx-"));
  const file = join(dir, "cv.docx");
  try {
    writeFileSync(file, bytes);
    execFileSync("python3", ["-c",
      `import zipfile,sys,re; x=zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf-8','ignore'); x=re.sub(r'<w:p[ >]', '\\n<w:p>', x); sys.stdout.write(re.sub(r'<[^>]+>','',x))`,
      file], { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
    const text = execFileSync("python3", ["-c",
      `import zipfile,sys,re; x=zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf-8','ignore'); x=re.sub(r'</w:p>', '\\n', x); sys.stdout.write(re.sub(r'<[^>]+>',' ',x))`,
      file], { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 });
    if (text.trim().length < 200) throw new Error("No readable text found in this document.");
    return extractProfileFromCvText(text);
  } finally {
    unlinkSync(file); await import("node:fs/promises").then((fs) => fs.rm(dir, { recursive: true, force: true })).catch(() => {});
  }
}
