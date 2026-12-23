import type { AiProvider, JobExtraction } from "./types";
import { EXTRACT_SYSTEM_PROMPT, JobExtraction as JobExtractionSchema } from "./types";
import { capEffort, type Effort } from "./effort";

/** Local Ollama provider (D-9). Default model: the user's tuned `job-assistant-e4b:latest`
 *  (Gemma 4 E4B base, Q4_K_M, vision+tools+thinking, own sub-agent system prompt).
 *  Efficiency role: LOCAL SUBAGENT for low/minimal-effort structured goals
 *  (extract, validate, quality, cv-recommend) — free, private, offline.
 *  Cloud providers remain main agent for generate/fit/vision-quality goals.
 *  Swap roles any time via AI_<CAPABILITY>_PROVIDER env — no code change. */
export const OLLAMA_BASE_URL = () => process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434";
export const OLLAMA_DEFAULT_MODEL = () => process.env.OLLAMA_MODEL ?? "job-assistant-e4b:latest";

/** JSON schema for JobExtraction — passed as Ollama `format` so the local model
 *  MUST emit every key (free-form "json" mode omitted fields in live S2 test). */
export const JOB_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    company: { type: ["string", "null"] }, title: { type: ["string", "null"] },
    location: { type: ["string", "null"] }, employmentType: { type: ["string", "null"] },
    language: { type: ["string", "null"] }, recruiterEmail: { type: ["string", "null"] },
    applicationInstructions: { type: ["string", "null"] },
    deadline: { type: ["string", "null"] },
    requirements: { type: "array", items: { type: "string" } },
    description: { type: ["string", "null"] },
  },
  required: ["company", "title", "location", "employmentType", "language", "recruiterEmail", "applicationInstructions", "deadline", "requirements", "description"],
} as const;

async function ollamaChat(opts: {
  system: string; user: string; model: string; effort?: Effort;
  images?: string[]; // base64, no data-url prefix
  schema?: unknown; // if set, constrained decoding via Ollama format:<schema>
  numPredict?: number; // generation cap; extraction JSON needs ~350 tokens, 2048 wastes tail time on CPU
}): Promise<unknown> {
  const effort = capEffort(opts.effort, "ollama.chat").effort;
  const res = await fetch(`${OLLAMA_BASE_URL()}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: opts.model, stream: false, format: opts.schema ?? "json",
      keep_alive: process.env.OLLAMA_KEEP_ALIVE ?? "30m", // stay loaded between captures (no 19s cold start)
      options: {
        temperature: 0.25, top_p: 0.85, top_k: 64, // matches tuned model's own params
        num_ctx: Number(process.env.OLLAMA_NUM_CTX ?? 8192), // 8192 default (was 16384): halves KV cache, faster prefill; payloads are 2-4K. Ollama default 4096 silently truncates!
        num_predict: opts.numPredict ?? 2048,
      },
      // Gemma4 thinking: only spend thinking tokens at medium effort (D-8 cap applies locally too)
      think: effort === "medium",
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user, ...(opts.images ? { images: opts.images } : {}) },
      ],
    }),
    // Default 600s: local CPU vision takes ~3min (S3); extraction runs async in background (§3.1), so a long timeout beats false failures. Text calls finish far sooner.
    signal: AbortSignal.timeout(Number(process.env.OLLAMA_TIMEOUT_MS ?? 600000)),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return JSON.parse(data.message?.content ?? "{}");
}

export const ollamaProvider: AiProvider = {
  id: "ollama",
  // Sync check would block; treat as configured and let the call fail fast -> fallback chain handles it.
  get configured() { return !process.env.VERCEL || Boolean(process.env.OLLAMA_BASE_URL); },
  async completeJson({ system, user, model, effort, numPredict }) {
    return ollamaChat({ system, user, model, effort, numPredict });
  },
  async extractJob(text, model, effort) {
    const raw = await ollamaChat({
      system: EXTRACT_SYSTEM_PROMPT, user: text.slice(0, 30000), model, effort, schema: JOB_EXTRACTION_SCHEMA, numPredict: 800,
    });
    return JobExtractionSchema.parse(raw);
  },
  async extractJobFromImage(dataUrl, model, effort) {
    const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
    if (!m) throw new Error("extractJobFromImage: expected base64 data URL");
    const raw = await ollamaChat({
      system: EXTRACT_SYSTEM_PROMPT,
      user: "Extract the job vacancy shown in this screenshot.",
      model, effort, images: [m[2]], schema: JOB_EXTRACTION_SCHEMA, numPredict: 1600, // posters vary: dense ones (12+ bullets) overflow 800 -> truncated JSON
    });
    return JobExtractionSchema.parse(raw) satisfies JobExtraction;
  },
};

/** Preflight: is Ollama up and is the tuned model present? Used by registry fallback + spike checks. */
export async function ollamaHealth(): Promise<{ up: boolean; hasModel: boolean; models: string[] }> {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL()}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { up: false, hasModel: false, models: [] };
    const data = (await res.json()) as { models?: { name: string }[] };
    const models = (data.models ?? []).map((m) => m.name);
    return { up: true, hasModel: models.includes(OLLAMA_DEFAULT_MODEL()), models };
  } catch { return { up: false, hasModel: false, models: [] }; }
}
