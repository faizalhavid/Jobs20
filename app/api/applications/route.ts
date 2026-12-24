import { db, getSingletonUser } from "@/lib/db";

/** All applications: newest first, lightweight projection (excludes full snapshot body). */
export async function GET() {
  const user = await getSingletonUser();
  const apps = await db.application.findMany({
    where: { job: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    take: 150,
    select: {
      id: true,
      channel: true,
      status: true,
      createdAt: true,
      sentAt: true,
      job: { select: { id: true, company: true, title: true } },
      draft: { select: { id: true, version: true, subject: true, recipient: true } },
      messages: { select: { gmailId: true, action: true } },
      followUps: { select: { id: true, dueDate: true, done: true, note: true } },
      notes: { orderBy: { createdAt: "desc" }, select: { id: true, body: true, createdAt: true } },
    },
  });
  return Response.json(apps);
}
