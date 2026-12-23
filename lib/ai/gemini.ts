import type { AiProvider } from "./types";
import { EXTRACT_SYSTEM_PROMPT, JobExtraction as JobExtractionSchema } from "./types";
import { capEffort, providerEffortParams } from "./effort";

// Gemini via REST (no SDK dep for the spike): generateContent + responseMimeType json.
// Native calls keep the provider behind the same AiProvider interface as OpenAI.
async function geminiGenerate(opts: {
  model: string; system: string;
  parts: unknown[]; // text and/or inlineData parts
  effort?: import("./effort").Effort;
  numPredict?: number; // maxOutputTokens cap (token efficiency; ignored by some models, harmless)
}): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY not set");
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: opts.parts }],
        generationConfig: {
          responseMimeType: "application/json", temperature: 0.2,
          ...(opts.numPredict ? { maxOutputTokens: opts.numPredict } : {}),
          ...providerEffortParams("gemini", capEffort(opts.effort, "gemini.generate").effort, opts.model),
        },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "{}";
  return JSON.parse(text);
}

export const geminiProvider: AiProvider = {
  id: "gemini",
  get configured() { return Boolean(process.env.GEMINI_API_KEY); },
  async completeJson({ system, user, model, effort, numPredict }) {
    return geminiGenerate({ model, system, parts: [{ text: user }], effort, numPredict });
  },
  async extractJob(text, model, effort) {
    const raw = await this.completeJson({ system: EXTRACT_SYSTEM_PROMPT, user: text.slice(0, 30000), model, effort });
    return JobExtractionSchema.parse(raw);
  },
  async extractJobFromImage(dataUrl, model, effort) {
    const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
    if (!m) throw new Error("extractJobFromImage: expected base64 data URL");
    const raw = await geminiGenerate({
      model, system: EXTRACT_SYSTEM_PROMPT, effort,
      parts: [
        { text: "Extract the job vacancy shown in this screenshot." },
        { inlineData: { mimeType: m[1], data: m[2] } },
      ],
    });
    return JobExtractionSchema.parse(raw);
  },
};
