import { z } from "zod";
import type { Effort } from "./effort";

/** Provider-agnostic AI contract. Dynamic routing: each capability may resolve
 *  to a different provider+model at runtime via user settings/keys/env. */
export const AiCapability = z.enum(["extract", "vision", "fit", "generate", "validate"]);
export type AiCapability = z.infer<typeof AiCapability>;

export interface AiCredentials {
  apiKey?: string;
  baseUrl?: string;
}

export const JobExtraction = z.object({
  company: z.string().nullable().default(null),
  title: z.string().nullable().default(null),
  location: z.string().nullable().default(null),
  employmentType: z.string().nullable().default(null),
  language: z.string().nullable().default(null),
  recruiterEmail: z.string().nullable().default(null),
  applicationInstructions: z.string().nullable().default(null),
  deadline: z.string().nullable().default(null),
  requirements: z.array(z.string()).default([]),
  description: z.string().nullable().default(null),
});
export type JobExtraction = z.infer<typeof JobExtraction>;

export interface AiProvider {
  readonly id: string;
  readonly configured: boolean;
  extractJob(text: string, model: string, effort?: Effort, credentials?: AiCredentials): Promise<JobExtraction>;
  extractJobFromImage(dataUrl: string, model: string, effort?: Effort, credentials?: AiCredentials): Promise<JobExtraction>;
  completeJson(opts: {
    system: string;
    user: string;
    model: string;
    effort?: Effort;
    numPredict?: number;
    credentials?: AiCredentials;
  }): Promise<unknown>;
}

export const EXTRACT_SYSTEM_PROMPT = `Extract job-vacancy facts as JSON with these exact keys:
{
  "company": string | null,
  "title": string | null,
  "location": string | null,
  "employmentType": string | null,
  "language": string | null,
  "recruiterEmail": string | null,
  "applicationInstructions": string | null,
  "deadline": string | null,
  "requirements": string[],
  "description": string | null
}
Use verbatim facts only; use null (or [] for requirements) instead of guessing.
Separate recruiter/application instructions (how/where to apply, required subject format,
required attachments) from the job description. Never invent an email address.`;
