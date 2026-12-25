import { db, getSingletonUser } from "@/lib/db";
import { ensureWarmupImported, scoreAttempt } from "@/lib/warmup";
import { z } from "zod";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureWarmupImported();
  const user = await getSingletonUser();
  const { id } = await params;
  const test = await db.warmupTest.findFirst({
    where: { OR: [{ id }, { slug: id }] },
    include: { attempts: { where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 10 } },
  });
  if (!test) return Response.json({ error: "test not found" }, { status: 404 });
  const questions = JSON.parse(test.questions);
  // Strip answers for scoring=correct/keyed during session (review comes from submitted attempt)
  const safe =
    test.scoring === "profile"
      ? questions
      : questions.map(({ answer, explanation, ...rest }: Record<string, unknown>) => rest);
  return Response.json({ ...test, questions: safe });
}

const Body = z.object({ answers: z.record(z.string()), timeUsedSec: z.number().int().min(0).optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSingletonUser();
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const test = await db.warmupTest.findFirst({ where: { OR: [{ id }, { slug: id }] } });
  if (!test) return Response.json({ error: "test not found" }, { status: 404 });
  const result = scoreAttempt(test.scoring, JSON.parse(test.questions), parsed.data.answers);
  const attempt = await db.warmupAttempt.create({
    data: {
      testId: test.id,
      userId: user.id,
      answers: JSON.stringify(parsed.data.answers),
      result: JSON.stringify(result),
      timeUsedSec: parsed.data.timeUsedSec ?? null,
    },
  });
  return Response.json({ attemptId: attempt.id, result });
}
