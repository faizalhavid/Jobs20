import { db, getSingletonUser } from "@/lib/db";

/** All applications (sent mail management): newest first, with job + draft refs. */
export async function GET() {
  const user = await getSingletonUser();
  const apps = await db.application.findMany({
    where: { job: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    include: {
      job: { select: { id: true, company: true, title: true } },
      draft: { select: { id: true, version: true, subject: true, recipient: true } },
      messages: true,
      followUps: true,
      notes: { orderBy: { createdAt: "desc" } },
    },
  });
  return Response.json(apps);
}
