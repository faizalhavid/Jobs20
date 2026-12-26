"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CODE_CHALLENGES, CODE_TRACKS } from "@/lib/code-lab/challenges";
import { tokenizeCode } from "@/lib/code-lab/highlight";
import { runJsChallenge, runPythonChallenge } from "@/lib/code-lab/runner";
import type { CodeChallenge, CodeLanguage, RunReport } from "@/lib/code-lab/types";
import { Button, Notice, SegmentedControl } from "../../components/ui";

type ResultTab = "cases" | "console";

const STORAGE_KEY = "job20:code-lab-solved";
const LANG_KEY = "job20:code-lab-lang";

function fmtVal(v: unknown): string {
  if (v === undefined) return "undefined";
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function HighlightedCode({ code, lang }: { code: string; lang: CodeLanguage }) {
  const tokens = useMemo(() => tokenizeCode(code, lang), [code, lang]);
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

export default function CodeLabPage() {
  const [lang, setLang] = useState<CodeLanguage>("javascript");
  const [activeId, setActiveId] = useState<string>(CODE_CHALLENGES[0].id);
  const [codeMap, setCodeMap] = useState<Record<string, string>>({});
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [hintLevel, setHintLevel] = useState(0);
  const [showSolution, setShowSolution] = useState(false);

  const [running, setRunning] = useState<"samples" | "submit" | null>(null);
  const [pyStatus, setPyStatus] = useState<string>("");
  const [report, setReport] = useState<RunReport | null>(null);
  const [lastMode, setLastMode] = useState<"samples" | "submit" | null>(null);
  const [tab, setTab] = useState<ResultTab>("cases");

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);

  const challenge: CodeChallenge = useMemo(
    () => CODE_CHALLENGES.find((c) => c.id === activeId) ?? CODE_CHALLENGES[0],
    [activeId],
  );
  const activeIdx = CODE_CHALLENGES.findIndex((c) => c.id === challenge.id);
  const codeKey = `${challenge.id}:${lang}`;
  const currentCode = codeMap[codeKey] ?? challenge.starterCode[lang];

  useEffect(() => {
    try {
      const savedLang = localStorage.getItem(LANG_KEY);
      if (savedLang === "javascript" || savedLang === "python") setLang(savedLang);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setSolvedIds(new Set(arr.filter((x) => typeof x === "string")));
      }
    } catch { /* ignore */ }

    fetch("/api/warmup/code-lab")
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
    fetch("/api/warmup/code-lab", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ solvedIds: arr }),
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setHintLevel(0);
    setShowSolution(false);
    setReport(null);
    setLastMode(null);
    setTab("cases");
    setPyStatus("");
  }, [challenge.id]);

  const setCode = (val: string) => {
    setCodeMap((prev) => ({ ...prev, [codeKey]: val }));
  };

  const switchLang = (next: CodeLanguage) => {
    setLang(next);
    setReport(null);
    setLastMode(null);
    setPyStatus("");
    try { localStorage.setItem(LANG_KEY, next); } catch { /* ignore */ }
  };

  const execute = useCallback(
    async (mode: "samples" | "submit") => {
      if (running) return;
      setRunning(mode);
      setLastMode(mode);
      setPyStatus("");
      setTab("cases");
      try {
        const includeHidden = mode === "submit";
        const res =
          lang === "python"
            ? await runPythonChallenge(currentCode, challenge, {
                includeHidden,
                onStatus: (s) =>
                  setPyStatus(
                    s === "loading_pyodide"
                      ? "Loading Python WASM runtime (first time only, ~10 MB cached by browser)…"
                      : "Running Python tests…",
                  ),
              })
            : await runJsChallenge(currentCode, challenge, { includeHidden });

        setReport(res);
        setPyStatus("");

        if (includeHidden && res.ok && !solvedIds.has(challenge.id)) {
          const next = new Set(solvedIds);
          next.add(challenge.id);
          setSolvedIds(next);
          persistSolved(next);
        }
      } finally {
        setRunning(null);
        setPyStatus("");
      }
    },
    [running, lang, currentCode, challenge, solvedIds, persistSolved],
  );

  const lineCount = useMemo(() => Math.max(10, currentCode.split("\n").length), [currentCode]);
  const pctDone = Math.round((solvedIds.size / CODE_CHALLENGES.length) * 100);
  const isSolved = solvedIds.has(challenge.id);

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
            {drawerOpen ? "Hide problems" : `Problems (${activeIdx + 1}/${CODE_CHALLENGES.length})`}
          </button>
          <SegmentedControl
            label="Coding language"
            value={lang}
            onChange={switchLang}
            options={[
              { value: "javascript", label: "JavaScript" },
              { value: "python", label: "Python (WASM)" },
            ]}
          />
        </div>
        <div className="sql-lab-topbar-right">
          <div className="sql-lab-progress" aria-label={`${solvedIds.size} of ${CODE_CHALLENGES.length} solved`}>
            <span className="meta tabular"><strong>{solvedIds.size}</strong>/{CODE_CHALLENGES.length} solved</span>
            <div className="sql-lab-progress-track">
              <span className="sql-lab-progress-fill" style={{ width: `${pctDone}%` }} />
            </div>
          </div>
        </div>
      </div>

      {lang === "python" && (
        <div className="mb-16">
          <Notice tone="info">
            Python runs in a browser Web Worker via Pyodide WASM (lazy-loaded only when selected, ~10 MB cached once). JavaScript runs instantly with zero download.
          </Notice>
        </div>
      )}

      {drawerOpen && (
        <div className="panel sql-lab-drawer">
          <div className="sql-lab-drawer-grid">
            {CODE_TRACKS.map((track) => {
              const items = CODE_CHALLENGES.filter((c) => c.track === track);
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
        {/* ── Left Pane: Problem Statement + Examples + Hints ── */}
        <section className="panel sql-lab-left">
          <div className="panel-body stack" style={{ gap: 16 }}>
            <div>
              <div className="sql-lab-meta-row">
                <span className="badge badge-muted">{challenge.track}</span>
                <span className={`badge ${challenge.difficulty === "easy" ? "badge-ok" : challenge.difficulty === "hard" ? "badge-bad" : "badge-muted"}`}>
                  {challenge.difficulty}
                </span>
                <span className="sql-lab-db-badge">{challenge.functionName}()</span>
                {isSolved && <span className="badge badge-ok">Solved</span>}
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
                onClick={() => setActiveId(CODE_CHALLENGES[activeIdx - 1].id)}
              >
                ← Prev
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeIdx >= CODE_CHALLENGES.length - 1}
                onClick={() => setActiveId(CODE_CHALLENGES[activeIdx + 1].id)}
              >
                Next →
              </Button>
            </div>

            <div className="sql-schema-box">
              <div className="sql-schema-head">
                <span className="sql-schema-label">Examples</span>
                <span className="meta">
                  {challenge.sampleTests.length} visible · {challenge.hiddenTests.length} hidden
                </span>
              </div>
              <div className="sql-schema-body stack-sm">
                {challenge.sampleTests.map((tc, i) => (
                  <div key={i} className="code-block" style={{ padding: "8px 12px", fontSize: 12 }}>
                    <div><span className="muted">Input:</span> {challenge.functionName}({tc.args.map(fmtVal).join(", ")})</div>
                    <div><span className="muted">Output:</span> <strong>{fmtVal(tc.expected)}</strong></div>
                  </div>
                ))}
              </div>
            </div>

            {(isSolved || showSolution) && (
              <div className="sql-lab-meta-row">
                <span className="sql-lab-db-badge">Time: {challenge.complexity.time}</span>
                <span className="sql-lab-db-badge">Space: {challenge.complexity.space}</span>
              </div>
            )}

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
                    <span>Reference ({lang === "python" ? "Python" : "JavaScript"})</span>
                    <button
                      type="button"
                      className="sql-mini-btn"
                      onClick={() => setCode(challenge.referenceSolution[lang])}
                    >
                      Use in editor
                    </button>
                  </div>
                  <pre><code><HighlightedCode code={challenge.referenceSolution[lang]} lang={lang} /></code></pre>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── Right Pane: Editor + Test Runner Results ── */}
        <section className="sql-lab-right stack" style={{ gap: 16 }}>
          <div className="panel sql-editor-panel">
            <div className="sql-editor-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="meta" style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" }}>
                {lang === "python" ? "solution.py" : "solution.js"}
              </span>
              <span className="meta">
                {pyStatus || (lang === "javascript" ? "Sandboxed Web Worker · 2s timeout" : "Pyodide WASM Worker")}
              </span>
            </div>
            <div className="sql-editor-wrap">
              <div className="sql-gutter" aria-hidden="true">
                {Array.from({ length: lineCount }).map((_, i) => (
                  <span key={i}>{i + 1}</span>
                ))}
              </div>
              <div className="sql-editor-code-stack">
                <pre ref={highlightRef} className="sql-highlight-layer" aria-hidden="true">
                  <code><HighlightedCode code={currentCode + "\n"} lang={lang} /></code>
                </pre>
                <textarea
                  ref={editorRef}
                  className="sql-textarea sql-textarea-overlay"
                  spellCheck={false}
                  value={currentCode}
                  onChange={(e) => setCode(e.target.value)}
                  onScroll={(e) => {
                    if (highlightRef.current) {
                      highlightRef.current.scrollTop = e.currentTarget.scrollTop;
                      highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Tab") {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart ?? 0;
                      const end = el.selectionEnd ?? 0;
                      const indent = lang === "python" ? "    " : "  ";
                      const next = currentCode.slice(0, start) + indent + currentCode.slice(end);
                      setCode(next);
                      requestAnimationFrame(() => el.setSelectionRange(start + indent.length, start + indent.length));
                    } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                      e.preventDefault();
                      execute("samples");
                    }
                  }}
                  aria-label="Code editor"
                />
              </div>
            </div>
            <div className="sql-editor-footer">
              <span className="meta">Ctrl/⌘ + Enter to run samples · Tab indents</span>
              <div className="btn-row">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCode(challenge.starterCode[lang]);
                    setReport(null);
                    setLastMode(null);
                  }}
                >
                  Reset
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={running === "samples"}
                  disabled={running !== null}
                  onClick={() => execute("samples")}
                >
                  Run Samples
                </Button>
                <Button
                  size="sm"
                  loading={running === "submit"}
                  disabled={running !== null}
                  onClick={() => execute("submit")}
                >
                  Submit Solution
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
                  aria-selected={tab === "cases"}
                  className={`sql-res-tab${tab === "cases" ? " is-active" : ""}`}
                  onClick={() => setTab("cases")}
                >
                  Test Cases {report ? `(${report.passedCount}/${report.totalCount})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "console"}
                  className={`sql-res-tab${tab === "console" ? " is-active" : ""}`}
                  onClick={() => setTab("console")}
                >
                  Console {report?.logs.length ? `(${report.logs.length})` : ""}
                </button>
              </div>
              <div className="sql-results-status">
                {report && <span className="meta tabular">{report.runtimeMs} ms</span>}
                {report?.ok && <span className="badge badge-ok">{lastMode === "submit" ? "Accepted" : "Samples passed"}</span>}
                {report && !report.ok && <span className="badge badge-bad">{report.timedOut ? "Timeout" : "Failed"}</span>}
              </div>
            </div>

            {report && (
              <div className={`sql-verdict ${report.ok ? "is-pass" : "is-fail"}`}>
                <span>
                  {report.fatalError
                    ? report.fatalError
                    : report.ok
                      ? lastMode === "submit"
                        ? `All ${report.totalCount} test cases (including hidden edge cases) passed!`
                        : `All ${report.totalCount} sample tests passed. Click Submit Solution to run hidden edge cases.`
                      : `${report.passedCount}/${report.totalCount} test cases passed. Review the failing cases below.`}
                </span>
                {report.ok && lastMode === "submit" && activeIdx < CODE_CHALLENGES.length - 1 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveId(CODE_CHALLENGES[activeIdx + 1].id)}
                  >
                    Next problem →
                  </Button>
                )}
              </div>
            )}

            <div className="sql-results-body">
              {tab === "cases" && (
                !report ? (
                  <p className="sql-lab-empty">
                    Click <strong>Run Samples</strong> (or press Ctrl/⌘ + Enter) to test your code, or <strong>Submit Solution</strong> to run hidden edge cases.
                  </p>
                ) : report.fatalError ? (
                  <div className="sql-error-box" role="alert">
                    <strong>{report.timedOut ? "Time Limit Exceeded" : "Runtime / Syntax Error"}</strong>
                    <pre>{report.fatalError}</pre>
                  </div>
                ) : (
                  <div className="stack-sm">
                    {report.results.map((r) => (
                      <div key={r.index} className="code-block" style={{ padding: "10px 12px", fontSize: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                          <strong>
                            {r.hidden ? `Hidden test #${r.index + 1}` : `Sample #${r.index + 1}`}
                            {r.label ? ` — ${r.label}` : ""}
                          </strong>
                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            <span className="meta tabular">{r.durationMs} ms</span>
                            <span className={`badge ${r.passed ? "badge-ok" : "badge-bad"}`}>
                              {r.passed ? "Pass" : "Fail"}
                            </span>
                          </div>
                        </div>
                        {!r.hidden ? (
                          <>
                            <div><span className="muted">Input:</span> {challenge.functionName}({(r.args ?? []).map(fmtVal).join(", ")})</div>
                            <div><span className="muted">Expected:</span> {fmtVal(r.expected)}</div>
                            <div><span className="muted">Actual:</span> {r.error ? <span style={{ color: "#C85A4B" }}>Error: {r.error}</span> : fmtVal(r.actual)}</div>
                          </>
                        ) : r.passed ? (
                          <div className="meta">Passed edge case.</div>
                        ) : (
                          <div>
                            <span className="muted">Result:</span> {r.error ? `Error: ${r.error}` : "Output did not match expected value."}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}

              {tab === "console" && (
                report?.logs.length ? (
                  <div className="code-block">
                    <pre><code>{report.logs.join("\n")}</code></pre>
                  </div>
                ) : (
                  <p className="sql-lab-empty">
                    No console output. Use <code>{lang === "python" ? "print(...)" : "console.log(...)"}</code> to inspect intermediate values.
                  </p>
                )
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
