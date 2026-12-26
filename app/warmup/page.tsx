"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CardsSkeleton, EmptyState, Notice } from "../components/ui";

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

type CategoryTab = "all" | "labs" | "technical" | "iq" | "psychological";
type TechFocus = "all" | "sql" | "dsa" | "js" | "python" | "go" | "java" | "php" | "csharp" | "backend";

const TECH_FOCUS_OPTIONS: { key: TechFocus; label: string; match: (slug: string) => boolean }[] = [
  { key: "all", label: "All technical topics", match: () => true },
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
const TYPE_HEADING: Record<string, string> = {
  technical: "Technical quizzes",
  iq: "IQ & cognitive",
  psychological: "Psychological & work style",
};

export default function WarmupPage() {
  const [tests, setTests] = useState<Test[]>([]);
  const [tab, setTab] = useState<CategoryTab>("all");
  const [techFocus, setTechFocus] = useState<TechFocus>("all");
  const [query, setQuery] = useState("");
  const [sqlLabSolved, setSqlLabSolved] = useState<{ solved: number; total: number }>({ solved: 0, total: 30 });
  const [codeLabSolved, setCodeLabSolved] = useState<{ solved: number; total: number }>({ solved: 0, total: 18 });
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

    fetch("/api/warmup/code-lab")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.solvedIds)) {
          setCodeLabSolved({ solved: d.solvedIds.length, total: d.total ?? 18 });
        }
      })
      .catch(() => {});
  }, []);

  const chooseTechFocus = (k: TechFocus) => {
    setTechFocus(k);
    try { localStorage.setItem(FOCUS_KEY, k); } catch { /* ignore */ }
  };

  const resetFilters = () => {
    setTab("all");
    setQuery("");
    chooseTechFocus("all");
  };

  const focusMatcher = TECH_FOCUS_OPTIONS.find((o) => o.key === techFocus)?.match ?? (() => true);
  const normalizedQuery = query.trim().toLowerCase();

  const nonLabTests = tests.filter((t) => t.slug !== "sql-lab-interactive" && t.slug !== "code-lab-interactive");

  const visibleTests = nonLabTests.filter((x) => {
    if (tab === "labs") return false;
    if (tab !== "all" && x.type !== tab) return false;
    if (x.type === "technical" && !focusMatcher(x.slug)) return false;
    if (normalizedQuery) {
      const hay = `${x.title} ${x.description ?? ""} ${x.slug}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const groups = (["technical", "iq", "psychological"] as const)
    .map((t) => ({ type: t, items: visibleTests.filter((x) => x.type === t) }))
    .filter((g) => g.items.length > 0);

  const showSqlLab =
    (tab === "all" || tab === "labs" || tab === "technical") &&
    (tab === "labs" || techFocus === "all" || techFocus === "sql") &&
    (!normalizedQuery || "interactive sql lab sqlite".includes(normalizedQuery));

  const showCodeLab =
    (tab === "all" || tab === "labs" || tab === "technical") &&
    (tab === "labs" || techFocus === "all" || techFocus === "js" || techFocus === "python" || techFocus === "dsa") &&
    (!normalizedQuery || "logical coding lab hackerrank javascript python".includes(normalizedQuery));

  const hasLabSection = showSqlLab || showCodeLab;

  const stats = (() => {
    const pctScores: number[] = [];
    let latest: { slug: string; title: string; ts: number } | null = null;
    for (const t of nonLabTests) {
      if (!t.lastAttempt) continue;
      const ts = new Date(t.lastAttempt.createdAt).getTime();
      if (!latest || ts > latest.ts) latest = { slug: t.slug, title: t.title, ts };
      try {
        const r = JSON.parse(t.lastAttempt.result ?? "{}");
        if (typeof r.pct === "number") pctScores.push(r.pct);
      } catch { /* ignore */ }
    }
    const avgPct = pctScores.length ? Math.round(pctScores.reduce((a, b) => a + b, 0) / pctScores.length) : null;
    const practicedCount = nonLabTests.filter((t) => t._count.attempts > 0).length;
    return { avgPct, practicedCount, packCount: nonLabTests.length, latest };
  })();

  const lastPct = (t: Test) => {
    try {
      const r = JSON.parse(t.lastAttempt?.result ?? "{}");
      if (r.pct != null) return `${r.pct}%`;
      if (r.breakdown?.[0]) return `${r.breakdown[0].trait}`;
      return null;
    } catch {
      return null;
    }
  };

  const hasActiveFilter = tab !== "all" || techFocus !== "all" || normalizedQuery.length > 0;
  const sqlPct = Math.round((sqlLabSolved.solved / Math.max(1, sqlLabSolved.total)) * 100);
  const codePct = Math.round((codeLabSolved.solved / Math.max(1, codeLabSolved.total)) * 100);

  return (
    <main className="page-enter warmup-hub">
      <header className="warmup-hub-header">
        <div>
          <h1 className="page-title">Warmup</h1>
          <p className="page-subtitle">
            Interactive SQL &amp; coding labs plus timed technical, IQ, and HR practice.
          </p>
        </div>
        {!loading && (
          <div className="warmup-inline-status">
            <span className="meta tabular">
              SQL <strong className="warmup-inline-num">{sqlLabSolved.solved}/{sqlLabSolved.total}</strong>
            </span>
            <span className="warmup-inline-dot" aria-hidden="true" />
            <span className="meta tabular">
              Coding <strong className="warmup-inline-num">{codeLabSolved.solved}/{codeLabSolved.total}</strong>
            </span>
            <span className="warmup-inline-dot" aria-hidden="true" />
            <span className="meta tabular">
              Quizzes <strong className="warmup-inline-num">{stats.practicedCount}/{stats.packCount}</strong>
              {stats.avgPct != null ? ` (${stats.avgPct}%)` : ""}
            </span>
            {stats.latest && (
              <Link href={`/warmup/${stats.latest.slug}`} className="btn btn-ghost btn-sm">
                Resume last →
              </Link>
            )}
          </div>
        )}
      </header>

      {error && <div className="mb-16"><Notice tone="danger">{error}</Notice></div>}

      {/* Single unified control bar — eliminates double pill rows & orphaned search */}
      <div className="warmup-toolbar" role="region" aria-label="Warmup filters">
        <div className="warmup-tabs" role="tablist" aria-label="Category filter">
          {([
            ["all", "All"],
            ["labs", "Labs"],
            ["technical", "Technical"],
            ["iq", "IQ"],
            ["psychological", "Psych"],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`warmup-tab${tab === k ? " is-active" : ""}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="warmup-toolbar-right">
          {(tab === "all" || tab === "technical") && (
            <select
              className="input warmup-topic-select"
              aria-label="Filter technical topic"
              value={techFocus}
              onChange={(e) => chooseTechFocus(e.target.value as TechFocus)}
            >
              {TECH_FOCUS_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
            </select>
          )}
          <input
            type="search"
            className="input warmup-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            aria-label="Search warmup packs"
          />
          {hasActiveFilter && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <CardsSkeleton count={4} />
      ) : !hasLabSection && groups.length === 0 && !error ? (
        <EmptyState
          title="No matching warmup items"
          text="Try clearing the search query or switching back to all topics."
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
              Show all warmup
            </button>
          }
        />
      ) : (
        <div className="stack" style={{ gap: 28 }}>
          {hasLabSection && (
            <section aria-label="Interactive labs">
              <div className="warmup-section-head">
                <h2 className="section-title">Interactive labs</h2>
                <span className="meta">Hands-on browser sandboxes</span>
              </div>
              <div className="warmup-labs-grid">
                {showSqlLab && (
                  <Link href="/warmup/sql-lab" className="panel warmup-lab-tile">
                    <div className="warmup-lab-tile-top">
                      <span className="warmup-lab-title">Interactive SQL Lab</span>
                      <span className="meta tabular">{sqlLabSolved.solved}/{sqlLabSolved.total} solved</span>
                    </div>
                    <p className="warmup-lab-desc">
                      Query 3 real schemas in SQLite WASM with Schema Explorer, diff check, and <code>EXPLAIN QUERY PLAN</code>.
                    </p>
                    <div className="warmup-lab-foot">
                      <div className="warmup-mini-track" aria-hidden="true">
                        <span className="warmup-mini-fill" style={{ width: `${sqlPct}%` }} />
                      </div>
                      <span className="warmup-lab-cta">
                        {sqlLabSolved.solved > 0 ? "Continue" : "Open lab"} →
                      </span>
                    </div>
                  </Link>
                )}
                {showCodeLab && (
                  <Link href="/warmup/code-lab" className="panel warmup-lab-tile">
                    <div className="warmup-lab-tile-top">
                      <span className="warmup-lab-title">Logical Coding Lab</span>
                      <span className="meta tabular">{codeLabSolved.solved}/{codeLabSolved.total} solved</span>
                    </div>
                    <p className="warmup-lab-desc">
                      Solve 18 logic &amp; fundamental problems in JavaScript or Python WASM with hidden edge-case tests.
                    </p>
                    <div className="warmup-lab-foot">
                      <div className="warmup-mini-track" aria-hidden="true">
                        <span className="warmup-mini-fill" style={{ width: `${codePct}%` }} />
                      </div>
                      <span className="warmup-lab-cta">
                        {codeLabSolved.solved > 0 ? "Continue" : "Open lab"} →
                      </span>
                    </div>
                  </Link>
                )}
              </div>
            </section>
          )}

          {groups.map((g) => (
            <section key={g.type} aria-label={TYPE_HEADING[g.type]}>
              <div className="warmup-section-head">
                <h2 className="section-title">{TYPE_HEADING[g.type] ?? g.type}</h2>
                <span className="meta tabular">{g.items.length} pack{g.items.length === 1 ? "" : "s"}</span>
              </div>
              <div className="panel warmup-list-panel">
                {g.items.map((t) => {
                  const score = lastPct(t);
                  return (
                    <Link key={t.id} href={`/warmup/${t.slug}`} className="warmup-row">
                      <div className="warmup-row-main">
                        <div className="warmup-row-title-line">
                          <span className="warmup-row-title">{t.title}</span>
                          {t.language && <span className="warmup-lang-tag">{t.language.toUpperCase()}</span>}
                        </div>
                        {t.description && <p className="warmup-row-desc">{t.description}</p>}
                      </div>
                      <div className="warmup-row-meta">
                        <span className="meta tabular">
                          {t.questionCount} Q · {t.durationMinutes ? `${t.durationMinutes} min` : "Untimed"}
                        </span>
                        {score && <span className="warmup-score-tag tabular">{score}</span>}
                        <span className="warmup-row-action">
                          {t._count.attempts ? "Retry" : "Start"} →
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
