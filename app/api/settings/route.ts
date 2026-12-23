import { z } from "zod";
import { db, getSingletonUser } from "@/lib/db";
import { listProviders, resolveProvider, type AiSettingsMap } from "@/lib/ai/registry";
import type { AiCapability } from "@/lib/ai/types";

const CAPABILITIES: AiCapability[] = ["extract", "vision", "fit", "generate", "validate"];

const PutBody = z.object({
  aiRouting: z.record(z.string(), z.object({
    provider: z.string().optional(),
    model: z.string().optional(),
  })).optional(),
  monthlyBudgetUsd: z.number().nullable().optional(),
});

export async function GET() {
  const user = await getSingletonUser();
  const row = await db.appSettings.findUnique({ where: { userId: user.id } });
  let aiRouting: AiSettingsMap = {};
  try {
    if (row?.aiRouting) aiRouting = JSON.parse(row.aiRouting) as AiSettingsMap;
  } catch { /* ignore */ }

  const effective = Object.fromEntries(CAPABILITIES.map((cap) => {
    try {
      const r = resolveProvider(cap, aiRouting);
      return [cap, { provider: r.providerId, model: r.model, configured: true }];
    } catch (e) {
      return [cap, { provider: null, model: null, configured: false, error: e instanceof Error ? e.message : "unconfigured" }];
    }
  }));

  return Response.json({
    aiRouting,
    monthlyBudgetUsd: row?.monthlyBudgetUsd ?? null,
    providers: listProviders(),
    effective,
  });
}

export async function PUT(req: Request) {
  const parsed = PutBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const cleaned: AiSettingsMap = {};
  for (const cap of CAPABILITIES) {
    const entry = parsed.data.aiRouting?.[cap];
    if (entry && (entry.provider || entry.model)) {
      cleaned[cap] = {
        ...(entry.provider ? { provider: entry.provider } : {}),
        ...(entry.model ? { model: entry.model } : {}),
      };
    }
  }
  const updated = await db.appSettings.upsert({
    where: { userId: user.id },
    update: {
      aiRouting: JSON.stringify(cleaned),
      ...(parsed.data.monthlyBudgetUsd !== undefined ? { monthlyBudgetUsd: parsed.data.monthlyBudgetUsd } : {}),
    },
    create: {
      userId: user.id,
      aiRouting: JSON.stringify(cleaned),
      monthlyBudgetUsd: parsed.data.monthlyBudgetUsd ?? null,
    },
  });
  return Response.json({ ok: true, aiRouting: cleaned, monthlyBudgetUsd: updated.monthlyBudgetUsd });
}
