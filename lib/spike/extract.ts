/** @deprecated Spike shim. Real code uses lib/ai/registry.ts (dynamic providers + effort pipelines, D-7/D-8).
 *  Kept so spike scripts keep working; effort now smart-mapped per goal, provider resolved dynamically. */
export { JobExtraction, type JobExtraction as JobExtractionT } from "../ai/types";
import { extractJobForGoal, extractJobFromImageForGoal } from "../ai/registry";
export const extractFromText = (text: string) => extractJobForGoal(text);
export const extractFromImage = (dataUrl: string) => extractJobFromImageForGoal(dataUrl);
