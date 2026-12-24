import { db, getSingletonUser } from "@/lib/db";

/** Export compact JSONL training dataset (or ?summary=1 for aggregated metrics only). */
export async function GET(req: Request) {
  const user = await getSingletonUser();
  const summaryOnly = new URL(req.url).searchParams.get("summary") === "1";

  const events = await db.feedbackEvent.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 1000,
    select: {
      id: true,
      jobId: true,
      kind: true,
      metricsJson: true,
      diffJson: true,
      createdAt: true,
    },
  });

  if (summaryOnly) {
    let extractionEdits = 0;
    let draftAccepted = 0;
    let draftEdited = 0;
    let editRatioSum = 0;
    const fieldCounts: Record<string, number> = {};

    for (const ev of events) {
      let m: Record<string, unknown> = {};
      try { m = JSON.parse(ev.metricsJson); } catch { /* ignore */ }
      if (ev.kind === "extraction_edit") {
        extractionEdits++;
        const fields = Array.isArray(m.changedFields) ? m.changedFields : [];
        for (const f of fields) {
          const key = String(f);
          fieldCounts[key] = (fieldCounts[key] ?? 0) + 1;
        }
      } else if (ev.kind === "draft_accepted") {
        draftAccepted++;
      } else if (ev.kind === "draft_sent") {
        draftEdited++;
        if (typeof m.bodyEditRatio === "number") editRatioSum += m.bodyEditRatio;
      }
    }

    const totalDrafts = draftAccepted + draftEdited;
    const mostCorrectedFields = Object.entries(fieldCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([field, count]) => ({ field, count }));

    return Response.json({
      totalEvents: events.length,
      extractionEdits,
      draftAccepted,
      draftEdited,
      acceptAsIsRate: totalDrafts > 0 ? Math.round((draftAccepted / totalDrafts) * 100) : null,
      avgBodyEditRatio: draftEdited > 0 ? Math.round((editRatioSum / draftEdited) * 1000) / 1000 : 0,
      mostCorrectedFields,
    });
  }

  const lines = events.map((ev) => {
    let metrics = {};
    let diff = null;
    try { metrics = JSON.parse(ev.metricsJson); } catch { /* ignore */ }
    try { if (ev.diffJson) diff = JSON.parse(ev.diffJson); } catch { /* ignore */ }
    return JSON.stringify({
      kind: ev.kind,
      jobId: ev.jobId,
      createdAt: ev.createdAt.toISOString(),
      metrics,
      ...(diff ? { diff } : {}),
    });
  });

  return new Response(lines.join("\n") + (lines.length ? "\n" : ""), {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "content-disposition": `attachment; filename="job20-training-${new Date().toISOString().slice(0, 10)}.jsonl"`,
    },
  });
}
