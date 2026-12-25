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

type TechFocus = "all" | "sql" | "dsa" | "js" | "python" | "go" | "java" | "php" | "csharp" | "backend";

const TECH_FOCUS_OPTIONS: { key: TechFocus; label: string; match: (slug: string) => boolean }[] = [
  { key: "all", label: "All Technical", match: () => true },
  { key: "sql", label: "SQL", match: (s) => s.includes("sql") },
  { key: "dsa", label: "Data Structures", match: (s) => s.includes("dsa") },
  { key: "js", label: "JS / TypeScript", match: (s) => s.includes("javascript") },
  { key: "python", label: "Python", match: (s) => s.includes("python") },
  { key: "go", label: "Go", match: (s) => s.includes("lang-go") },
  { key: "java", label: "Java", match: (s) => s.includes("lang-java") },
  { key: "php", label: "PHP", match: (s) => s.includes("lang-php") },
  { key: "csharp", label: "C#", match: (s) => s.includes("csharp") },
  { key: "backend", label: "Web & Backend", match: (s) => s.includes("web-backend") },
];

const FOCUS_KEY = "job20:warmup-tech-focus";
const TYPE_LABEL: Record<string, string> = { iq: "IQ", psychological: "Psychological", technical: "Technical" };
const TYPE_HEADING: Record<string, string> = { iq: "IQ / Cognitive", psychological: "Psychological", technical: "Technical" };

export default function WarmupPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [filter, setFilter] = useState("all");
  const [techFocus, setTechFocus] = useState<TechFocus>("all");
  const [query, setQuery] = useState("");
  const [sqlLabSolved, setSqlLabSolved] = useState<{ solved: number; total: number }>({ solved: 0, total: 30 });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(FOCUS_KEY) as TechFocus | null;
      if (saved && TECH_FOCUS_OPTIONS.some((o) => o.key === saved)) setTechFocus(saved);
    } catch { /* ignore */ }

    fetch("/api/warmup")
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setTests(d) : setError("Failed to load warmup tests.")))
      .catch(() => setError("Failed to load warmup tests."))
      .finally(() => setLoading(false));

    fetch("/api/warmup/sql-lab")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.solvedIds)) {
          setSqlLabSolved({ solved: d.solvedIds.length, total: d.total ?? 30 });
        }
      })
      .catch(() => {});
  }, []);

  const chooseTechFocus = (k: TechFocus) => {
    setTechFocus(k);
    try { localStorage.setItem(FOCUS_KEY, k); } catch { /* ignore */ }
  };

  const focusMatcher = TECH_FOCUS_OPTIONS.find((o) => o.key === techFocus)?.match ?? (() => true);

  const normalizedQuery = query.trim().toLowerCase();

  const visibleTests = tests.filter((x) => {
    if (x.slug === "sql-lab-interactive") return false; // shown as featured hero card
    if (filter !== "all" && x.type !== filter) return false;
    if (x.type === "technical" && !focusMatcher(x.slug)) return false;
    if (normalizedQuery) {
      const hay = `${x.title} ${x.description ?? ""} ${x.slug}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const groups = ["technical", "iq", "psychological"]
    .map((t) => ({ type: t, items: visibleTests.filter((x) => x.type === t) }))
    .filter((g) => g.items.length);

  const showSqlLabHero =
    (filter === "all" || filter === "technical") &&
    (techFocus === "all" || techFocus === "sql") &&
    (!normalizedQuery || "interactive sql lab sqlite".includes(normalizedQuery));

  const warmupStats = (() => {
    const nonLab = tests.filter((t) => t.slug !== "sql-lab-interactive");
    const totalAttempts = nonLab.reduce((sum, t) => sum + (t._count?.attempts ?? 0), 0);
    const pctScores: number[] = [];
    let latest: { slug: string; title: string; ts: number } | null = null;
    for (const t of nonLab) {
      if (!t.lastAttempt) continue;
      const ts = new Date(t.lastAttempt.createdAt).getTime();
      if (!latest || ts > latest.ts) latest = { slug: t.slug, title: t.title, ts };
      try {
        const r = JSON.parse(t.lastAttempt.result ?? "{}");
        if (typeof r.pct === "number") pctScores.push(r.pct);
      } catch { /* ignore */ }
    }
    const avgPct = pctScores.length ? Math.round(pctScores.reduce((a, b) => a + b, 0) / pctScores.length) : null;
    const practicedCount = nonLab.filter((t) => t._count.attempts > 0).length;
    return { totalAttempts, avgPct, practicedCount, packCount: nonLab.length, latest };
  })();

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
          <p className="page-subtitle">
            Practice interactive SQL, technical language fundamentals, data structures, IQ, and psychological tests — zero AI cost, instant scoring.
          </p>
        </div>
        <div className="filter-row" aria-label="Warmup test filters">
          {([
            ["all", "All"],
            ["technical", "Technical"],
            ["iq", "IQ"],
            ["psychological", "Psychological"],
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

      {!loading && (
        <section className="stats-grid mb-16" aria-label="Warmup progress summary">
          <div className="panel stat-card">
            <div className="panel-body">
              <div className="stat-label">SQL Lab</div>
              <div className="stat-value tabular">{sqlLabSolved.solved}/{sqlLabSolved.total}</div>
              <div className="stat-hint">Interactive challenges solved</div>
            </div>
          </div>
          <div className="panel stat-card">
            <div className="panel-body">
              <div className="stat-label">Avg. quiz score</div>
              <div className="stat-value tabular">{warmupStats.avgPct != null ? `${warmupStats.avgPct}%` : "—"}</div>
              <div className="stat-hint">Latest objective pack scores</div>
            </div>
          </div>
          <div className="panel stat-card">
            <div className="panel-body">
              <div className="stat-label">Packs practiced</div>
              <div className="stat-value tabular">{warmupStats.practicedCount}/{warmupStats.packCount}</div>
              <div className="stat-hint">{warmupStats.totalAttempts} total attempt{warmupStats.totalAttempts === 1 ? "" : "s"}</div>
            </div>
          </div>
          <div className="panel stat-card">
            <div className="panel-body">
              <div className="stat-label">Jump back in</div>
              <div className="stat-hint" style={{ marginTop: 8, minHeight: 28 }}>
                {warmupStats.latest ? warmupStats.latest.title : "Interactive SQL Lab"}
              </div>
              <Link
                href={warmupStats.latest ? `/warmup/${warmupStats.latest.slug}` : "/warmup/sql-lab"}
                className="btn btn-secondary btn-sm mt-8"
              >
                {warmupStats.latest ? "Continue" : "Start SQL Lab"}
              </Link>
            </div>
          </div>
        </section>
      )}

      {!loading && (
        <div className="mb-16" style={{ maxWidth: 380 }}>
          <input
            type="search"
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search warmup packs (e.g. SQL, Go, DISC, DSA)…"
            aria-label="Search warmup packs"
          />
        </div>
      )}

      {!loading && showSqlLabHero && (
        <section className="panel sql-lab-hero mb-16">
          <div className="panel-body sql-lab-hero-body">
            <div>
              <div className="sql-lab-meta-row">
                <span className="badge badge-ok">Interactive · SQLite WASM</span>
                <span className="meta tabular">
                  <strong>{sqlLabSolved.solved}</strong>/{sqlLabSolved.total} solved
                </span>
              </div>
              <h2 className="sql-lab-hero-title">Interactive SQL Lab</h2>
              <p className="muted small" style={{ marginTop: 6, maxWidth: 640, lineHeight: 1.6 }}>
                Write and execute real SQL queries against 3 realistic datasets right in your browser — with a live Schema Explorer, expected-output diff checker, <code>EXPLAIN QUERY PLAN</code>, and progressive hints.
              </p>
            </div>
            <div className="sql-lab-hero-cta">
              <Link href="/warmup/sql-lab" className="btn btn-primary">
                {sqlLabSolved.solved > 0 ? "Continue SQL Lab" : "Open SQL Lab"}
              </Link>
            </div>
          </div>
        </section>
      )}

      {!loading && (filter === "all" || filter === "technical") && (
        <div className="tech-subfilter-row mb-16" aria-label="Technical topic and language filters">
          {TECH_FOCUS_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              className={`filter-chip${techFocus === o.key ? " is-active" : ""}`}
              onClick={() => chooseTechFocus(o.key)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div style={{ marginBottom: 20 }}>
          <PageHeaderSkeleton />
          <CardsSkeleton count={6} />
        </div>
      ) : groups.length === 0 && !showSqlLabHero && !error ? (
        <EmptyState
          title="No warmup tests available"
          text="No matching test packs were found for this filter."
          action={
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setFilter("all"); chooseTechFocus("all"); }}
            >
              Show all tests
            </button>
          }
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
