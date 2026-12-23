import { db, getSingletonUser } from "@/lib/db";
import { deleteCvFile } from "@/lib/cv-storage";
import { z } from "zod";

const PatchBody = z.object({
  category: z.string().nullable().optional(), tags: z.string().nullable().optional(), isDefault: z.boolean().optional(),
});

/** PATCH category/tags, or set as the (single) default CV. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = PatchBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const cv = await db.cvDocument.findFirst({ where: { id, userId: user.id } });
  if (!cv) return Response.json({ error: "not found" }, { status: 404 });
  const b = parsed.data;
  const updated = await db.$transaction(async (tx) => {
    if (b.isDefault === true) await tx.cvDocument.updateMany({ where: { userId: user.id, isDefault: true }, data: { isDefault: false } });
    return tx.cvDocument.update({ where: { id }, data: { category: b.category, tags: b.tags, isDefault: b.isDefault } });
  });
  return Response.json(updated);
}

/** DELETE record + file (manual deletion, NFR-07). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const cv = await db.cvDocument.findFirst({ where: { id, userId: user.id } });
  if (!cv) return Response.json({ error: "not found" }, { status: 404 });
  await db.cvDocument.delete({ where: { id } });
  await deleteCvFile(cv.filePath);
  return Response.json({ ok: true, deleted: cv.fileName });
}
