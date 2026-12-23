import { db, getSingletonUser } from "@/lib/db";
import { z } from "zod";

const APPLICATION_STATUSES = ["draft_created", "sent", "replied", "interview", "rejected", "archived"] as const;
const Body = z.object({ status: z.enum(APPLICATION_STATUSES) });

/** Update application status (manual tracking: sent -> replied -> interview ...). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: `status must be one of ${APPLICATION_STATUSES.join(", ")}` }, { status: 400 });
  const user = await getSingletonUser();
  const app = await db.application.findFirst({ where: { id, job: { userId: user.id } } });
  if (!app) return Response.json({ error: "not found" }, { status: 404 });
  const updated = await db.application.update({ where: { id }, data: { status: parsed.data.status } });
  // Mirror onto job only for terminal-ish states users track there.
  if (parsed.data.status === "sent") await db.job.update({ where: { id: app.jobId }, data: { status: "sent" } }).catch(() => {});
  return Response.json(updated);
}
