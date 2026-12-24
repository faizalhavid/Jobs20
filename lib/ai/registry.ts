import type { AiCapability, AiCredentials, AiProvider, JobExtraction } from "./types";
import { mapEffortForGoal, type ComplexitySignals } from "./effort";
import { openAiProvider } from "./openai";
import { geminiProvider } from "./gemini";
import { ollamaProvider } from "./ollama";
import { decryptUserAiKeys, type UserAiKeys } from "./user-keys";

export const PROVIDERS: Record<string, AiProvider> = {
  openai: openAiProvider,
  gemini: geminiProvider,
  ollama: ollamaProvider,
};

export const DEFAULT_MODELS: Record<string, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-3.5-flash-lite",
  ollama: process.env.OLLAMA_MODEL ?? "job-assistant-e4b:latest",
};

export const MODEL_SUGGESTIONS: Record<string, string[]> = {
  gemini: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-2.5-pro"],
  openai: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
  ollama: [process.env.OLLAMA_MODEL ?? "job-assistant-e4b:latest", "llama3.2:latest"],
};

export const EFFICIENCY_ROUTING: Partial<Record<AiCapability, string>> = {
  extract: "gemini",
  validate: "gemini",
  vision: "gemini",
  fit: "gemini",
  generate: "gemini",
};

const USER_KEYS_MAP = new WeakMap<object, UserAiKeys>();

export type AiSettingsMap = Partial<Record<AiCapability | "default", { provider?: string; model?: string }>>;

export interface ResolvedAi {
  provider: AiProvider;
  providerId: string;
  model: string;
  credentials?: AiCredentials;
}

export function attachUserKeys(settings: AiSettingsMap, keys: UserAiKeys): AiSettingsMap {
  USER_KEYS_MAP.set(settings, keys);
  return settings;
}

export function getCredentialsFor(providerId: string, keys?: UserAiKeys): AiCredentials | undefined {
  if (!keys) return undefined;
  if (providerId === "gemini" && keys.geminiApiKey) return { apiKey: keys.geminiApiKey };
  if (providerId === "openai" && (keys.openaiApiKey || keys.openaiBaseUrl)) {
    return {
      ...(keys.openaiApiKey ? { apiKey: keys.openaiApiKey } : {}),
      ...(keys.openaiBaseUrl ? { baseUrl: keys.openaiBaseUrl } : {}),
    };
  }
  return undefined;
}

function isProviderConfigured(providerId: string, keys?: UserAiKeys): boolean {
  if (providerId === "gemini" && keys?.geminiApiKey) return true;
  if (providerId === "openai" && keys?.openaiApiKey) return true;
  return Boolean(PROVIDERS[providerId]?.configured);
}

export async function loadUserAiSettings(userId: string): Promise<AiSettingsMap | undefined> {
  try {
    const { db } = await import("@/lib/db");
    const row = await db.appSettings.findUnique({
      where: { userId },
      select: { aiRouting: true, aiKeysEnc: true },
    });
    const routing: AiSettingsMap = row?.aiRouting ? (JSON.parse(row.aiRouting) as AiSettingsMap) : {};
    const keys = decryptUserAiKeys(row?.aiKeysEnc);
    return attachUserKeys(routing, keys);
  } catch {
    return undefined;
  }
}

export function resolveProvider(
  capability: AiCapability,
  settings?: AiSettingsMap,
  explicitKeys?: UserAiKeys,
): ResolvedAi {
  const keys = explicitKeys ?? (settings ? USER_KEYS_MAP.get(settings) : undefined);
  const capEnv = capability.toUpperCase();
  const fromCapSettings = settings?.[capability];
  const fromDefaultSettings = settings?.default;
  const explicitProvider =
    fromCapSettings?.provider ||
    fromDefaultSettings?.provider ||
    process.env[`AI_${capEnv}_PROVIDER`];
  const envDefaultProvider = process.env.AI_PROVIDER;
  const routingProvider = EFFICIENCY_ROUTING[capability];
  const providerId = explicitProvider || envDefaultProvider || routingProvider || "gemini";
  const providerFromAiProviderEnv = !explicitProvider && Boolean(envDefaultProvider);
  const model =
    fromCapSettings?.model ||
    (!fromCapSettings?.provider || fromCapSettings.provider === fromDefaultSettings?.provider
      ? fromDefaultSettings?.model
      : undefined) ||
    process.env[`AI_${capEnv}_MODEL`] ||
    (providerFromAiProviderEnv ? process.env.AI_MODEL : undefined) ||
    DEFAULT_MODELS[providerId] ||
    DEFAULT_MODELS.gemini;
  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error(`Unknown AI provider "${providerId}" (known: ${Object.keys(PROVIDERS).join(", ")})`);
  if (!isProviderConfigured(providerId, keys)) {
    const fallback = ["gemini", "openai"].find((id) => isProviderConfigured(id, keys));
    if (fallback && !explicitProvider) {
      return {
        provider: PROVIDERS[fallback],
        providerId: fallback,
        model: DEFAULT_MODELS[fallback],
        credentials: getCredentialsFor(fallback, keys),
      };
    }
    throw new Error(`AI provider "${providerId}" selected for ${capability} but not configured (add your API key in Settings)`);
  }
  return { provider, providerId, model, credentials: getCredentialsFor(providerId, keys) };
}

export async function withFallback<T>(
  capability: AiCapability,
  settings: AiSettingsMap | undefined,
  fn: (r: ResolvedAi) => Promise<T>,
  onResolved?: (r: ResolvedAi) => void,
): Promise<T> {
  const keys = settings ? USER_KEYS_MAP.get(settings) : undefined;
  const primary = resolveProvider(capability, settings, keys);
  const chain: ResolvedAi[] = [primary];
  // If a Gemini model hits 503/429/404, try gemini-3.5-flash-lite before falling back to other providers
  if (primary.providerId === "gemini" && primary.model !== "gemini-3.5-flash-lite") {
    chain.push({ ...primary, model: "gemini-3.5-flash-lite" });
  }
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
    if (isProviderConfigured(id, keys)) {
      chain.push({
        provider: PROVIDERS[id],
        providerId: id,
        model: DEFAULT_MODELS[id],
        credentials: getCredentialsFor(id, keys),
      });
    }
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
  return withFallback("extract", settings, (r) => r.provider.extractJob(text, r.model, effort, r.credentials), onResolved);
}

export async function extractJobFromImageForGoal(
  dataUrl: string,
  settings?: AiSettingsMap,
  signals: ComplexitySignals = {},
  onResolved?: (r: ResolvedAi) => void,
): Promise<JobExtraction> {
  const effort = mapEffortForGoal("capture.extract-vision", signals);
  return withFallback("vision", settings, (r) => r.provider.extractJobFromImage(dataUrl, r.model, effort, r.credentials), onResolved);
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
  return withFallback(
    capability,
    settings,
    (r) => r.provider.completeJson({ ...opts, model: r.model, effort, credentials: r.credentials }),
    onResolved,
  );
}

export function listProviders(userKeys?: UserAiKeys) {
  return Object.values(PROVIDERS).map((p) => ({
    id: p.id,
    configured: isProviderConfigured(p.id, userKeys),
    defaultModel: DEFAULT_MODELS[p.id],
  }));
}
