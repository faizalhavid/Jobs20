import { db, getSingletonUser } from "@/lib/db";
import { ensureWarmupImported } from "@/lib/warmup";

export async function GET() {
  await ensureWarmupImported();
  const user = await getSingletonUser();
  const tests = await db.warmupTest.findMany({
    orderBy: [{ type: "asc" }, { title: "asc" }],
    select: {
      id: true,
      slug: true,
      type: true,
      title: true,
      description: true,
      durationMinutes: true,
      scoring: true,
      language: true,
      questionCount: true,
      attempts: {
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, createdAt: true, timeUsedSec: true, result: true },
      },
      _count: { select: { attempts: { where: { userId: user.id } } } },
    },
  });
  return Response.json(tests.map((t) => ({ ...t, lastAttempt: t.attempts[0] ?? null, attempts: undefined })));
}
