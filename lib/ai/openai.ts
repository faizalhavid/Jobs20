import type { AiProvider, JobExtraction } from "./types";
import { EXTRACT_SYSTEM_PROMPT, JobExtraction as JobExtractionSchema } from "./types";
import { capEffort, providerEffortParams } from "./effort";

async function makeClient() {
  const { default: OpenAI } = await import("openai");
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    ...(process.env.OPENAI_BASE_URL ? { baseURL: process.env.OPENAI_BASE_URL } : {}),
  });
}
export const openAiProvider: AiProvider = {
  id: "openai",
  get configured() { return Boolean(process.env.OPENAI_API_KEY); },
  async completeJson({ system, user, model, effort, numPredict }) {
    const client = await makeClient();
    const capped = capEffort(effort, "openai.completeJson").effort;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await client.chat.completions.create({
      model, response_format: { type: "json_object" },
      ...providerEffortParams("openai", capped, model),
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      // reasoning_effort is only valid for reasoning models; providerEffortParams gates it.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    return JSON.parse(res.choices[0]?.message?.content ?? "{}");
  },
  async extractJob(text, model, effort) {
    const raw = await this.completeJson({ system: EXTRACT_SYSTEM_PROMPT, user: text.slice(0, 30000), model, effort });
    return JobExtractionSchema.parse(raw);
  },
  async extractJobFromImage(dataUrl, model, effort) {
    const client = await makeClient();
    const capped = capEffort(effort, "capture.extract-vision").effort;
    const res = await client.chat.completions.create({
      model, response_format: { type: "json_object" },
      ...providerEffortParams("openai", capped, model),
      messages: [
        { role: "system", content: EXTRACT_SYSTEM_PROMPT },
        { role: "user", content: [
          { type: "text", text: "Extract the job vacancy shown in this screenshot." },
          { type: "image_url", image_url: { url: dataUrl } },
        ]},
      ],
    });
    return JobExtractionSchema.parse(JSON.parse(res.choices[0]?.message?.content ?? "{}")) satisfies JobExtraction;
  },
};
