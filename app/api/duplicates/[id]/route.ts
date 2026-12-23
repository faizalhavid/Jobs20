import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const Body = z.object({ resolution: z.enum(["merged", "separate"]) });

/**
 * User-confirmed duplicate resolution (brief: confirm before merging; originals preserved).
 * merged: the OTHER job is archived (its raw source stays in DB, status=archived — nothing overwritten).
 * separate: link marked separate; both jobs keep their status. This job: if it was duplicate_review, restore.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const link = await db.duplicateLink.findUnique({ where: { id }, include: { jobA: true, jobB: true } });
  if (!link || link.jobA.userId !== user.id) return Response.json({ error: "not found" }, { status: 404 });

  await db.duplicateLink.update({ where: { id }, data: { resolution: parsed.data.resolution } });
  // "This" job = the one the user acted from is ambiguous server-side; archive the OLDER duplicate on merge (keep newer capture).
  if (parsed.data.resolution === "merged") {
    const older = link.jobA.createdAt < link.jobB.createdAt ? link.jobA : link.jobB;
    const newer = older === link.jobA ? link.jobB : link.jobA;
    await db.job.update({ where: { id: older.id }, data: { status: "archived" } });
    if (newer.status === "duplicate_review") await db.job.update({ where: { id: newer.id }, data: { status: newer.extractedAt ? "extracted" : "captured" } });
  } else {
    for (const j of [link.jobA, link.jobB])
      if (j.status === "duplicate_review") await db.job.update({ where: { id: j.id }, data: { status: j.extractedAt ? "extracted" : "captured" } });
  }
  return Response.json({ ok: true, resolution: parsed.data.resolution });
}
