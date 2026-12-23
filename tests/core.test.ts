import { describe, expect, test } from "bun:test";
import { normalizeFitRaw } from "../lib/jobs/analyze";
import { buildRawMessage } from "../lib/gmail";
import { capEffort, mapEffortForGoal } from "../lib/ai/effort";
import { similarity, isLikelyDuplicate } from "../lib/spike/dedupe";
import { isExtractionTooLong } from "../lib/jobs/process";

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
});
