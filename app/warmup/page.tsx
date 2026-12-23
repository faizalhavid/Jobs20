"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CardsSkeleton, EmptyState, Notice, PageHeaderSkeleton } from "../components/ui";

type Test = {
  id: string;
  slug: string;
  type: string;
  title: string;
  description: string | null;
  durationMinutes: number | null;
  scoring: string;
  language: string | null;
  questionCount: number;
  _count: { attempts: number };
  lastAttempt: { createdAt: string; result: string } | null;
};

const TYPE_LABEL: Record<string, string> = { iq: "IQ", psychological: "Psychological", technical: "Technical" };
const TYPE_HEADING: Record<string, string> = { iq: "IQ / Cognitive", psychological: "Psychological", technical: "Technical" };

export default function WarmupPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/warmup")
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setTests(d) : setError("Failed to load warmup tests.")))
      .catch(() => setError("Failed to load warmup tests."))
      .finally(() => setLoading(false));
  }, []);

  const groups = ["iq", "psychological", "technical"]
    .map((t) => ({ type: t, items: tests.filter((x) => x.type === t && (filter === "all" || filter === t)) }))
    .filter((g) => g.items.length);

  const lastPct = (t: Test) => {
    try {
      const r = JSON.parse(t.lastAttempt?.result ?? "{}");
      return r.pct != null ? `${r.pct}%` : r.breakdown?.[0] ? `${r.breakdown[0].trait}: ${r.breakdown[0].score}` : null;
    } catch {
      return null;
    }
  };

  return (
    <main className="page-enter">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Warmup</h1>
          <p className="page-subtitle">Practice IQ, psychological, and technical HR tests with timed sessions, instant scoring, and explanations.</p>
        </div>
        <div className="filter-row" aria-label="Warmup test filters">
          {([
            ["all", "All"],
            ["iq", "IQ"],
            ["psychological", "Psychological"],
            ["technical", "Technical"],
          ] as const).map(([k, l]) => (
            <button
              key={k}
              type="button"
              className={`filter-chip${filter === k ? " is-active" : ""}`}
              onClick={() => setFilter(k)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="mb-16"><Notice tone="danger">{error}</Notice></div>}
      {loading ? (
        <div style={{ marginBottom: 20 }}>
          <PageHeaderSkeleton />
          <CardsSkeleton count={6} />
        </div>
      ) : groups.length === 0 && !error ? (
        <EmptyState
          title="No warmup tests available"
          text="No matching test packs were found."
          action={filter !== "all" ? <button type="button" className="btn btn-secondary" onClick={() => setFilter("all")}>Show all tests</button> : undefined}
        />
      ) : (
        groups.map((g) => (
          <section key={g.type} style={{ marginBottom: 28 }}>
            <h2 className="section-title" style={{ marginBottom: 12 }}>{TYPE_HEADING[g.type] ?? g.type} ({g.items.length})</h2>
            <div className="warmup-grid">
              {g.items.map((t) => (
                <div key={t.id} className="panel warmup-card">
                  <div className="panel-body" style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                    <div className="warmup-card-top">
                      <span className={`badge ${t.type === "iq" ? "badge-muted" : ""}`}>{TYPE_LABEL[t.type] ?? t.type}</span>
                      <span className="meta">
                        {t.scoring === "profile" ? "Trait profile" : t.scoring === "keyed" ? "Keyed answers" : "Scored"}
                        {t.language ? ` · ${t.language.toUpperCase()}` : ""}
                      </span>
                    </div>
                    <h3 className="warmup-title">{t.title}</h3>
                    <p className="warmup-desc">{t.description}</p>
                    <div className="warmup-facts">
                      <span className="warmup-fact"><strong className="tabular">{t.questionCount}</strong> questions</span>
                      <span className="warmup-fact">{t.durationMinutes ? <><strong className="tabular">{t.durationMinutes}</strong> min</> : "Untimed"}</span>
                      <span className="warmup-fact"><strong className="tabular">{t._count.attempts}</strong> attempt{t._count.attempts === 1 ? "" : "s"}</span>
                    </div>
                    <div className="warmup-foot">
                      <span className="warmup-last">{lastPct(t) ? <>Last: <strong>{lastPct(t)}</strong></> : "Not tried yet"}</span>
                      <Link className="btn btn-primary btn-sm" href={`/warmup/${t.slug}`}>
                        {t._count.attempts ? "Practice again" : "Start warmup"}
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
