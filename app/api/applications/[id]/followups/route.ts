import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const Body = z.object({ dueDate: z.string().min(1), note: z.string().optional() });

/** Create a follow-up reminder for an application. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const date = new Date(parsed.data.dueDate);
  if (Number.isNaN(date.getTime())) return Response.json({ error: "invalid dueDate" }, { status: 400 });
  const user = await getSingletonUser();
  const app = await db.application.findFirst({ where: { id, job: { userId: user.id } } });
  if (!app) return Response.json({ error: "not found" }, { status: 404 });
  const fu = await db.followUp.create({ data: { applicationId: id, dueDate: date, note: parsed.data.note ?? null } });
  return Response.json(fu, { status: 201 });
}
