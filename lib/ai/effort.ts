/** Effort pipelines (D-8): token efficiency by capping reasoning effort.
 *  RULES: efforts are none|minimal|low|medium ONLY. "high" (and anything above medium)
 *  is clamped to medium with a warning — never silently upgraded, never allowed.
 *  Smart mapping: effort is chosen per GOAL (+ input complexity signals), not per model,
 *  then translated to each provider's native knobs (OpenAI reasoning.effort /
 *  Gemini thinkingConfig.thinkingBudget|thinkingLevel). */
export type Effort = "none" | "minimal" | "low" | "medium";
export type RequestedEffort = Effort | "high" | "xhigh" | "max";

const RANK: Record<string, number> = { none: 0, minimal: 1, low: 2, medium: 3, high: 4, xhigh: 5, max: 6, maximum: 6 };
export const MAX_EFFORT: Effort = "medium";

/** Hard cap: anything above medium -> medium. Returns clamped value + whether it was capped. */
export function capEffort(requested: string | undefined, goal?: string): { effort: Effort; capped: boolean } {
  const e = (requested ?? "low").toLowerCase();
  if (!(e in RANK)) return { effort: "low", capped: false };
  if (RANK[e] > RANK[MAX_EFFORT]) {
    console.warn(`[ai] effort "${requested}"${goal ? ` for ${goal}` : ""} exceeds cap -> clamped to "${MAX_EFFORT}" (D-8: high effort not allowed)`);
    return { effort: MAX_EFFORT, capped: true };
  }
  return { effort: e as Effort, capped: false };
}

export interface PipelineStep {
  goal: string;
  /** Base effort for this goal under normal input size. */
  base: Effort;
  /** Deterministic/local steps need no model at all. */
  localOnly?: boolean;
  rationale: string;
}

/** Goal -> effort pipeline. This is the smart-mapping table; tune here, not in callers. */
export const EFFORT_PIPELINES: Record<string, PipelineStep> = {
  "capture.extract-text":   { goal: "capture.extract-text",   base: "low",    rationale: "structured extraction from clean text: formatting task, minimal reasoning" },
  "capture.extract-vision": { goal: "capture.extract-vision", base: "medium", rationale: "screenshot OCR + layout/column disambiguation needs the most extraction reasoning" },
  "capture.extract-pdf":    { goal: "capture.extract-pdf",    base: "low",    rationale: "text-layer PDFs like text; scanned PDFs route to vision step instead" },
  "dedupe.score":           { goal: "dedupe.score",           base: "none",   localOnly: true, rationale: "deterministic token-overlap scoring; LLM only if scores land in ambiguous band (then low)" },
  "fit.analyze":            { goal: "fit.analyze",            base: "medium", rationale: "multi-requirement evidence matching + gap detection is the hardest judgment step" },
  "fit.cv-recommend":       { goal: "fit.cv-recommend",       base: "low",    rationale: "rank few CVs against already-computed fit analysis" },
  "generate.draft":         { goal: "generate.draft",         base: "medium", rationale: "subject+body+instructions compliance while staying truthful: quality-critical, capped at medium" },
  "generate.cover-letter":  { goal: "generate.cover-letter",  base: "medium", rationale: "same constraints as draft; separate step so body-only applications stay cheaper" },
  "validate.claims":        { goal: "validate.claims",        base: "low",    rationale: "checklist verification against profile facts; deterministic pre-pass handles the rest" },
  "quality.check":          { goal: "quality.check",          base: "low",    rationale: "placeholder/missing-instruction checks are mostly rules" },
  "career.next-action":     { goal: "career.next-action",     base: "low",    rationale: "short summarization over pipeline state" },
  "career.reply-classify":  { goal: "career.reply-classify",  base: "minimal", rationale: "single-label classification (future, post-MVP)" },
  "profile.import-cv":      { goal: "profile.import-cv",      base: "low",    rationale: "structured extraction from CV text into profile fields; output is user-reviewed before saving" },
};

export interface ComplexitySignals {
  /** chars of input sent to model */ chars?: number;
  /** number of requirements/items to reason over */ items?: number;
  /** conflicting/ambiguous instructions detected */ conflicts?: number;
}

/** Smart map: base effort for the goal, bumped one level (never above medium) by complexity.
 *  none stays none unless ambiguous-band flag forces a low-effort LLM tiebreak. */
export function mapEffortForGoal(goal: string, signals: ComplexitySignals = {}): Effort {
  const step = EFFORT_PIPELINES[goal];
  if (!step) throw new Error(`Unknown AI goal "${goal}" — add it to EFFORT_PIPELINES (lib/ai/effort.ts)`);
  if (step.localOnly) return "none";
  let { effort } = capEffort(step.base, goal);
  const bump = (e: Effort): Effort => (e === "minimal" ? "low" : e === "low" ? "medium" : e);
  if ((signals.chars ?? 0) > 20000 || (signals.items ?? 0) > 25 || (signals.conflicts ?? 0) > 0) effort = bump(effort);
  return capEffort(effort, goal).effort; // belt-and-braces: output can never exceed medium
}

/** Provider-native translation, capped. OpenAI: reasoning.effort (reasoning models) —
 *  for chat models effort is ignored by the API, so we only send it for gpt-5/o-series ids.
 *  Gemini: thinkingBudget tokens (low≈1024, medium≈4096; none/minimal = 0/thinking off where supported). */
export function providerEffortParams(providerId: string, effort: Effort, model: string): Record<string, unknown> {
  if (effort === "none") return providerId === "gemini" ? { thinkingConfig: { thinkingBudget: 0 } } : {};
  if (providerId === "openai") {
    const isReasoning = /^(gpt-5|o\d)/.test(model);
    return isReasoning ? { reasoning_effort: effort } : {};
  }
  if (providerId === "gemini") {
    const budget = effort === "minimal" ? 256 : effort === "low" ? 1024 : 4096; // medium = max allowed
    return { thinkingConfig: { thinkingBudget: budget } };
  }
  return {};
}
