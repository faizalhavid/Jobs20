import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const Body = z.object({ body: z.string().min(1) });

/** Add a note to an application. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const user = await getSingletonUser();
  const app = await db.application.findFirst({ where: { id, job: { userId: user.id } } });
  if (!app) return Response.json({ error: "not found" }, { status: 404 });
  const note = await db.note.create({ data: { applicationId: id, body: parsed.data.body } });
  return Response.json(note, { status: 201 });
}
