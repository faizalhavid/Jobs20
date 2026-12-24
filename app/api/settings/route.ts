import { z } from "zod";
import { db, getSingletonUser } from "@/lib/db";
import { MODEL_SUGGESTIONS, listProviders, resolveProvider, type AiSettingsMap } from "@/lib/ai/registry";
import { decryptUserAiKeys, encryptUserAiKeys, hasEncryptionKey } from "@/lib/ai/user-keys";
import type { AiCapability } from "@/lib/ai/types";

const CAPABILITIES: AiCapability[] = ["extract", "vision", "fit", "generate", "validate"];
const ALL_KEYS: (AiCapability | "default")[] = ["default", ...CAPABILITIES];

const PutBody = z.object({
  aiRouting: z.record(z.string(), z.object({
    provider: z.string().optional(),
    model: z.string().optional(),
  })).optional(),
  apiKeys: z.object({
    geminiApiKey: z.string().optional(),
    openaiApiKey: z.string().optional(),
    openaiBaseUrl: z.string().optional(),
    clearGeminiKey: z.boolean().optional(),
    clearOpenaiKey: z.boolean().optional(),
    clearOpenaiBaseUrl: z.boolean().optional(),
  }).optional(),
  trainConsent: z.enum(["full", "ocr_only"]).optional(),
  monthlyBudgetUsd: z.number().nullable().optional(),
});

export async function GET() {
  const user = await getSingletonUser();
  const row = await db.appSettings.findUnique({ where: { userId: user.id } });
  let aiRouting: AiSettingsMap = {};
  try {
    if (row?.aiRouting) aiRouting = JSON.parse(row.aiRouting) as AiSettingsMap;
  } catch { /* ignore */ }

  const userKeys = decryptUserAiKeys(row?.aiKeysEnc);

  const effective = Object.fromEntries(CAPABILITIES.map((cap) => {
    try {
      const r = resolveProvider(cap, aiRouting, userKeys);
      return [cap, { provider: r.providerId, model: r.model, configured: true }];
    } catch (e) {
      return [cap, { provider: null, model: null, configured: false, error: e instanceof Error ? e.message : "unconfigured" }];
    }
  }));

  return Response.json({
    aiRouting,
    trainConsent: row?.trainConsent ?? null,
    monthlyBudgetUsd: row?.monthlyBudgetUsd ?? null,
    providers: listProviders(userKeys),
    modelSuggestions: MODEL_SUGGESTIONS,
    userKeys: {
      hasGeminiKey: Boolean(userKeys.geminiApiKey),
      hasOpenaiKey: Boolean(userKeys.openaiApiKey),
      openaiBaseUrl: userKeys.openaiBaseUrl ?? "",
      canEncrypt: hasEncryptionKey(),
    },
    effective,
  });
}

export async function PUT(req: Request) {
  const parsed = PutBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const existingRow = await db.appSettings.findUnique({ where: { userId: user.id } });

  let aiKeysEnc = existingRow?.aiKeysEnc ?? null;
  if (parsed.data.apiKeys) {
    if (!hasEncryptionKey()) {
      return Response.json({ error: "Server is missing TOKEN_ENCRYPTION_KEY — cannot store encrypted API keys." }, { status: 500 });
    }
    const current = decryptUserAiKeys(existingRow?.aiKeysEnc);
    const k = parsed.data.apiKeys;
    const next = { ...current };
    if (k.clearGeminiKey) delete next.geminiApiKey;
    else if (k.geminiApiKey?.trim()) next.geminiApiKey = k.geminiApiKey.trim();
    if (k.clearOpenaiKey) delete next.openaiApiKey;
    else if (k.openaiApiKey?.trim()) next.openaiApiKey = k.openaiApiKey.trim();
    if (k.clearOpenaiBaseUrl) delete next.openaiBaseUrl;
    else if (k.openaiBaseUrl !== undefined) {
      if (k.openaiBaseUrl.trim()) next.openaiBaseUrl = k.openaiBaseUrl.trim();
      else delete next.openaiBaseUrl;
    }
    aiKeysEnc = Object.keys(next).length ? encryptUserAiKeys(next) : null;
  }

  let cleaned: AiSettingsMap | undefined;
  if (parsed.data.aiRouting) {
    cleaned = {};
    for (const key of ALL_KEYS) {
      const entry = parsed.data.aiRouting[key];
      if (entry && (entry.provider || entry.model)) {
        cleaned[key] = {
          ...(entry.provider ? { provider: entry.provider } : {}),
          ...(entry.model ? { model: entry.model } : {}),
        };
      }
    }
  }

  const updated = await db.appSettings.upsert({
    where: { userId: user.id },
    update: {
      ...(cleaned ? { aiRouting: JSON.stringify(cleaned) } : {}),
      ...(parsed.data.apiKeys ? { aiKeysEnc } : {}),
      ...(parsed.data.trainConsent !== undefined ? { trainConsent: parsed.data.trainConsent } : {}),
      ...(parsed.data.monthlyBudgetUsd !== undefined ? { monthlyBudgetUsd: parsed.data.monthlyBudgetUsd } : {}),
    },
    create: {
      userId: user.id,
      aiRouting: JSON.stringify(cleaned ?? {}),
      aiKeysEnc,
      trainConsent: parsed.data.trainConsent ?? null,
      monthlyBudgetUsd: parsed.data.monthlyBudgetUsd ?? null,
    },
  });
  return Response.json({ ok: true, aiRouting: cleaned, trainConsent: updated.trainConsent, monthlyBudgetUsd: updated.monthlyBudgetUsd });
}
