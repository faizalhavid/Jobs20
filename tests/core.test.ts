import { describe, expect, test } from "bun:test";
import { normalizeFitRaw } from "../lib/jobs/analyze";
import { buildRawMessage } from "../lib/gmail";
import { capEffort, mapEffortForGoal } from "../lib/ai/effort";
import { similarity, isLikelyDuplicate } from "../lib/spike/dedupe";
import { isExtractionTooLong } from "../lib/jobs/process";
import { hasValidFileSignature, isSpecialUser } from "../lib/jobs/limits";
import { parseJobText } from "../lib/jobs/parse-text";
import { computeWordEditRatio, diffExtractionFields } from "../lib/training/feedback";
import { renderTemplate } from "../lib/jobs/templates";

describe("normalizeFitRaw", () => {
  test("handles standard shape untouched", () => {
    const input = { score: 82, matched: [{ requirement: "TS", evidence: "4 yrs" }], gaps: [], priority: "high", rationale: "Strong match" };
    expect(normalizeFitRaw(input)).toEqual(input);
  });

  test("normalizes job_fit_analysis with requirements_assessment and summary", () => {
    const raw = {
      job_fit_analysis: {
        overall_score: 65,
        summary: "Good backend match, missing Kubernetes.",
        requirements_assessment: [
          { requirement: "Node.js", coverage_score: 1, evidence: "5 yrs Node.js" },
          { requirement: "Kubernetes", coverage_score: 0, evidence: "Gap" },
        ],
      },
    };
    const out = normalizeFitRaw(raw) as Record<string, unknown>;
    expect(out.score).toBe(65);
    expect(out.priority).toBe("medium");
    expect(out.rationale).toBe("Good backend match, missing Kubernetes.");
    expect(out.matched).toEqual([{ requirement: "Node.js", evidence: "5 yrs Node.js" }]);
    expect(out.gaps).toEqual(["Kubernetes"]);
  });
});

describe("buildRawMessage", () => {
  test("uses standard base64 inside MIME text/plain part and base64url on outer envelope", () => {
    const body = "Hello+World/Test? Special chars: café & résumé";
    const rawEnvelope = buildRawMessage({ to: "hr@example.com", subject: "Application", body });
    // Outer envelope must be base64url (no +, /, =)
    expect(rawEnvelope).not.toMatch(/[+/=]/);
    const decodedMime = Buffer.from(rawEnvelope, "base64url").toString("utf8");
    const parts = decodedMime.split("\r\n\r\n");
    const encodedBody = parts[1].trim();
    expect(encodedBody).toBe(Buffer.from(body, "utf8").toString("base64"));
  });

  test("builds multipart/mixed when attachments are included", () => {
    const rawEnvelope = buildRawMessage({
      to: "hr@example.com",
      subject: "Backend Engineer",
      body: "Attached is my CV.",
      attachments: [{ fileName: "cv.pdf", bytes: Buffer.from("%PDF-1.4"), mimeType: "application/pdf" }],
    });
    const decodedMime = Buffer.from(rawEnvelope, "base64url").toString("utf8");
    expect(decodedMime).toContain("Content-Type: multipart/mixed");
    expect(decodedMime).toContain('filename="cv.pdf"');
  });
});

describe("AI effort cap", () => {
  test("clamps high/xhigh/max to medium", () => {
    expect(capEffort("high")).toEqual({ effort: "medium", capped: true });
    expect(capEffort("xhigh")).toEqual({ effort: "medium", capped: true });
    expect(capEffort("low")).toEqual({ effort: "low", capped: false });
  });

  test("mapEffortForGoal never exceeds medium", () => {
    expect(mapEffortForGoal("fit.analyze", { chars: 50000, items: 50, conflicts: 2 })).toBe("medium");
    expect(mapEffortForGoal("capture.extract-text", { chars: 500 })).toBe("low");
  });
});

describe("dedupe & extraction bounds", () => {
  test("similarity matches similar company and title tokens", () => {
    const a = { company: "Acme Technologies Inc.", title: "Senior Backend Engineer", text: "TypeScript Postgres Node" };
    const b = { company: "Acme Technologies", title: "Backend Engineer", text: "TypeScript Postgres Node" };
    expect(similarity(a, b)).toBeGreaterThanOrEqual(0.8);
    expect(isLikelyDuplicate(a, b)).toBe(true);
  });

  test("isExtractionTooLong flags excessive length or requirements", () => {
    expect(isExtractionTooLong({ description: "x".repeat(8001), requirements: [] })).toBe(true);
    expect(isExtractionTooLong({ description: "ok", requirements: Array(21).fill("req") })).toBe(true);
    expect(isExtractionTooLong({ description: "ok", requirements: ["TS"] })).toBe(false);
  });

  test("hasValidFileSignature validates PDF/JPEG/PNG/WebP magic bytes", () => {
    const pdf = Buffer.from("%PDF-1.4\n0000000");
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const bad = Buffer.from("not a real image file");
    expect(hasValidFileSignature(pdf, "pdf")).toBe(true);
    expect(hasValidFileSignature(jpeg, "image")).toBe(true);
    expect(hasValidFileSignature(png, "image")).toBe(true);
    expect(hasValidFileSignature(bad, "image")).toBe(false);
    expect(hasValidFileSignature(bad, "pdf")).toBe(false);
  });

  test("isSpecialUser checks isUnlimited flag and UNLIMITED_USER_EMAILS", () => {
    expect(isSpecialUser({ email: "a@b.com", isUnlimited: true })).toBe(true);
    const prev = process.env.UNLIMITED_USER_EMAILS;
    process.env.UNLIMITED_USER_EMAILS = "vip@example.com, admin@example.com";
    expect(isSpecialUser({ email: "VIP@example.com", isUnlimited: false })).toBe(true);
    expect(isSpecialUser({ email: "regular@example.com", isUnlimited: false })).toBe(false);
    process.env.UNLIMITED_USER_EMAILS = prev;
  });

  test("parseJobText extracts structured job fields without AI", () => {
    const sample = `
PT Nusantara Digital
Position: Senior Backend Engineer
Location: Jakarta (Hybrid)
Full-time
Deadline: 31 December 2026

Requirements:
- 3+ years experience with TypeScript and Node.js
- Familiar with PostgreSQL and REST APIs

How to apply:
Send your CV to hr@nusantara.example with subject Senior Backend Engineer
    `;
    const out = parseJobText(sample);
    expect(out.company).toBe("PT Nusantara Digital");
    expect(out.title).toBe("Senior Backend Engineer");
    expect(out.location).toBe("Jakarta (Hybrid)");
    expect(out.employmentType?.toLowerCase()).toBe("full-time");
    expect(out.deadline).toBe("31 December 2026");
    expect(out.recruiterEmail).toBe("hr@nusantara.example");
    expect(out.requirements.length).toBe(2);
    expect(out.language).toBe("en");
  });

  test("computeWordEditRatio and diffExtractionFields produce compact training diffs", () => {
    expect(computeWordEditRatio("Hello hiring team", "Hello hiring team")).toBe(0);
    expect(computeWordEditRatio("Hello hiring team", "Hi engineering team")).toBeGreaterThan(0);

    const diff = diffExtractionFields(
      { company: null, title: "Backend Engineer", recruiterEmail: "hr@acme.c0m" },
      { company: "Acme", title: "Backend Engineer", recruiterEmail: "hr@acme.com" },
    );
    expect(diff.changed).toEqual(["company", "recruiterEmail"]);
    expect(diff.fields).toEqual({
      company: { before: null, after: "Acme" },
      recruiterEmail: { before: "hr@acme.c0m", after: "hr@acme.com" },
    });
  });

  test("renderTemplate produces humanized email honoring subject instructions and language", () => {
    const out = renderTemplate("smart", {
      company: "PT Meratus",
      title: "Backend Engineer",
      language: "id",
      applicationInstructions: 'Subject: "LAMARAN - [ROLE] - [NAME]"',
      requirements: ["Node.js", "PostgreSQL"],
      candidate: {
        fullName: "Faizal N",
        headline: "Backend Engineer",
        summary: "Fokus membangun sistem backend yang stabil dan mudah dirawat.",
        skills: ["Node.js", "PostgreSQL", "Docker"],
        experience: [{ title: "Software Engineer", company: "Acme", description: "Membangun API Node.js" }],
      },
    });
    expect(out?.subject).toBe("LAMARAN - Backend Engineer - Faizal N");
    expect(out?.body).toContain("Halo Tim Rekrutmen PT Meratus,");
    expect(out?.body).toContain("Node.js, PostgreSQL");
    expect(out?.body).toContain("10–15 menit");
  });
});

describe("technical warmup & SQL lab", () => {
  test("all 9 technical MCQ packs are valid English packs with 20 questions each", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const { scoreAttempt } = await import("../lib/warmup");
    const dir = path.join(process.cwd(), "warmup");
    const files = readdirSync(dir).filter((f) => f.startsWith("tech-") && f.endsWith(".json")).sort();
    expect(files.length).toBe(9);

    for (const file of files) {
      const pack = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
      expect(pack.type).toBe("technical");
      expect(pack.language).toBe("en");
      expect(pack.questions.length).toBe(20);
      const ansMap: Record<string, string> = {};
      pack.questions.forEach((q: any, i: number) => {
        expect(q.no).toBe(i + 1);
        expect(q.options.includes(q.answer)).toBe(true);
        ansMap[String(q.no)] = q.answer;
      });
      const res: any = scoreAttempt(pack.scoring, pack.questions, ansMap);
      expect(res.pct).toBe(100);
      expect(res.correct).toBe(20);
      expect(Array.isArray(res.categoryBreakdown)).toBe(true);
      const sumTotal = res.categoryBreakdown.reduce((a: number, c: any) => a + c.total, 0);
      expect(sumTotal).toBe(20);
    }
  });

  test("compareResultSets validates ordering, nulls, and cell diffs", async () => {
    const { compareResultSets } = await import("../lib/sql-lab/validator");
    const a = { columns: ["name", "sal"], values: [["B", 20], ["A", 10]] };
    const b = { columns: ["name", "sal"], values: [["A", 10], ["B", 20]] };
    expect(compareResultSets(a, b, { requireOrder: false }).passed).toBe(true);
    expect(compareResultSets(a, b, { requireOrder: true }).passed).toBe(false);
    expect(compareResultSets(a, b, { requireOrder: true }).cellDiffs.length).toBeGreaterThan(0);
  });

  test("all 30 SQL lab challenges execute and verify cleanly in sql.js", async () => {
    const initSqlJs = (await import("sql.js")).default;
    const { SQL_DATASETS } = await import("../lib/sql-lab/datasets");
    const { SQL_CHALLENGES } = await import("../lib/sql-lab/challenges");
    const { compareResultSets } = await import("../lib/sql-lab/validator");
    const SQL = await initSqlJs();

    expect(SQL_CHALLENGES.length).toBe(30);
    for (const c of SQL_CHALLENGES) {
      const db = new SQL.Database();
      try {
        db.run("PRAGMA foreign_keys = ON;");
        db.run(SQL_DATASETS[c.datasetId].initSql);
        let res;
        if (c.mode === "dml" && c.verifySql) {
          db.run(c.solutionSql);
          res = db.exec(c.verifySql);
        } else {
          res = db.exec(c.solutionSql);
        }
        expect(res.length).toBeGreaterThan(0);
        const last = res[res.length - 1];
        expect(last.values.length).toBeGreaterThan(0);
        const cmp = compareResultSets(
          { columns: last.columns, values: last.values as any },
          { columns: last.columns, values: last.values as any },
          { requireOrder: c.requireOrder },
        );
        expect(cmp.passed).toBe(true);
      } finally {
        db.close();
      }
    }
  });

  test("all 18 coding lab JS reference solutions pass every sample & hidden test", async () => {
    const { CODE_CHALLENGES } = await import("../lib/code-lab/challenges");
    const { tokenizeCode } = await import("../lib/code-lab/highlight");
    expect(CODE_CHALLENGES.length).toBe(18);

    for (const c of CODE_CHALLENGES) {
      expect(c.sampleTests.length).toBeGreaterThan(0);
      expect(c.hiddenTests.length).toBeGreaterThan(0);
      expect(tokenizeCode(c.referenceSolution.javascript, "javascript").length).toBeGreaterThan(0);
      expect(tokenizeCode(c.referenceSolution.python, "python").length).toBeGreaterThan(0);

      const factory = new Function(
        `"use strict";\n${c.referenceSolution.javascript}\n;return ${c.functionName};`,
      );
      const fn = factory();
      expect(typeof fn).toBe("function");

      for (const tc of [...c.sampleTests, ...c.hiddenTests]) {
        const clonedArgs = JSON.parse(JSON.stringify(tc.args));
        const actual = fn(...clonedArgs);
        expect(actual).toEqual(tc.expected);
      }
    }
  });

  test("coding lab worker sandboxes harden postMessage, network/worker APIs, and hidden tests", async () => {
    const { JS_WORKER_SRC, PY_WORKER_SRC } = await import("../lib/code-lab/runner");
    for (const src of [JS_WORKER_SRC, PY_WORKER_SRC]) {
      expect(src).toContain("self.postMessage = __blocked");
      expect(src).toContain("self.fetch = __blocked");
      expect(src).toContain("self.Worker = function () { __blocked(); }");
      expect(src).toContain("self.EventSource = function () { __blocked(); }");
      expect(src).toContain("self.BroadcastChannel = function () { __blocked(); }");
      expect(src).toContain("runId");
    }
    expect(JS_WORKER_SRC).toContain("sendBeacon");
    expect(JS_WORKER_SRC).toContain("structuredClone");
    expect(PY_WORKER_SRC).toContain("def __strict_eq(a, b):");
    expect(PY_WORKER_SRC).toContain("isinstance(a, bool) != isinstance(b, bool)");
  });
});
