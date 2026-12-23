import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";

type OptObj = { key?: string; text?: string; trait?: string; score?: number };
type Q = { no: number; prompt: string; options: (string | OptObj)[]; answer?: string; explanation?: string; category?: string; difficulty?: string; points?: number };
type Pack = { type: string; title: string; description?: string; instructions?: string; durationMinutes?: number; scoring: string; language?: string; questions: Q[] };

const DIR = path.join(process.cwd(), "warmup");

export async function ensureWarmupImported() {
  let files: string[] = [];
  try {
    files = (await readdir(DIR)).filter((f) => f.endsWith(".json") && f !== "manifest.json");
  } catch {
    return;
  }
  const existing = await db.warmupTest.findMany({ select: { slug: true } });
  const have = new Set(existing.map((e) => e.slug));
  if (files.every((f) => have.has(f.replace(/\.json$/, "")))) return;

  for (const file of files.sort()) {
    const slug = file.replace(/\.json$/, "");
    if (have.has(slug)) continue;
    try {
      const pack = JSON.parse(await readFile(path.join(DIR, file), "utf8")) as Pack;
      if (!pack.questions?.length) continue;
      await db.warmupTest.upsert({
        where: { slug },
        update: {},
        create: {
          slug,
          type: pack.type,
          title: pack.title,
          description: pack.description ?? null,
          instructions: pack.instructions ?? null,
          durationMinutes: pack.durationMinutes ?? null,
          scoring: pack.scoring,
          language: pack.language ?? null,
          questions: JSON.stringify(pack.questions),
          questionCount: pack.questions.length,
        },
      });
    } catch { /* skip bad pack */ }
  }
}

export function optText(o: string | OptObj): string { return typeof o === "string" ? o : (o.text ?? o.key ?? ""); }
export function optKey(o: string | OptObj, i: number): string { return typeof o === "string" ? o : (o.key ?? String.fromCharCode(65 + i)); }

export function scoreAttempt(scoring: string, questions: Q[], answers: Record<string, string>) {
  const review: unknown[] = []; const traits: Record<string, number> = {};
  let correct = 0, totalPoints = 0, earned = 0, answered = 0;
  for (const q of questions) {
    const sel = answers[String(q.no)];
    if (sel !== undefined && sel !== "") answered++;
    if (scoring === "profile") {
      const idx = q.options.findIndex((o, i) => optKey(o, i) === sel || optText(o) === sel);
      const chosen = idx >= 0 ? q.options[idx] : null;
      if (chosen && typeof chosen === "object" && chosen.trait) traits[chosen.trait] = (traits[chosen.trait] ?? 0) + (chosen.score ?? 1);
      review.push({ no: q.no, prompt: q.prompt, category: q.category, selected: sel ?? null, trait: typeof chosen === "object" ? chosen?.trait ?? null : null });
    } else {
      const pts = q.points ?? 1; totalPoints += pts;
      const ok = sel === q.answer; if (ok) { correct++; earned += pts; }
      review.push({ no: q.no, prompt: q.prompt, category: q.category, difficulty: q.difficulty, selected: sel ?? null, correctAnswer: q.answer ?? null, ok, explanation: q.explanation ?? null, options: q.options.map(optText) });
    }
  }
  if (scoring === "profile") {
    const max = Math.max(1, ...Object.values(traits));
    const breakdown = Object.entries(traits).sort((a, b) => b[1] - a[1]).map(([trait, score]) => ({ trait, score, pct: Math.round((score / max) * 100) }));
    return { scoring, answered, total: questions.length, traits, breakdown, review };
  }
  return { scoring, correct, total: questions.length, earned, totalPoints, pct: totalPoints ? Math.round((earned / totalPoints) * 100) : 0, answered, review };
}
