"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Database, SqlJsStatic } from "sql.js";
import { SQL_DATASETS, type DatasetId } from "@/lib/sql-lab/datasets";
import { SQL_CHALLENGES, SQL_TRACKS, type SqlChallenge } from "@/lib/sql-lab/challenges";
import { compareResultSets, type QueryResultSet, type SqlValue, type ValidationResult } from "@/lib/sql-lab/validator";
import { tokenizeSql } from "@/lib/sql-lab/highlight";
import { Button, Notice } from "../../components/ui";

function HighlightedSql({ code }: { code: string }) {
  const tokens = useMemo(() => tokenizeSql(code), [code]);
  return (
    <>
      {tokens.map((t, i) =>
        t.type === "plain" ? (
          <span key={i}>{t.value}</span>
        ) : (
          <span key={i} className={`sql-tok-${t.type}`}>{t.value}</span>
        ),
      )}
    </>
  );
}

type OutputTab = "output" | "expected" | "plan";

const STORAGE_KEY = "job20:sql-lab-solved";
const KEYWORDS = ["SELECT", "FROM", "WHERE", "INNER JOIN", "LEFT JOIN", "GROUP BY", "HAVING", "ORDER BY", "WITH", "OVER ()", "LIMIT"];

function fmtCell(v: SqlValue): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, "");
  if (v instanceof Uint8Array) return `[BLOB ${v.byteLength}B]`;
  return String(v);
}

function execToResult(db: Database, sql: string): QueryResultSet {
  const res = db.exec(sql);
  if (!res.length) return { columns: [], values: [] };
  const last = res[res.length - 1];
  return { columns: last.columns, values: last.values as SqlValue[][] };
}

function simpleFormatSql(sql: string): string {
  return sql
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b(SELECT|FROM|WHERE|INNER JOIN|LEFT JOIN|RIGHT JOIN|CROSS JOIN|GROUP BY|HAVING|ORDER BY|LIMIT|UNION|WITH|VALUES|SET|UPDATE|DELETE FROM|INSERT INTO)\b/gi, "\n$1")
    .replace(/^\n+/, "")
    .trim();
}

function ResultTable({
  data,
  diffSet,
  emptyText,
}: {
  data: QueryResultSet | null;
  diffSet?: Set<string>;
  emptyText?: string;
}) {
  if (!data || data.columns.length === 0) {
    return <p className="sql-lab-empty">{emptyText ?? "No rows returned."}</p>;
  }
  return (
    <div className="sql-lab-table-wrap">
      <table className="sql-lab-table">
        <thead>
          <tr>
            <th className="sql-lab-rownum">#</th>
            {data.columns.map((col, ci) => (
              <th key={`${col}-${ci}`}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.values.length === 0 ? (
            <tr>
              <td colSpan={data.columns.length + 1} className="sql-lab-empty-cell">
                (0 rows)
              </td>
            </tr>
          ) : (
            data.values.map((row, ri) => (
              <tr key={ri}>
                <td className="sql-lab-rownum">{ri + 1}</td>
                {row.map((cell, ci) => {
                  const isNull = cell === null || cell === undefined;
                  const isNum = typeof cell === "number";
                  const isDiff = diffSet?.has(`${ri}:${ci}`) ?? false;
                  return (
                    <td
                      key={ci}
                      className={`${isNum ? "is-num" : ""}${isDiff ? " is-diff" : ""}`}
                    >
                      {isNull ? <span className="sql-null-pill">NULL</span> : fmtCell(cell)}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function SqlLabPage() {
  const [sqlEngine, setSqlEngine] = useState<SqlJsStatic | null>(null);
  const [engineError, setEngineError] = useState("");
  const [activeId, setActiveId] = useState<string>(SQL_CHALLENGES[0].id);
  const [codeByChallenge, setCodeByChallenge] = useState<Record<string, string>>({});
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [schemaTable, setSchemaTable] = useState<string>("");
  const [sampleRows, setSampleRows] = useState<QueryResultSet | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [showSolution, setShowSolution] = useState(false);

  const [tab, setTab] = useState<OutputTab>("output");
  const [output, setOutput] = useState<QueryResultSet | null>(null);
  const [expected, setExpected] = useState<QueryResultSet | null>(null);
  const [plan, setPlan] = useState<QueryResultSet | null>(null);
  const [runError, setRunError] = useState("");
  const [runMs, setRunMs] = useState<number | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);

  const challenge: SqlChallenge = useMemo(
    () => SQL_CHALLENGES.find((c) => c.id === activeId) ?? SQL_CHALLENGES[0],
    [activeId],
  );
  const dataset = SQL_DATASETS[challenge.datasetId];
  const currentSql = codeByChallenge[challenge.id] ?? challenge.starterSql;
  const activeIdx = SQL_CHALLENGES.findIndex((c) => c.id === challenge.id);

  // Load sql.js WASM in browser once
  useEffect(() => {
    let alive = true;
    import("sql.js")
      .then(async (mod) => {
        const initSqlJs = mod.default;
        const SQL = await initSqlJs({
          locateFile: () => "/sql-wasm.wasm",
        });
        if (alive) setSqlEngine(SQL);
      })
      .catch((e) => {
        if (alive) setEngineError(`Failed to initialize SQLite engine: ${e instanceof Error ? e.message : String(e)}`);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Load persisted progress (localStorage + server sync)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setSolvedIds(new Set(arr.filter((x) => typeof x === "string")));
      }
    } catch { /* ignore */ }

    fetch("/api/warmup/sql-lab")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.solvedIds)) {
          setSolvedIds((prev) => {
            const merged = new Set([...prev, ...d.solvedIds]);
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...merged])); } catch { /* ignore */ }
            return merged;
          });
        }
      })
      .catch(() => {});
  }, []);

  const persistSolved = useCallback((next: Set<string>) => {
    const arr = [...next];
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(arr)); } catch { /* ignore */ }
    fetch("/api/warmup/sql-lab", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ solvedIds: arr }),
    }).catch(() => {});
  }, []);

  // Build fresh in-memory SQLite DB for a dataset
  const createFreshDb = useCallback(
    (dsId: DatasetId): Database | null => {
      if (!sqlEngine) return null;
      const db = new sqlEngine.Database();
      db.run("PRAGMA foreign_keys = ON;");
      db.run(SQL_DATASETS[dsId].initSql);
      return db;
    },
    [sqlEngine],
  );

  // Reset UI state & compute expected output whenever challenge changes
  useEffect(() => {
    setHintLevel(0);
    setShowSolution(false);
    setRunError("");
    setValidation(null);
    setOutput(null);
    setPlan(null);
    setRunMs(null);
    setTab("output");
    setSchemaTable(dataset.tables[0]?.name ?? "");

    if (!sqlEngine) return;
    const expDb = createFreshDb(challenge.datasetId);
    if (!expDb) return;
    try {
      if (challenge.mode === "dml" && challenge.verifySql) {
        expDb.run(challenge.solutionSql);
        setExpected(execToResult(expDb, challenge.verifySql));
      } else {
        setExpected(execToResult(expDb, challenge.solutionSql));
      }
    } catch {
      setExpected(null);
    } finally {
      expDb.close();
    }
  }, [challenge, dataset, sqlEngine, createFreshDb]);

  // Load sample rows for active schema table
  useEffect(() => {
    if (!sqlEngine || !schemaTable) {
      setSampleRows(null);
      return;
    }
    const db = createFreshDb(challenge.datasetId);
    if (!db) return;
    try {
      setSampleRows(execToResult(db, `SELECT * FROM "${schemaTable}" LIMIT 4;`));
    } catch {
      setSampleRows(null);
    } finally {
      db.close();
    }
  }, [sqlEngine, challenge.datasetId, schemaTable, createFreshDb]);

  const setSql = (val: string) => {
    setCodeByChallenge((prev) => ({ ...prev, [challenge.id]: val }));
  };

  const insertToken = (token: string) => {
    const el = editorRef.current;
    if (!el) {
      setSql(`${currentSql}${currentSql.endsWith(" ") ? "" : " "}${token}`);
      return;
    }
    const start = el.selectionStart ?? currentSql.length;
    const end = el.selectionEnd ?? currentSql.length;
    const next = currentSql.slice(0, start) + token + currentSql.slice(end);
    setSql(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const runQuery = useCallback(() => {
    if (!sqlEngine) return;
    const trimmed = currentSql.trim();
    if (!trimmed) {
      setRunError("Write a SQL statement first.");
      return;
    }
    setRunError("");
    const t0 = performance.now();
    const userDb = createFreshDb(challenge.datasetId);
    if (!userDb) return;

    try {
      let actualRes: QueryResultSet;
      if (challenge.mode === "dml" && challenge.verifySql) {
        userDb.run(trimmed);
        actualRes = execToResult(userDb, challenge.verifySql);
        try {
          setPlan(execToResult(userDb, `EXPLAIN QUERY PLAN ${challenge.verifySql}`));
        } catch {
          setPlan(null);
        }
      } else {
        actualRes = execToResult(userDb, trimmed);
        try {
          const singleStmt = trimmed.replace(/;+\s*$/, "").split(";").pop()?.trim() ?? trimmed;
          setPlan(execToResult(userDb, `EXPLAIN QUERY PLAN ${singleStmt}`));
        } catch {
          setPlan(null);
        }
      }

      setOutput(actualRes);
      setRunMs(Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10));

      if (expected) {
        const res = compareResultSets(actualRes, expected, {
          requireOrder: challenge.requireOrder,
          checkColumnNames: false,
        });
        setValidation(res);
        if (res.passed && !solvedIds.has(challenge.id)) {
          const next = new Set(solvedIds);
          next.add(challenge.id);
          setSolvedIds(next);
          persistSolved(next);
        }
      }
      setTab("output");
    } catch (e) {
      setOutput(null);
      setValidation(null);
      setPlan(null);
      setRunError(e instanceof Error ? e.message : String(e));
      setTab("output");
    } finally {
      userDb.close();
    }
  }, [sqlEngine, currentSql, challenge, createFreshDb, expected, solvedIds, persistSolved]);

  const diffSet = useMemo(() => {
    const s = new Set<string>();
    if (!validation?.cellDiffs.length) return s;
    for (const d of validation.cellDiffs) s.add(`${d.row}:${d.col}`);
    return s;
  }, [validation]);

  const lineCount = useMemo(() => Math.max(8, currentSql.split("\n").length), [currentSql]);
  const pctDone = Math.round((solvedIds.size / SQL_CHALLENGES.length) * 100);
  const currentTableMeta = dataset.tables.find((t) => t.name === schemaTable) ?? dataset.tables[0];

  return (
    <main className="page-enter sql-lab-page">
      <div className="sql-lab-topbar">
        <div className="sql-lab-topbar-left">
          <Link href="/warmup" className="back-link" style={{ marginBottom: 0 }}>← Warmup</Link>
          <span className="sql-lab-sep" aria-hidden="true">/</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            {drawerOpen ? "Hide curriculum" : `Lessons (${activeIdx + 1}/${SQL_CHALLENGES.length})`}
          </button>
          <span className="sql-lab-db-badge">{dataset.name}</span>
        </div>
        <div className="sql-lab-topbar-right">
          <div className="sql-lab-progress" aria-label={`${solvedIds.size} of ${SQL_CHALLENGES.length} solved`}>
            <span className="meta tabular"><strong>{solvedIds.size}</strong>/{SQL_CHALLENGES.length} solved</span>
            <div className="sql-lab-progress-track">
              <span className="sql-lab-progress-fill" style={{ width: `${pctDone}%` }} />
            </div>
          </div>
        </div>
      </div>

      {engineError && (
        <div className="mb-16">
          <Notice tone="danger" title="SQLite engine error">{engineError}</Notice>
        </div>
      )}

      {drawerOpen && (
        <div className="panel sql-lab-drawer">
          <div className="sql-lab-drawer-grid">
            {SQL_TRACKS.map((track) => {
              const items = SQL_CHALLENGES.filter((c) => c.track === track);
              return (
                <div key={track} className="sql-lab-track">
                  <div className="sql-lab-track-title">{track}</div>
                  {items.map((c) => {
                    const solved = solvedIds.has(c.id);
                    const active = c.id === challenge.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`sql-lab-lesson-btn${active ? " is-active" : ""}${solved ? " is-solved" : ""}`}
                        onClick={() => {
                          setActiveId(c.id);
                          setDrawerOpen(false);
                        }}
                      >
                        <span className="sql-lab-lesson-no tabular">{solved ? "✓" : c.order}</span>
                        <span className="sql-lab-lesson-name">{c.title}</span>
                        <span className={`sql-diff-dot is-${c.difficulty}`} title={c.difficulty} />
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="sql-lab-split">
        {/* ── Left Pane: Prompt + Schema Explorer + Hints ── */}
        <section className="panel sql-lab-left">
          <div className="panel-body stack" style={{ gap: 16 }}>
            <div>
              <div className="sql-lab-meta-row">
                <span className="badge badge-muted">{challenge.track}</span>
                <span className={`badge ${challenge.difficulty === "easy" ? "badge-ok" : challenge.difficulty === "hard" ? "badge-bad" : "badge-muted"}`}>
                  {challenge.difficulty}
                </span>
                {challenge.mode === "dml" && <span className="badge badge-muted">DML Mutation</span>}
                {solvedIds.has(challenge.id) && <span className="badge badge-ok">Solved</span>}
              </div>
              <h1 className="sql-lab-title">
                <span className="tabular muted">#{challenge.order}</span> {challenge.title}
              </h1>
              <p className="sql-lab-prompt">{challenge.prompt}</p>
            </div>

            <div className="sql-lab-nav-row">
              <Button
                variant="secondary"
                size="sm"
                disabled={activeIdx <= 0}
                onClick={() => setActiveId(SQL_CHALLENGES[activeIdx - 1].id)}
              >
                ← Prev
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeIdx >= SQL_CHALLENGES.length - 1}
                onClick={() => setActiveId(SQL_CHALLENGES[activeIdx + 1].id)}
              >
                Next →
              </Button>
            </div>

            <div className="sql-schema-box">
              <div className="sql-schema-head">
                <span className="sql-schema-label">Schema Explorer</span>
                <span className="meta">Click table/column to insert</span>
              </div>
              <div className="sql-schema-tabs">
                {dataset.tables.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    className={`sql-schema-tab${schemaTable === t.name ? " is-active" : ""}`}
                    onClick={() => setSchemaTable(t.name)}
                    onDoubleClick={() => insertToken(t.name)}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              {currentTableMeta && (
                <div className="sql-schema-body">
                  <div className="sql-schema-cols">
                    {currentTableMeta.columns.map((col) => (
                      <button
                        key={col.name}
                        type="button"
                        className="sql-col-chip"
                        onClick={() => insertToken(col.name)}
                        title={col.fk ? `FK → ${col.fk}` : col.type}
                      >
                        <span className="sql-col-name">{col.name}</span>
                        <span className="sql-col-type">
                          {col.pk ? "PK" : col.fk ? "FK" : col.type}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="sql-sample-wrap">
                    <div className="meta" style={{ marginBottom: 6 }}>Sample rows (first 4)</div>
                    <ResultTable data={sampleRows} emptyText="Loading sample rows…" />
                  </div>
                </div>
              )}
            </div>

            <div className="sql-hints-box">
              <div className="btn-row">
                {hintLevel < challenge.hints.length && (
                  <Button variant="ghost" size="sm" onClick={() => setHintLevel((h) => h + 1)}>
                    Show hint {hintLevel + 1}/{challenge.hints.length}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setShowSolution((s) => !s)}>
                  {showSolution ? "Hide solution" : "Reveal solution"}
                </Button>
              </div>
              {hintLevel > 0 && (
                <ul className="sql-hint-list">
                  {challenge.hints.slice(0, hintLevel).map((h, i) => (
                    <li key={i}><strong>Hint {i + 1}:</strong> {h}</li>
                  ))}
                </ul>
              )}
              {showSolution && (
                <div className="code-block mt-8">
                  <div className="code-block-header">
                    <span>Reference SQL</span>
                    <button type="button" className="sql-mini-btn" onClick={() => setSql(challenge.solutionSql)}>
                      Use in editor
                    </button>
                  </div>
                  <pre><code><HighlightedSql code={challenge.solutionSql} /></code></pre>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── Right Pane: Editor + Results + Expected + Query Plan ── */}
        <section className="sql-lab-right stack" style={{ gap: 16 }}>
          <div className="panel sql-editor-panel">
            <div className="sql-editor-toolbar">
              <div className="sql-keyword-bar">
                {KEYWORDS.map((kw) => (
                  <button key={kw} type="button" className="sql-kw-chip" onClick={() => insertToken(`${kw} `)}>
                    {kw}
                  </button>
                ))}
              </div>
            </div>
            <div className="sql-editor-wrap">
              <div className="sql-gutter" aria-hidden="true">
                {Array.from({ length: lineCount }).map((_, i) => (
                  <span key={i}>{i + 1}</span>
                ))}
              </div>
              <div className="sql-editor-code-stack">
                <pre ref={highlightRef} className="sql-highlight-layer" aria-hidden="true">
                  <code><HighlightedSql code={currentSql + "\n"} /></code>
                </pre>
                <textarea
                  ref={editorRef}
                  className="sql-textarea sql-textarea-overlay"
                  spellCheck={false}
                  value={currentSql}
                  onChange={(e) => setSql(e.target.value)}
                  onScroll={(e) => {
                    if (highlightRef.current) {
                      highlightRef.current.scrollTop = e.currentTarget.scrollTop;
                      highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    }
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      runQuery();
                    }
                  }}
                  aria-label="SQL query editor"
                  placeholder="Write your SQL query here..."
                />
              </div>
            </div>
            <div className="sql-editor-footer">
              <span className="meta">
                {sqlEngine ? "Ready · Ctrl/⌘ + Enter to run" : "Loading SQLite WASM…"}
              </span>
              <div className="btn-row">
                <Button variant="ghost" size="sm" onClick={() => setSql(simpleFormatSql(currentSql))}>
                  Format
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSql(challenge.starterSql);
                    setRunError("");
                    setValidation(null);
                  }}
                >
                  Reset
                </Button>
                <Button size="sm" disabled={!sqlEngine} onClick={runQuery}>
                  Run &amp; Check
                </Button>
              </div>
            </div>
          </div>

          <div className="panel sql-results-panel">
            <div className="sql-results-head">
              <div className="sql-results-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "output"}
                  className={`sql-res-tab${tab === "output" ? " is-active" : ""}`}
                  onClick={() => setTab("output")}
                >
                  Output {output ? `(${output.values.length})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "expected"}
                  className={`sql-res-tab${tab === "expected" ? " is-active" : ""}`}
                  onClick={() => setTab("expected")}
                >
                  Expected {expected ? `(${expected.values.length})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "plan"}
                  className={`sql-res-tab${tab === "plan" ? " is-active" : ""}`}
                  onClick={() => setTab("plan")}
                >
                  Query Plan
                </button>
              </div>
              <div className="sql-results-status">
                {runMs !== null && <span className="meta tabular">{runMs} ms</span>}
                {runError && <span className="badge badge-bad">SQL Error</span>}
                {validation?.passed && <span className="badge badge-ok">Passed</span>}
                {validation && !validation.passed && <span className="badge badge-bad">Mismatch</span>}
              </div>
            </div>

            {validation && (
              <div className={`sql-verdict ${validation.passed ? "is-pass" : "is-fail"}`}>
                <span>{validation.reason}</span>
                {validation.passed && activeIdx < SQL_CHALLENGES.length - 1 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveId(SQL_CHALLENGES[activeIdx + 1].id)}
                  >
                    Next challenge →
                  </Button>
                )}
              </div>
            )}

            <div className="sql-results-body">
              {tab === "output" && (
                runError ? (
                  <div className="sql-error-box" role="alert">
                    <strong>SQLite Error</strong>
                    <pre>{runError}</pre>
                  </div>
                ) : (
                  <ResultTable
                    data={output}
                    diffSet={diffSet}
                    emptyText="Click “Run & Check” (or press Ctrl/⌘ + Enter) to execute your SQL query."
                  />
                )
              )}
              {tab === "expected" && (
                <ResultTable data={expected} emptyText="Loading expected result…" />
              )}
              {tab === "plan" && (
                <ResultTable
                  data={plan}
                  emptyText="Run a query to inspect its SQLite EXPLAIN QUERY PLAN (SCAN vs INDEX SEARCH)."
                />
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
