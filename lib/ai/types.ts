import { z } from "zod";
import type { Effort } from "./effort";
/** Provider-agnostic AI contract. Dynamic routing (D-7): each capability may resolve
 *  to a different provider+model at runtime via settings/env — no code change to switch. */
export const AiCapability = z.enum(["extract", "vision", "fit", "generate", "validate"]);
export type AiCapability = z.infer<typeof AiCapability>;

export const JobExtraction = z.object({
  company: z.string().nullable(), title: z.string().nullable(),
  location: z.string().nullable(), employmentType: z.string().nullable(),
  language: z.string().nullable(), recruiterEmail: z.string().nullable(),
  applicationInstructions: z.string().nullable(),
  deadline: z.string().nullable(), // S3 finding: posters carry application deadlines
  requirements: z.array(z.string()), description: z.string().nullable(),
});
export type JobExtraction = z.infer<typeof JobExtraction>;

export interface AiProvider {
  readonly id: string; // "openai" | "gemini" | future ids
  readonly configured: boolean;
  /** Structured JSON extraction from text. Must return schema-valid JobExtraction or throw. */
  extractJob(text: string, model: string, effort?: Effort): Promise<JobExtraction>;
  /** Vision extraction from a base64 data URL. Throws if provider/model lacks vision. */
  extractJobFromImage(dataUrl: string, model: string, effort?: Effort): Promise<JobExtraction>;
  /** Generic JSON task (fit/generate/validate in MVP slices 4-5 build on this). */
  /** effort MUST come from mapEffortForGoal() (lib/ai/effort.ts) — capped at medium (D-8).
   *  Providers translate it to native knobs; providers that can't honor it ignore it. */
  completeJson(opts: { system: string; user: string; model: string; effort?: Effort; numPredict?: number }): Promise<unknown>;
}

export const EXTRACT_SYSTEM_PROMPT = `Extract job-vacancy facts as JSON. Verbatim facts only; use null instead of guessing.
Separate recruiter/application instructions (how/where to apply, required subject format,
required attachments) from the job description. Never invent an email address.`;
