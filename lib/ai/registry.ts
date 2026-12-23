import type { AiCapability, AiProvider, JobExtraction } from "./types";
import { mapEffortForGoal, type ComplexitySignals } from "./effort";
import { openAiProvider } from "./openai";
import { geminiProvider } from "./gemini";
import { ollamaProvider } from "./ollama";

/** Dynamic provider registry.
 *  Resolution order per capability:
 *    1. Settings DB row (AppSettings.aiRouting)
 *    2. Env: AI_<CAPABILITY>_PROVIDER / AI_<CAPABILITY>_MODEL
 *    3. Cloud-first EFFICIENCY_ROUTING (fast, Vercel-ready) -> AI_PROVIDER + AI_MODEL
 *    4. Fallback chain AI_FALLBACK_PROVIDERS if primary unconfigured/fails */
export const PROVIDERS: Record<string, AiProvider> = {
  openai: openAiProvider,
  gemini: geminiProvider,
  ollama: ollamaProvider,
};

export const DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-3.8-flash",
  ollama: process.env.OLLAMA_MODEL ?? "job-assistant-e4b:latest",
};

/** Cloud-first routing defaults: fast serverless execution (2-5s) and Vercel compatible.
 *  Override any capability via Settings UI or AI_<CAPABILITY>_PROVIDER env. */
export const EFFICIENCY_ROUTING: Partial<Record<AiCapability, string>> = {
  extract: "gemini",
  validate: "gemini",
  vision: "gemini",
  fit: "gemini",
  generate: "gemini",
};

export type AiSettingsMap = Partial<Record<AiCapability, { provider?: string; model?: string }>>;

export interface ResolvedAi { provider: AiProvider; providerId: string; model: string }

export async function loadUserAiSettings(userId: string): Promise<AiSettingsMap | undefined> {
  try {
    const { db } = await import("@/lib/db");
    const row = await db.appSettings.findUnique({ where: { userId }, select: { aiRouting: true } });
    if (!row?.aiRouting) return undefined;
    const parsed = JSON.parse(row.aiRouting);
    return parsed && typeof parsed === "object" ? (parsed as AiSettingsMap) : undefined;
  } catch {
    return undefined;
  }
}

export function resolveProvider(
  capability: AiCapability,
  settings?: AiSettingsMap,
): ResolvedAi {
  const capEnv = capability.toUpperCase();
  const fromSettings = settings?.[capability];
  const explicitProvider = fromSettings?.provider || process.env[`AI_${capEnv}_PROVIDER`];
  const envDefaultProvider = process.env.AI_PROVIDER;
  const routingProvider = EFFICIENCY_ROUTING[capability];
  const providerId = explicitProvider || envDefaultProvider || routingProvider || "gemini";
  const providerFromAiProviderEnv = !explicitProvider && Boolean(envDefaultProvider);
  const model =
    fromSettings?.model ||
    process.env[`AI_${capEnv}_MODEL`] ||
    (providerFromAiProviderEnv ? process.env.AI_MODEL : undefined) ||
    DEFAULT_MODELS[providerId] ||
    DEFAULT_MODELS.gemini;
  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error(`Unknown AI provider "${providerId}" (known: ${Object.keys(PROVIDERS).join(", ")})`);
  if (!provider.configured) {
    // If default gemini isn't configured, fall back cleanly to any configured cloud provider
    const fallback = ["gemini", "openai"].find((id) => PROVIDERS[id]?.configured);
    if (fallback && !explicitProvider) {
      return { provider: PROVIDERS[fallback], providerId: fallback, model: DEFAULT_MODELS[fallback] };
    }
    throw new Error(`AI provider "${providerId}" selected for ${capability} but not configured (missing API key env)`);
  }
  return { provider, providerId, model };
}

/** Try primary, then AI_FALLBACK_PROVIDERS chain. Excludes local ollama on Vercel unless explicitly requested. */
export async function withFallback<T>(
  capability: AiCapability,
  settings: AiSettingsMap | undefined,
  fn: (r: ResolvedAi) => Promise<T>,
  onResolved?: (r: ResolvedAi) => void,
): Promise<T> {
  const primary = resolveProvider(capability, settings);
  const chain: ResolvedAi[] = [primary];
  const allowLocalFallback = !process.env.VERCEL && Boolean(process.env.OLLAMA_BASE_URL);
  const fallbackIds = [...new Set([
    ...(process.env.AI_FALLBACK_PROVIDERS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    "gemini",
    "openai",
    ...(allowLocalFallback ? ["ollama"] : []),
  ])];
  for (const id of fallbackIds) {
    if (id === primary.providerId) continue;
    if (id === "ollama" && process.env.VERCEL) continue;
    const p = PROVIDERS[id];
    if (p?.configured) chain.push({ provider: p, providerId: id, model: DEFAULT_MODELS[id] });
  }
  let lastErr: unknown;
  for (const r of chain) {
    try {
      const res = await fn(r);
      onResolved?.(r);
      return res;
    } catch (e) {
      lastErr = e;
      console.warn(`[ai] ${capability} via ${r.providerId}/${r.model} failed, trying fallback:`, e);
    }
  }
  throw lastErr;
}

export async function extractJobForGoal(
  text: string,
  settings?: AiSettingsMap,
  signals: ComplexitySignals = {},
  onResolved?: (r: ResolvedAi) => void,
): Promise<JobExtraction> {
  const effort = mapEffortForGoal("capture.extract-text", { chars: text.length, ...signals });
  return withFallback("extract", settings, (r) => r.provider.extractJob(text, r.model, effort), onResolved);
}

export async function extractJobFromImageForGoal(
  dataUrl: string,
  settings?: AiSettingsMap,
  signals: ComplexitySignals = {},
  onResolved?: (r: ResolvedAi) => void,
): Promise<JobExtraction> {
  const effort = mapEffortForGoal("capture.extract-vision", signals);
  return withFallback("vision", settings, (r) => r.provider.extractJobFromImage(dataUrl, r.model, effort), onResolved);
}

export async function completeJsonForGoal(
  goal: string,
  opts: { system: string; user: string; numPredict?: number },
  capability: AiCapability,
  settings?: AiSettingsMap,
  signals: ComplexitySignals = {},
  onResolved?: (r: ResolvedAi) => void,
): Promise<unknown> {
  const effort = mapEffortForGoal(goal, signals);
  return withFallback(capability, settings, (r) =>
    r.provider.completeJson({ ...opts, model: r.model, effort }), onResolved);
}

export function listProviders() {
  return Object.values(PROVIDERS).map((p) => ({ id: p.id, configured: p.configured, defaultModel: DEFAULT_MODELS[p.id] }));
}
