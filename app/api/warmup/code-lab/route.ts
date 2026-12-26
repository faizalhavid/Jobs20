import { z } from "zod";
import { db, getSingletonUser } from "@/lib/db";
import { CODE_CHALLENGES } from "@/lib/code-lab/challenges";

const CODE_LAB_SLUG = "code-lab-interactive";

async function ensureCodeLabTest() {
  const existing = await db.warmupTest.findUnique({
    where: { slug: CODE_LAB_SLUG },
    select: { id: true, questionCount: true },
  });
  if (existing && existing.questionCount === CODE_CHALLENGES.length) return existing;
  return db.warmupTest.upsert({
    where: { slug: CODE_LAB_SLUG },
    update: { questionCount: CODE_CHALLENGES.length },
    create: {
      slug: CODE_LAB_SLUG,
      type: "technical",
      title: "Interactive Coding Lab",
      description: `HackerRank-style logical coding practice with ${CODE_CHALLENGES.length} challenges in JavaScript and Python (browser-sandboxed).`,
      instructions: "Write functions solving logical & language-fundamental problems and pass both sample and hidden test cases.",
      durationMinutes: null,
      scoring: "correct_answer",
      language: "en",
      questions: "[]",
      questionCount: CODE_CHALLENGES.length,
    },
    select: { id: true, questionCount: true },
  });
}

export async function GET() {
  const user = await getSingletonUser();
  const test = await ensureCodeLabTest();
  const latest = await db.warmupAttempt.findFirst({
    where: { testId: test.id, userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { answers: true, createdAt: true },
  });
  let solvedIds: string[] = [];
  if (latest?.answers) {
    try {
      const parsed = JSON.parse(latest.answers);
      if (Array.isArray(parsed)) solvedIds = parsed.filter((x) => typeof x === "string");
    } catch { /* ignore */ }
  }
  return Response.json({
    solvedIds,
    total: CODE_CHALLENGES.length,
    updatedAt: latest?.createdAt ?? null,
  });
}

const Body = z.object({
  solvedIds: z.array(z.string()).max(100),
});

export async function POST(req: Request) {
  const user = await getSingletonUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });

  const validSet = new Set(CODE_CHALLENGES.map((c) => c.id));
  const uniqueSolved = Array.from(new Set(parsed.data.solvedIds.filter((id) => validSet.has(id))));
  const total = CODE_CHALLENGES.length;
  const pct = total ? Math.round((uniqueSolved.length / total) * 100) : 0;

  const test = await ensureCodeLabTest();
  const existing = await db.warmupAttempt.findFirst({
    where: { testId: test.id, userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  const payload = {
    answers: JSON.stringify(uniqueSolved),
    result: JSON.stringify({
      scoring: "correct_answer",
      correct: uniqueSolved.length,
      total,
      pct,
      answered: uniqueSolved.length,
      review: [],
    }),
  };

  if (existing) {
    await db.warmupAttempt.update({ where: { id: existing.id }, data: payload });
  } else {
    await db.warmupAttempt.create({
      data: { testId: test.id, userId: user.id, ...payload },
    });
  }

  return Response.json({ solvedIds: uniqueSolved, total, pct });
}
