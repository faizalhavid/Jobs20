import type { AiCredentials, AiProvider } from "./types";
import { EXTRACT_SYSTEM_PROMPT, JobExtraction as JobExtractionSchema } from "./types";
import { capEffort, providerEffortParams } from "./effort";

async function geminiGenerate(opts: {
  model: string;
  system: string;
  parts: unknown[];
  effort?: import("./effort").Effort;
  numPredict?: number;
  credentials?: AiCredentials;
}): Promise<unknown> {
  const key = opts.credentials?.apiKey || process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY not set (add your key in Settings)");
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: opts.parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
          ...(opts.numPredict ? { maxOutputTokens: opts.numPredict } : {}),
          ...providerEffortParams("gemini", capEffort(opts.effort, "gemini.generate").effort, opts.model),
        },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const rawText = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned || "{}");
}

export const geminiProvider: AiProvider = {
  id: "gemini",
  get configured() { return Boolean(process.env.GEMINI_API_KEY); },
  async completeJson({ system, user, model, effort, numPredict, credentials }) {
    return geminiGenerate({ model, system, parts: [{ text: user }], effort, numPredict, credentials });
  },
  async extractJob(text, model, effort, credentials) {
    const raw = await this.completeJson({ system: EXTRACT_SYSTEM_PROMPT, user: text.slice(0, 30000), model, effort, credentials });
    return JobExtractionSchema.parse(raw);
  },
  async extractJobFromImage(dataUrl, model, effort, credentials) {
    const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
    if (!m) throw new Error("extractJobFromImage: expected base64 data URL");
    const raw = await geminiGenerate({
      model,
      system: EXTRACT_SYSTEM_PROMPT,
      effort,
      credentials,
      parts: [
        { text: "Extract the job vacancy shown in this screenshot." },
        { inlineData: { mimeType: m[1], data: m[2] } },
      ],
    });
    return JobExtractionSchema.parse(raw);
  },
};
