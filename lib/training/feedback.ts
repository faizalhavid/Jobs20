import { db } from "@/lib/db";

const TRACKED_EXTRACTION_FIELDS = [
  "company",
  "title",
  "location",
  "employmentType",
  "language",
  "deadline",
  "recruiterEmail",
  "applicationInstructions",
] as const;

type ExtractionSnapshot = Partial<Record<(typeof TRACKED_EXTRACTION_FIELDS)[number], string | null | undefined>>;

function tokenizeWords(s: string): string[] {
  return s.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

/** Fast O(n) word-level edit ratio (0 = identical, 1 = completely different). */
export function computeWordEditRatio(before: string, after: string): number {
  const a = tokenizeWords(before);
  const b = tokenizeWords(after);
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0 || b.length === 0) return 1;

  const counts = new Map<string, number>();
  for (const w of a) counts.set(w, (counts.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of b) {
    const c = counts.get(w) ?? 0;
    if (c > 0) {
      common++;
      counts.set(w, c - 1);
    }
  }
  const sim = (2 * common) / (a.length + b.length);
  return Math.round((1 - sim) * 1000) / 1000;
}

/** Returns only changed fields between auto-extracted snapshot and user-corrected snapshot. */
export function diffExtractionFields(before: ExtractionSnapshot, after: ExtractionSnapshot) {
  const fields: Record<string, { before: string | null; after: string | null }> = {};
  const changed: string[] = [];
  let totalChecked = 0;

  for (const key of TRACKED_EXTRACTION_FIELDS) {
    const bVal = (before[key] ?? "").trim() || null;
    const aVal = (after[key] ?? "").trim() || null;
    if (bVal === null && aVal === null) continue;
    totalChecked++;
    if (bVal !== aVal) {
      changed.push(key);
      fields[key] = { before: bVal ? bVal.slice(0, 240) : null, after: aVal ? aVal.slice(0, 240) : null };
    }
  }

  const parserHitRate = totalChecked > 0 ? Math.round(((totalChecked - changed.length) / totalChecked) * 1000) / 1000 : 1;
  return { changed, parserHitRate, fields };
}

/** Keeps raw diffJson bounded per user (latest 500 events keep diffJson; older ones drop diffJson to save storage). */
async function pruneOldDiffs(userId: string) {
  const keep = await db.feedbackEvent.findMany({
    where: { userId, diffJson: { not: null } },
    orderBy: { createdAt: "desc" },
    skip: 500,
    take: 50,
    select: { id: true },
  });
  if (keep.length > 0) {
    await db.feedbackEvent.updateMany({
      where: { id: { in: keep.map((k) => k.id) } },
      data: { diffJson: null },
    });
  }
}

export async function recordExtractionFeedback(params: {
  userId: string;
  jobId: string;
  sourceType: string;
  ocrChars: number;
  before: ExtractionSnapshot;
  after: ExtractionSnapshot;
}) {
  const diff = diffExtractionFields(params.before, params.after);
  if (diff.changed.length === 0) return;

  await db.feedbackEvent.create({
    data: {
      userId: params.userId,
      jobId: params.jobId,
      kind: "extraction_edit",
      metricsJson: JSON.stringify({
        sourceType: params.sourceType,
        ocrChars: params.ocrChars,
        changedCount: diff.changed.length,
        changedFields: diff.changed,
        parserHitRate: diff.parserHitRate,
      }),
      diffJson: JSON.stringify(diff.fields),
    },
  });
  await pruneOldDiffs(params.userId).catch(() => {});
}

export async function recordDraftFeedback(params: {
  userId: string;
  jobId: string;
  channel: string;
  tone: string | null;
  language: string | null;
  draftVersion: number;
  initialSubject: string;
  initialBody: string;
  finalSubject: string;
  finalBody: string;
}) {
  // Privacy gate: only log draft-email training data when the user explicitly opted into "full"
  const settings = await db.appSettings.findUnique({
    where: { userId: params.userId },
    select: { trainConsent: true },
  });
  if (settings?.trainConsent !== "full") return;

  const subjectChanged = params.initialSubject.trim() !== params.finalSubject.trim();
  const bodyEditRatio = computeWordEditRatio(params.initialBody, params.finalBody);
  const acceptedAsIs = !subjectChanged && bodyEditRatio === 0;

  await db.feedbackEvent.create({
    data: {
      userId: params.userId,
      jobId: params.jobId,
      kind: acceptedAsIs ? "draft_accepted" : "draft_sent",
      metricsJson: JSON.stringify({
        channel: params.channel,
        tone: params.tone,
        language: params.language,
        draftVersion: params.draftVersion,
        subjectChanged,
        bodyEditRatio,
        lengthDelta: params.finalBody.length - params.initialBody.length,
      }),
      diffJson: acceptedAsIs
        ? null
        : JSON.stringify({
            ...(subjectChanged ? { subjectBefore: params.initialSubject.slice(0, 180), subjectAfter: params.finalSubject.slice(0, 180) } : {}),
            bodyBefore: params.initialBody.slice(0, 1500),
            bodyAfter: params.finalBody.slice(0, 1500),
          }),
    },
  });
  await pruneOldDiffs(params.userId).catch(() => {});
}
