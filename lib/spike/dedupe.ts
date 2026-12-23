/** Slice 0: duplicate-candidate scoring. Spike = normalized title+company + token overlap.
 *  Threshold is a guess until measured on real captures (PRD OQ-5). Merge always requires user confirm. */
export interface DedupeCandidate { company: string | null; title: string | null; text: string }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const toks = (s: string) => new Set(norm(s).split(" ").filter(Boolean));

const overlap = (x: string, y: string) => {
  const tx = toks(x), ty = toks(y);
  if (!tx.size || !ty.size) return 0;
  return [...tx].filter((t) => ty.has(t)).length / Math.min(tx.size, ty.size);
};
export function similarity(a: DedupeCandidate, b: DedupeCandidate): number {
  let score = 0;
  // Token overlap (not string equality): "Acme" vs "Acme Inc." must still match (S5 finding).
  if (a.company && b.company) score += 0.4 * overlap(a.company, b.company);
  if (a.title && b.title) score += 0.4 * overlap(a.title, b.title);
  const ta = toks(a.text), tb = toks(b.text);
  if (ta.size && tb.size) {
    const inter = [...ta].filter((t) => tb.has(t)).length;
    score += 0.2 * (inter / Math.min(ta.size, tb.size));
  }
  return Math.min(1, score);
}
export const DUPLICATE_THRESHOLD = 0.8; // 🔶 spike guess — calibrate in Slice 0
export const isLikelyDuplicate = (a: DedupeCandidate, b: DedupeCandidate) => similarity(a, b) >= DUPLICATE_THRESHOLD;
