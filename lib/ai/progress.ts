/** In-memory AI pipeline progress (local single-process app): stages reported by
 *  extract/fit/generate flows, polled by the UI via the jobs APIs. No DB write per stage. */
export type AiFlow = "extract" | "fit" | "generate";
export interface AiProgress { flow: AiFlow; stageIndex: number; stages: string[]; label: string; startedAt: number; updatedAt: number }

export const AI_FLOW_STAGES: Record<AiFlow, string[]> = {
  extract: ["Preparing posting", "AI extraction", "Saving details", "Duplicate check"],
  fit: ["Loading your profile", "Analyzing fit", "Recommending CV", "Saving result"],
  generate: ["Preparing candidate facts", "Writing draft", "Claim validation", "Saving draft"],
};
export const AI_FLOW_LABELS: Record<AiFlow, string> = {
  extract: "Extracting job details",
  fit: "Analyzing fit",
  generate: "Generating application draft",
};

const g = globalThis as unknown as { aiProgress?: Map<string, AiProgress> };
const map = g.aiProgress ?? new Map<string, AiProgress>();
g.aiProgress = map;

export function setAiProgress(jobId: string, flow: AiFlow, stageIndex: number): void {
  const stages = AI_FLOW_STAGES[flow];
  const existing = map.get(jobId);
  map.set(jobId, {
    flow, stages, label: AI_FLOW_LABELS[flow],
    stageIndex: Math.max(0, Math.min(stageIndex, stages.length - 1)),
    startedAt: existing && existing.flow === flow ? existing.startedAt : Date.now(),
    updatedAt: Date.now(),
  });
}
export function clearAiProgress(jobId: string): void { map.delete(jobId); }
export function getAiProgress(jobId: string): AiProgress | null {
  const p = map.get(jobId);
  if (!p) return null;
  if (Date.now() - p.startedAt > 15 * 60_000) { map.delete(jobId); return null; } // stale guard
  return p;
}
export function getAllAiProgress(): Map<string, AiProgress> { return map; }

/** Race guard: statuses that mean an AI pipeline step owns this job right now. */
export const ACTIVE_AI_STATUSES = ["extracting", "analyzing", "generating"] as const;
export function isAiBusyStatus(status: string): boolean { return (ACTIVE_AI_STATUSES as readonly string[]).includes(status); }

/** Returns the conflicting running progress, or null if this job is free to start `flow`.
 *  A flow may re-enter itself (idempotent retry); a different flow must wait. */
export function aiLockConflict(jobId: string, flow?: AiFlow): AiProgress | null {
  const p = getAiProgress(jobId);
  if (!p) return null;
  if (flow && p.flow === flow) return null;
  return p;
}
