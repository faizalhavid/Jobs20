"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, DetailSkeleton, Dialog, Notice } from "../../components/ui";

type Opt = string | { key?: string; text?: string; trait?: string; score?: number };
type Q = { no: number; prompt: string; code?: string | null; codeLang?: string | null; options: Opt[]; category?: string; difficulty?: string };
type AttemptItem = { id: string; createdAt: string; timeUsedSec: number | null; result: string };
type Test = { id: string; slug: string; title: string; instructions: string | null; durationMinutes: number | null; scoring: string; questions: Q[]; attempts?: AttemptItem[] };
type Review = { no: number; prompt: string; code?: string | null; codeLang?: string | null; category?: string; difficulty?: string; selected: string | null; correctAnswer?: string; ok?: boolean; explanation?: string | null; trait?: string | null; options?: string[] };
type Result = { scoring: string; pct?: number; correct?: number; total: number; answered: number; breakdown?: { trait: string; score: number; pct: number }[]; categoryBreakdown?: { category: string; correct: number; total: number; pct: number }[]; review: Review[] };

const optText = (o: Opt) => (typeof o === "string" ? o : o.text ?? o.key ?? "");
const optVal = (o: Opt, i: number) => (typeof o === "string" ? o : o.key ?? String.fromCharCode(65 + i));
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function WarmupSession({ params }: { params: Promise<{ id: string }> }) {
  const [test, setTest] = useState<Test | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [idx, setIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [error, setError] = useState("");
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [retrySubset, setRetrySubset] = useState<number[] | null>(null);
  const [lastFullReview, setLastFullReview] = useState<Review[]>([]);
  const [history, setHistory] = useState<AttemptItem[]>([]);
  const startedAt = useRef(Date.now());
  const submitted = useRef(false);

  useEffect(() => {
    params.then(({ id }) =>
      fetch(`/api/warmup/${id}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.error) setError(d.error);
          else {
            setTest(d);
            setHistory(Array.isArray(d.attempts) ? d.attempts : []);
            if (d.durationMinutes) setSecondsLeft(d.durationMinutes * 60);
          }
        })
        .catch(() => setError("Failed to load test")),
    );
  }, [params]);

  const activeQuestions = useMemo(() => {
    if (!test) return [];
    if (!retrySubset?.length) return test.questions;
    const set = new Set(retrySubset);
    return test.questions.filter((q) => set.has(q.no));
  }, [test, retrySubset]);

  const submit = async () => {
    if (!test || submitted.current) return;
    submitted.current = true;
    setBusy(true);

    // Practice-only mini-session: score locally without overwriting full-pack attempt history
    if (retrySubset?.length && lastFullReview.length) {
      const subsetSet = new Set(retrySubset);
      const review: Review[] = lastFullReview
        .filter((r) => subsetSet.has(r.no))
        .map((r) => {
          const sel = answers[String(r.no)] ?? null;
          const ok = sel === r.correctAnswer;
          return { ...r, selected: sel, ok };
        });
      const correct = review.filter((r) => r.ok).length;
      const answered = review.filter((r) => r.selected !== null && r.selected !== "").length;
      setResult({
        scoring: test.scoring,
        correct,
        total: review.length,
        answered,
        pct: review.length ? Math.round((correct / review.length) * 100) : 0,
        review,
      });
      setBusy(false);
      return;
    }

    const timeUsedSec = Math.floor((Date.now() - startedAt.current) / 1000);
    const r = await fetch(`/api/warmup/${test.slug}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answers, timeUsedSec }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      setResult(d.result);
      setLastFullReview(Array.isArray(d.result?.review) ? d.result.review : []);
      setHistory((prev) => [{ id: d.attemptId ?? String(Date.now()), createdAt: new Date().toISOString(), timeUsedSec, result: JSON.stringify(d.result) }, ...prev].slice(0, 10));
    } else {
      submitted.current = false;
      setError(d.error ?? "Submit failed");
    }
    setBusy(false);
  };

  function retake(wrongOnlyNos?: number[]) {
    submitted.current = false;
    startedAt.current = Date.now();
    setRetrySubset(wrongOnlyNos?.length ? wrongOnlyNos : null);
    setAnswers({});
    setIdx(0);
    setResult(null);
    setOnlyWrong(false);
    setError("");
    if (!wrongOnlyNos?.length && test?.durationMinutes) setSecondsLeft(test.durationMinutes * 60);
    else setSecondsLeft(null);
  }

  useEffect(() => {
    if (!test || result || secondsLeft === null) return;
    if (secondsLeft <= 0) {
      submit();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => (s === null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, result, test]);

  // Keyboard shortcuts during active quiz: 1-4 picks option, ArrowLeft/ArrowRight navigates
  useEffect(() => {
    if (!test || result || confirmSubmitOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const cur = activeQuestions[idx];
      if (!cur) return;
      if (e.key === "ArrowLeft" && idx > 0) {
        setIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight" && idx < activeQuestions.length - 1) {
        setIdx((i) => Math.min(activeQuestions.length - 1, i + 1));
      } else if (/^[1-9]$/.test(e.key)) {
        const oi = Number(e.key) - 1;
        if (oi >= 0 && oi < cur.options.length) {
          const v = optVal(cur.options[oi], oi);
          setAnswers((a) => ({ ...a, [String(cur.no)]: v }));
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [test, result, confirmSubmitOpen, activeQuestions, idx]);

  const answeredCount = useMemo(
    () => activeQuestions.filter((q) => Boolean(answers[String(q.no)])).length,
    [activeQuestions, answers],
  );

  if (error) {
    return (
      <main className="page-enter page-narrow">
        <Link href="/warmup" className="back-link">← All warmup tests</Link>
        <Notice tone="danger">{error}</Notice>
      </main>
    );
  }
  if (!test) return <main className="page-enter"><DetailSkeleton /></main>;

  if (result) {
    const wrongNos = result.review.filter((r) => r.ok === false).map((r) => r.no);
    return (
      <main className="page-enter">
        <Link href="/warmup" className="back-link">← All warmup tests</Link>
        <div className="page-header">
          <div className="page-header-main">
            <h1 className="page-title">{test.title}</h1>
            <p className="page-subtitle">
              Result · answered {result.answered}/{result.total}
              {result.pct != null ? ` · score ${result.pct}% (${result.correct}/${result.total} correct)` : ""}
            </p>
          </div>
          <div className="btn-row">
            {result.pct != null && wrongNos.length > 0 && (
              <Button variant="secondary" onClick={() => retake(wrongNos)}>
                Retry wrong only ({wrongNos.length})
              </Button>
            )}
            <Button onClick={() => retake()}>Retake full test</Button>
            <Link className="btn btn-ghost" href="/warmup">All tests</Link>
          </div>
        </div>

        {history.length > 1 && (
          <div className="panel mb-16">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Recent attempts</h2>
                <p className="meta" style={{ marginTop: 4 }}>Track how your score improves over time.</p>
              </div>
            </div>
            <div className="panel-body">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Date</th><th>Time used</th><th>Score</th></tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 5).map((a) => {
                      let scoreText = "Completed";
                      try {
                        const rr = JSON.parse(a.result ?? "{}");
                        if (typeof rr.pct === "number") scoreText = `${rr.pct}% (${rr.correct ?? 0}/${rr.total ?? 0})`;
                      } catch { /* ignore */ }
                      return (
                        <tr key={a.id}>
                          <td>{new Date(a.createdAt).toLocaleString()}</td>
                          <td className="tabular">{a.timeUsedSec != null ? fmt(a.timeUsedSec) : "—"}</td>
                          <td className="tabular"><strong>{scoreText}</strong></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {result.breakdown && (
          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Trait profile</h2>
                <p className="meta" style={{ marginTop: 4 }}>Highest first — relative to your strongest trait.</p>
              </div>
            </div>
            <div className="panel-body stack">
              {result.breakdown.map((b) => (
                <div key={b.trait} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 160 }} className="meta">{b.trait}</span>
                  <div style={{ flex: 1, height: 12, background: "var(--bg-subtle)", borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${b.pct}%`, height: "100%", background: "var(--accent)", borderRadius: 999 }} />
                  </div>
                  <strong className="tabular" style={{ width: 48, textAlign: "right" }}>{b.score}</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {result.categoryBreakdown && result.categoryBreakdown.length > 0 && (
          <div className="panel mb-16">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Topic breakdown</h2>
                <p className="meta" style={{ marginTop: 4 }}>Weakest topics first so you know what to review next.</p>
              </div>
            </div>
            <div className="panel-body stack">
              {result.categoryBreakdown.map((b) => (
                <div key={b.category} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 170 }} className="meta">{b.category}</span>
                  <div style={{ flex: 1, height: 10, background: "var(--bg-subtle)", borderRadius: 999, overflow: "hidden" }}>
                    <div style={{ width: `${b.pct}%`, height: "100%", background: b.pct >= 75 ? "var(--accent)" : b.pct >= 50 ? "#D49B38" : "#C85A4B", borderRadius: 999 }} />
                  </div>
                  <strong className="tabular" style={{ width: 78, textAlign: "right", fontSize: 13 }}>{b.correct}/{b.total} ({b.pct}%)</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Review answers</h2>
              <p className="meta" style={{ marginTop: 4 }}>Your answer vs the keyed answer (objective tests).</p>
            </div>
            {result.pct != null && (
              <label className="meta" style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} /> Only incorrect ({result.review.filter((r) => r.ok === false).length})
              </label>
            )}
          </div>
          <div className="panel-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {result.review.filter((r) => !onlyWrong || r.ok === false).map((r) => (
              <div key={r.no} className="review-item">
                <div className="review-head">
                  <p className="review-prompt"><span className="review-no">#{r.no}</span>{r.prompt}</p>
                  {r.ok === true && <span className="badge badge-ok">Correct</span>}
                  {r.ok === false && <span className="badge badge-bad">Incorrect</span>}
                  {r.trait && <span className="badge badge-muted">{r.trait}</span>}
                </div>
                {r.code && (
                  <div className="code-block" style={{ marginTop: 8, marginBottom: 8 }}>
                    {r.codeLang && <div className="code-block-header"><span>{r.codeLang.toUpperCase()}</span></div>}
                    <pre><code>{r.code}</code></pre>
                  </div>
                )}
                <div className="review-lines">
                  <div>Your answer: <strong>{r.selected ?? "— not answered"}</strong>{r.ok === false ? <> · Correct answer: <strong>{r.correctAnswer}</strong></> : ""}</div>
                  {r.explanation && <div>Explanation: {r.explanation}</div>}
                  {r.category && <div className="meta">{r.category}{r.difficulty ? ` · ${r.difficulty}` : ""}</div>}
                </div>
              </div>
            ))}
            {onlyWrong && result.review.every((r) => r.ok !== false) && <p className="meta" style={{ padding: "12px 0" }}>No incorrect answers — clean run.</p>}
          </div>
        </div>
      </main>
    );
  }

  const q = activeQuestions[idx];
  const totalQ = activeQuestions.length || 1;
  const pctDone = Math.round((answeredCount / totalQ) * 100);
  const timerCls = secondsLeft === null ? "" : secondsLeft <= 30 ? " is-danger" : secondsLeft <= 120 ? " is-warn" : "";

  return (
    <main className="page-enter">
      <Link href="/warmup" className="back-link">← All warmup tests</Link>
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">
            {test.title}
            {retrySubset && <span className="badge badge-muted" style={{ marginLeft: 10, verticalAlign: "middle" }}>Retry wrong only</span>}
          </h1>
          <p className="page-subtitle">{test.instructions} · Tip: press 1–4 to pick an option, ←/→ to navigate.</p>
        </div>
      </div>

      <div className="session-bar">
        <span className="meta tabular">Answered <strong style={{ color: "var(--ink)" }}>{answeredCount}/{totalQ}</strong> · {pctDone}%</span>
        {secondsLeft !== null && (
          <span className={`timer tabular${timerCls}`} role="timer" aria-label={`Time remaining ${fmt(secondsLeft)}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="13" r="8" stroke="currentColor" strokeWidth="1.8" /><path d="M12 9.5V13l2.5 1.5M9.5 2.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            {fmt(secondsLeft)}
          </span>
        )}
      </div>
      <div className="session-progress" role="progressbar" aria-valuenow={pctDone} aria-valuemin={0} aria-valuemax={100} aria-label="Questions answered">
        <div className="session-progress-fill" style={{ width: `${pctDone}%` }} />
      </div>

      <div className="panel">
        <div className="panel-body">
          <div className="q-meta">
            <span>Question <strong className="tabular" style={{ color: "var(--ink)" }}>{idx + 1}</strong> of <span className="tabular">{totalQ}</span></span>
            {q.category && <span className="badge badge-muted">{q.category}</span>}
            {q.difficulty && <span className="badge badge-muted">{q.difficulty}</span>}
          </div>
          <p className="q-prompt">{q.prompt}</p>
          {q.code && (
            <div className="code-block" style={{ marginBottom: 14 }}>
              {q.codeLang && <div className="code-block-header"><span>{q.codeLang.toUpperCase()}</span></div>}
              <pre><code>{q.code}</code></pre>
            </div>
          )}
          <div className="stack-sm" role="radiogroup" aria-label={`Question ${q.no} options`}>
            {q.options.map((o, i) => {
              const v = optVal(o, i);
              const sel = answers[String(q.no)] === v;
              const letter = typeof o === "object" && o.key ? o.key : String.fromCharCode(65 + i);
              return (
                <label key={i} className={`q-option${sel ? " is-selected" : ""}`}>
                  <input type="radio" name={`q${q.no}`} checked={sel} onChange={() => setAnswers((a) => ({ ...a, [String(q.no)]: v }))} />
                  <span className="q-option-letter">{letter}.</span>
                  <span>{optText(o)}</span>
                </label>
              );
            })}
          </div>
          <div className="q-actions">
            <Button variant="secondary" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>← Prev</Button>
            <Button variant="secondary" disabled={idx >= totalQ - 1} onClick={() => setIdx(idx + 1)}>Next →</Button>
            <input
              type="number"
              min={1}
              max={totalQ}
              placeholder="Go to #"
              aria-label="Go to question number"
              className="input q-goto"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const n = Number((e.target as HTMLInputElement).value);
                  if (n >= 1 && n <= totalQ) setIdx(n - 1);
                }
              }}
            />
            <Button
              disabled={busy}
              loading={busy}
              onClick={() => {
                if (answeredCount < totalQ) setConfirmSubmitOpen(true);
                else submit();
              }}
            >
              {busy ? "Submitting…" : "Submit test"}
            </Button>
          </div>
          <div className="q-nav" aria-label="Question navigator">
            {activeQuestions.map((qq, i) => (
              <button
                key={qq.no}
                type="button"
                onClick={() => setIdx(i)}
                aria-current={i === idx ? "true" : undefined}
                aria-label={`Question ${qq.no}${answers[String(qq.no)] ? ", answered" : ""}`}
                className={`q-nav-btn${answers[String(qq.no)] ? " is-answered" : ""}${i === idx ? " is-current" : ""}`}
              >
                {qq.no}
              </button>
            ))}
          </div>
          <div className="q-legend"><span>Solid = answered</span><span>Outlined = current question</span></div>
        </div>
      </div>

      <Dialog
        open={confirmSubmitOpen}
        title="Submit this test?"
        onClose={() => setConfirmSubmitOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={() => { setConfirmSubmitOpen(false); submit(); }}>
              {busy ? "Submitting…" : "Submit test"}
            </Button>
          </>
        }
      >
        <p className="meta">You answered {answeredCount}/{totalQ} questions.</p>
        <p className="meta">Unanswered questions will be counted as incorrect.</p>
      </Dialog>
    </main>
  );
}
