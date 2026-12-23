import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const Body = z.object({ done: z.boolean().optional(), dueDate: z.string().optional(), note: z.string().nullable().optional() });

/** Update (complete/reschedule) a follow-up reminder. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const fu = await db.followUp.findFirst({ where: { id, application: { job: { userId: user.id } } } });
  if (!fu) return Response.json({ error: "not found" }, { status: 404 });
  const updated = await db.followUp.update({
    where: { id },
    data: {
      done: parsed.data.done,
      note: parsed.data.note,
      dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : undefined,
    },
  });
  return Response.json(updated);
}

/** Delete a follow-up reminder. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSingletonUser();
  const fu = await db.followUp.findFirst({ where: { id, application: { job: { userId: user.id } } } });
  if (!fu) return Response.json({ error: "not found" }, { status: 404 });
  await db.followUp.delete({ where: { id } });
  return Response.json({ ok: true });
}
