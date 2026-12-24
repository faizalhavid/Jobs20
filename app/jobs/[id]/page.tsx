"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AiProgressView, Button, Dialog, Notice, Skeleton, StatusPill, formatDate, type AiProgressInfo } from "../../components/ui";

type JobDetail = {
  id: string; company: string | null; title: string | null; location: string | null; employmentType: string | null;
  language: string | null; deadline: string | null; recruiterEmail: string | null; applicationInstructions: string | null;
  requirements: string | null; description: string | null; rawSource: string; sourceType: string; status: string; extractedAt: string | null; rawFilePath?: string | null; createdAt: string;
  duplicates?: { id: string; score: number; jobA: { id: string; company: string | null; title: string | null }; jobB: { id: string; company: string | null; title: string | null } }[];
  fit?: { score: number | null; matched: string | null; gaps: string | null; priority: string | null; rationale: string | null } | null;
  drafts?: { id: string; version: number; subject: string | null; body: string | null; coverLetter: string | null; recipient: string | null; recommendedCvId?: string | null; validation: string | null }[];
  applications?: { id: string; channel: string; status: string; createdAt: string; sentAt: string | null; snapshot?: string | null; messages?: { gmailId: string | null }[] }[];
  aiProgress?: AiProgressInfo | null;
};
type CvOption = { id: string; fileName: string; isDefault: boolean };

function parseJsonArray<T>(value: string | null | undefined): T[] {
  if (!value) return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function ManualField({ id, label, value, onChange, textarea }: { id: string; label: string; value: string; onChange: (v: string) => void; textarea?: boolean }) {
  return (
    <div>
      <label className="field-label" htmlFor={id}>{label}</label>
      {textarea ? <textarea id={id} className="textarea" rows={3} value={value} onChange={(e) => onChange(e.target.value)} /> : <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [error, setError] = useState("");
  const [actionStatus, setActionStatus] = useState<{ tone: "idle" | "loading" | "success" | "error"; message: string }>({ tone: "idle", message: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [genLang, setGenLang] = useState("");
  const [genTone, setGenTone] = useState("professional");
  const [genCover, setGenCover] = useState(false);
  const [confirmUnsupported, setConfirmUnsupported] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [draftSave, setDraftSave] = useState<{ tone: "idle" | "saving" | "saved" | "error"; message: string }>({ tone: "idle", message: "" });
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sourcePreviewOpen, setSourcePreviewOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [draftSlow, setDraftSlow] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [cvs, setCvs] = useState<CvOption[]>([]);
  const [selectedCvId, setSelectedCvId] = useState("");
  const [manualForm, setManualForm] = useState({ company: "", title: "", location: "", employmentType: "", language: "", deadline: "", recruiterEmail: "", applicationInstructions: "", description: "", requirements: "" });

  const reloadJob = async () => {
    const r = await fetch(`/api/jobs/${id}`);
    if (!r.ok) throw new Error(await r.text());
    const d = await r.json();
    setJob(d);
    return d as JobDetail;
  };

  useEffect(() => {
    let alive = true;
    reloadJob().catch((e) => { if (alive) setError(String(e)); });
    fetch("/api/cvs").then((r) => r.json()).then((list) => {
      if (alive && Array.isArray(list)) setCvs(list);
    }).catch(() => {});
    return () => { alive = false; };
  }, [id]);

  const isInFlight = !!job && (!!job.aiProgress || ["extracting", "analyzing", "generating"].includes(job.status));
  const isGenerating = busy === "generate" || busy === "regenerate" || job?.status === "generating";

  useEffect(() => {
    if (!isGenerating) {
      setDraftSlow(false);
      return;
    }
    const timer = setTimeout(() => setDraftSlow(true), 10_000);
    return () => clearTimeout(timer);
  }, [isGenerating]);

  async function useTemplateNow(force = false) {
    setBusy("template-draft");
    try {
      const r = await fetch(`/api/jobs/${id}/template-draft`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
      setJob(d);
      setDraftSlow(false);
      setActionStatus({ tone: "success", message: "Template draft created." });
    } catch (e: any) {
      setActionStatus({ tone: "error", message: e?.message || "Failed to create template draft." });
    } finally {
      setBusy(null);
    }
  }
  useEffect(() => {
    if (!isInFlight) return;
    const t = setInterval(() => { reloadJob().catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [isInFlight, id]);

  useEffect(() => {
    if (!job || !cvs.length) return;
    const latest = [...(job.drafts ?? [])].sort((a, b) => b.version - a.version)[0];
    if (latest?.recommendedCvId && cvs.some((c) => c.id === latest.recommendedCvId)) {
      setSelectedCvId((prev) => prev || latest.recommendedCvId || "");
    } else {
      const def = cvs.find((c) => c.isDefault) ?? cvs[0];
      if (def) setSelectedCvId((prev) => prev || def.id);
    }
  }, [job, cvs]);

  async function runAction(key: string, label: string, fn: () => Promise<void>) {
    setBusy(key);
    setActionStatus({ tone: "loading", message: label });
    try {
      await fn();
      await reloadJob().catch(() => {});
      setActionStatus({ tone: "success", message: label.replace("…", " complete.") });
    } catch (e: any) {
      setActionStatus({ tone: "error", message: e?.message || "Action failed." });
    } finally {
      setBusy(null);
    }
  }

  async function updateJobStatus(next: string) {
    setStatusSaving(true);
    try {
      const r = await fetch(`/api/jobs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: next }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Failed to update status");
      setJob((prev) => prev ? { ...prev, status: next } : prev);
      setActionStatus({ tone: "success", message: "Status updated." });
    } catch (e: any) {
      setActionStatus({ tone: "error", message: e?.message || "Failed to update status." });
    } finally {
      setStatusSaving(false);
    }
  }

  const openManualEntry = () => {
    setManualForm({
      company: job?.company ?? "",
      title: job?.title ?? "",
      location: job?.location ?? "",
      employmentType: job?.employmentType ?? "",
      language: job?.language ?? "",
      deadline: job?.deadline ?? "",
      recruiterEmail: job?.recruiterEmail ?? "",
      applicationInstructions: job?.applicationInstructions ?? "",
      description: job?.description ?? "",
      requirements: parseJsonArray<string>(job?.requirements).join("\n"),
    });
    setManualOpen(true);
  };

  const submitManualEntry = async () => {
    setManualSaving(true);
    try {
      const payload = {
        title: manualForm.title.trim(),
        company: manualForm.company.trim() || null,
        location: manualForm.location.trim() || null,
        employmentType: manualForm.employmentType.trim() || null,
        language: manualForm.language.trim() || null,
        deadline: manualForm.deadline.trim() || null,
        recruiterEmail: manualForm.recruiterEmail.trim() || null,
        applicationInstructions: manualForm.applicationInstructions.trim() || null,
        description: manualForm.description.trim() || null,
        requirements: manualForm.requirements.split("\n").map((x) => x.trim()).filter(Boolean),
      };
      const r = await fetch(`/api/jobs/${id}/manual-entry`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Failed to save manual entry");
      setManualOpen(false);
      setActionStatus({ tone: "success", message: "Job details saved (manual entry)." });
      const reload = await fetch(`/api/jobs/${id}`).then((r) => r.json()).catch(() => null);
      if (reload) setJob(reload);
    } catch (e: any) {
      setActionStatus({ tone: "error", message: e?.message || "Could not save manual entry." });
    } finally {
      setManualSaving(false);
    }
  };

  if (error) {
    return (
      <main className="page-enter page-narrow">
        <Link href="/jobs" className="back-link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5m6-5-5 5 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Back to jobs
        </Link>
        <Notice tone="danger" title="Could not load this job">{error}</Notice>
      </main>
    );
  }

  if (!job) {
    return (
      <main className="page-enter">
        <div className="mb-16"><Skeleton className="skeleton-line" style={{ width: 120 }} /></div>
        <div className="stack" style={{ gap: 20 }}>
          <Skeleton className="skeleton-title" style={{ width: "45%" }} />
          <Skeleton className="skeleton-block" style={{ height: 140 }} />
          <Skeleton className="skeleton-block" style={{ height: 200 }} />
        </div>
      </main>
    );
  }

  const latestDraft = [...(job.drafts ?? [])].sort((a, b) => b.version - a.version)[0] ?? null;
  // Race guard (UI): while any AI step runs for this job, competing actions are disabled (server also 409s).
  const aiBusy = !!job.aiProgress || ["extracting", "analyzing", "generating"].includes(job.status);
  // Locked once THIS draft version was sent (bug fix: sent drafts must not be re-sendable; regenerate for a new version).
  const sentForLatestDraft = !!latestDraft && (job.applications ?? []).some((a) => a.channel === "gmail_send" && (a as { draftId?: string | null }).draftId === latestDraft.id);
  const draftCreatedForLatest = !!latestDraft && (job.applications ?? []).some((a) => a.channel === "gmail_draft" && (a as { draftId?: string | null }).draftId === latestDraft.id);
  const draftValidation: { ok: boolean; unsupported: { claim: string; reason: string }[] } | null = (() => {
    try { return latestDraft?.validation ? JSON.parse(latestDraft.validation) : null; } catch { return null; }
  })();
  const saveDraftField = async (field: string, value: string) => {
    setDraftSave({ tone: "saving", message: "Saving draft…" });
    try {
      const r = await fetch(`/api/jobs/${id}/generate`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ [field]: value }) });
      if (!r.ok) throw new Error("save failed");
      setDraftSave({ tone: "saved", message: "Draft saved." });
    } catch {
      setDraftSave({ tone: "error", message: "Could not save draft. Try editing the field again." });
    }
  };
  const reqs = parseJsonArray<string>(job.requirements);
  const matched = parseJsonArray<{ requirement: string; evidence: string }>(job.fit?.matched);
  const gaps = parseJsonArray<string>(job.fit?.gaps);

  const nextAction = (() => {
    if (job.status === "needs_attention") return { label: "Retry extraction", hint: "Extraction failed. Retry to rebuild the job details.", action: "retry" as const };
    if (job.status === "duplicate_review") return { label: "Review duplicate", hint: "Confirm whether this is the same job before moving on.", action: "scroll" as const };
    if (!job.fit) return { label: "Analyze fit", hint: "See how this job matches your profile.", action: "analyze" as const };
    if (!latestDraft) return { label: "Generate draft", hint: "Create a draft you can review and send.", action: "generate" as const };
    if (job.status === "sent" || job.status === "archived") return { label: "Review status", hint: "This job is already marked as applied or closed.", action: "none" as const };
    return { label: "Review draft", hint: "Check the draft, then create a Gmail draft or mark as applied.", action: "none" as const };
  })();

  const facts: { label: string; value: string | null }[] = [
    { label: "Company", value: job.company },
    { label: "Location", value: job.location },
    { label: "Employment type", value: job.employmentType },
    { label: "Language", value: job.language },
    { label: "Deadline", value: job.deadline },
    { label: "Recruiter email", value: job.recruiterEmail },
    { label: "Source", value: job.sourceType },
    { label: "Extracted", value: job.extractedAt ? formatDate(job.extractedAt) : null },
  ];

  const hasSource = job.sourceType === "image" || job.sourceType === "pdf";

  const fitAnalysisPanel = (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="section-title">Fit analysis</h2>
          <p className="meta" style={{ marginTop: 4 }}>How this role matches your profile.</p>
        </div>
        {job.fit && (
          <Button variant="secondary" size="sm" disabled={aiBusy} loading={busy === "reanalyze"} onClick={() => runAction("reanalyze", "Re-analyzing fit…", async () => { await fetch(`/api/jobs/${id}/analyze`, { method: "POST" }); })}>
            Re-analyze
          </Button>
        )}
      </div>
      <div className="panel-body">
        {!job.fit ? (
          <div className="fit-empty">
            <div>
              <p className="empty-title" style={{ textAlign: "left" }}>No fit analysis yet</p>
              <p className="muted" style={{ fontSize: 14, lineHeight: 1.7, marginTop: 6, maxWidth: 560 }}>
                Run analysis after extraction to see your match score, evidence, and gaps.
              </p>
            </div>
            <div className="fit-empty-action">
              <Button
                disabled={!job.extractedAt || aiBusy}
                loading={busy === "analyze" || job.status === "analyzing"}
                onClick={() => runAction("analyze", "Analyzing fit…", async () => { await fetch(`/api/jobs/${id}/analyze`, { method: "POST" }); })}
              >
                {job.status === "analyzing" ? "Analyzing…" : "Analyze fit"}
              </Button>
              {!job.extractedAt && <p className="field-hint mt-8">Available after extraction completes.</p>}
            </div>
          </div>
        ) : (
          <div className="fit-result">
            <div className="fit-summary">
              <div className="fit-score-block">
                <div className="fit-score-top">
                  <div>
                    <span className="score-big">{job.fit.score ?? "—"}</span>
                    <span className="score-label">/ 100</span>
                  </div>
                  {job.fit.priority && (
                    <span className={`pill ${job.fit.priority === "high" ? "pill-success" : job.fit.priority === "medium" ? "pill-warn" : "pill-neutral"}`}>
                      <span className="pill-dot" aria-hidden="true" />
                      {job.fit.priority.charAt(0).toUpperCase() + job.fit.priority.slice(1)} priority
                    </span>
                  )}
                </div>
                <div className="score-meter" aria-hidden="true">
                  <span className="score-meter-fill" style={{ width: `${Math.max(0, Math.min(100, Number.isFinite(Number(job.fit.score)) ? Number(job.fit.score) : 0))}%` }} />
                </div>
                <p className="meta" style={{ marginTop: 8 }}>Match score based on your profile evidence.</p>
              </div>
              <div className="fit-stats">
                <div className="fit-stat">
                  <div className="fit-stat-value">{matched.length}</div>
                  <div className="fit-stat-label">Matched</div>
                </div>
                <div className="fit-stat">
                  <div className="fit-stat-value">{gaps.length}</div>
                  <div className="fit-stat-label">Gaps</div>
                </div>
              </div>
            </div>

            {job.fit.rationale && (
              <div className="fit-rationale">
                <div className="subsection-title">Why this score</div>
                <p className="prose" style={{ maxWidth: "none" }}>{job.fit.rationale}</p>
              </div>
            )}

            <div className="fit-columns">
              <div className="fit-col">
                <div className="fit-col-header">
                  <h3 className="subsection-title" style={{ marginBottom: 0 }}>Matched requirements</h3>
                  <span className="meta">{matched.length}</span>
                </div>
                {matched.length > 0 ? (
                  <ul className="fit-list">
                    {matched.map((x, i) => (
                      <li key={i} className="fit-list-item is-match">
                        <span className="fit-list-mark" aria-hidden="true">✓</span>
                        <div>
                          <div className="fit-list-title">{x.requirement}</div>
                          <div className="fit-list-evidence">{x.evidence}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="meta">No matched requirements yet.</p>
                )}
              </div>

              <div className="fit-col">
                <div className="fit-col-header">
                  <h3 className="subsection-title" style={{ marginBottom: 0 }}>Gaps</h3>
                  <span className="meta">{gaps.length}</span>
                </div>
                {gaps.length > 0 ? (
                  <ul className="fit-list">
                    {gaps.map((x, i) => (
                      <li key={i} className="fit-list-item is-gap">
                        <span className="fit-list-mark" aria-hidden="true">–</span>
                        <div>
                          <div className="fit-list-title">{x}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="meta">No gaps identified.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const referenceSection = (
    <div className="reference-stack">
      <p className="reference-label">Reference</p>
      {reqs.length > 0 && (
        <details className="details-toggle">
          <summary><span>Requirements</span><span className="meta" style={{ marginLeft: "auto", marginRight: 8 }}>{reqs.length}</span></summary>
          <div className="details-body">
            <div className="panel-body" style={{ paddingTop: 16, paddingBottom: 16 }}>
              <ul className="chips">{reqs.map((r, i) => <li key={i} className="chip">{r}</li>)}</ul>
            </div>
          </div>
        </details>
      )}
      {job.description && (
        <details className="details-toggle">
          <summary>Description</summary>
          <div className="details-body">
            <div className="panel-body" style={{ paddingTop: 16, paddingBottom: 16 }}>
              <p className="prose">{job.description}</p>
            </div>
          </div>
        </details>
      )}
      <details className="details-toggle">
        <summary>Raw capture</summary>
        <div className="details-body">
          <pre className="raw-block">{job.rawSource}</pre>
        </div>
      </details>
    </div>
  );

  return (
    <main className="page-enter">
      <Link href="/jobs" className="back-link">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5m6-5-5 5 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        Back to jobs
      </Link>

      <div className="page-header">
        <div className="page-header-main">
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <StatusPill status={job.status} />
            <span className="meta">Captured {formatDate(job.createdAt)}</span>
          </div>
          <h1 className="page-title">{job.title ?? "Untitled job"}</h1>
          <p className="page-subtitle">{job.company ? job.company : "Company not extracted yet"}{job.location ? ` · ${job.location}` : ""}</p>
        </div>
      </div>

      {["extracting", "analyzing", "generating"].includes(job.status) && (
        <AiProgressView progress={job.aiProgress ?? {
          flow: job.status === "extracting" ? "extract" : job.status === "analyzing" ? "fit" : "generate",
          stageIndex: 1,
          stages: job.status === "extracting" ? ["Preparing posting", "AI extraction", "Saving details", "Duplicate check"] : job.status === "analyzing" ? ["Loading your profile", "Analyzing fit", "Recommending CV", "Saving result"] : ["Preparing candidate facts", "Writing draft", "Claim validation", "Saving draft"],
          label: job.status === "extracting" ? "Extracting job details" : job.status === "analyzing" ? "Analyzing fit" : "Generating application draft",
          startedAt: Date.now(),
        }} />
      )}

      {job.status === "needs_attention" && (
        <Notice tone="warn" title="Extraction needs attention" className="mb-16">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <span>No AI was used automatically. Fill in Job details manually below, retry free parsing, or opt into Vision AI.</span>
            <div className="btn-row">
              <Button variant="secondary" size="sm" loading={busy === "retry"} onClick={() => runAction("retry", "Retrying free extraction…", async () => { await fetch(`/api/jobs/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ useVisionAi: false }) }); })}>
                Retry free parse
              </Button>
              {hasSource && (
                <Button variant="ghost" size="sm" loading={busy === "retry-vision"} onClick={() => runAction("retry-vision", "Extracting with Vision AI…", async () => { await fetch(`/api/jobs/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ useVisionAi: true }) }); })}>
                  Extract with Vision AI
                </Button>
              )}
            </div>
          </div>
        </Notice>
      )}

      {job.duplicates && job.duplicates.length > 0 && (
        <div id="duplicates" className="panel mb-16" style={{ borderColor: "var(--warn-border)" }}>
          <div className="panel-header">
            <div>
              <h2 className="section-title">Possible duplicate</h2>
              <p className="meta" style={{ marginTop: 4 }}>Review before merging. Merging archives the older capture and keeps the raw source.</p>
            </div>
          </div>
          <div className="panel-body stack">
            {job.duplicates.map((d) => {
              const other = d.jobA.id === id ? d.jobB : d.jobA;
              return (
                <div key={d.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid #F0EEEA" }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 550, color: "var(--ink)" }}>{other.title ?? "Untitled job"}{other.company ? ` — ${other.company}` : ""}</div>
                    <div className="meta" style={{ marginTop: 4 }}>{Math.round(d.score * 100)}% match · {d.score >= 0.85 ? "very likely the same posting (reposts are common) — merge is usually right" : d.score >= 0.6 ? "similar posting — check company/title/location before deciding" : "weak match — only merge if the source text is essentially identical"}</div>
                  </div>
                  <div className="btn-row">
                    <Button variant="secondary" size="sm" loading={busy === `merge-${d.id}`} onClick={() => runAction(`merge-${d.id}`, "Merging…", async () => { await fetch(`/api/duplicates/${d.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resolution: "merged" }) }); setActionStatus({ tone: "success", message: "Merged. The older capture was archived." }); })}>Merge (archive older)</Button>
                    <Button variant="ghost" size="sm" loading={busy === `sep-${d.id}`} onClick={() => runAction(`sep-${d.id}`, "Saving…", async () => { await fetch(`/api/duplicates/${d.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resolution: "separate" }) }); setActionStatus({ tone: "success", message: "Marked as not a duplicate." }); })}>Keep separate</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {actionStatus.message && (
        <div className={`status-line mb-16 ${actionStatus.tone === "success" ? "is-success" : actionStatus.tone === "error" ? "is-error" : ""}`} aria-live="polite">
          {actionStatus.message}
        </div>
      )}

      {draftSlow && isGenerating && (
        <Notice tone="warn" title="Drafting memakan waktu lebih lama dari biasanya" className="mb-16">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
            <span>Kamu bisa lanjut menunggu, atau langsung gunakan draft template lokal (gratis &amp; instan).</span>
            <Button variant="secondary" size="sm" loading={busy === "template-draft"} onClick={() => useTemplateNow(true)}>
              Gunakan template sekarang
            </Button>
          </div>
        </Notice>
      )}

      <div className="panel next-action-panel">
        <div className="next-action-top">
          <div className="next-action-main">
            <h2 className="next-action-title">{nextAction.label}</h2>
            <p className="next-action-hint">{nextAction.hint}</p>
          </div>
          <div className="btn-row">
            {nextAction.action === "retry" && (
              <Button loading={busy === "retry"} disabled={aiBusy} onClick={() => runAction("retry", "Retrying extraction…", async () => { await fetch(`/api/jobs/${id}`, { method: "POST" }); })}>Retry extraction</Button>
            )}
            {nextAction.action === "analyze" && (
              <Button disabled={!job.extractedAt || aiBusy} loading={busy === "analyze" || job.status === "analyzing"} onClick={() => runAction("analyze", "Analyzing fit…", async () => { await fetch(`/api/jobs/${id}/analyze`, { method: "POST" }); })}>
                {job.status === "analyzing" ? "Analyzing…" : "Analyze fit"}
              </Button>
            )}
            {nextAction.action === "generate" && (
              <>
                <Button disabled={!job.extractedAt || aiBusy} loading={busy === "generate" || job.status === "generating"} onClick={() => runAction("generate", "Generating draft…", async () => {
                  await fetch(`/api/jobs/${id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: genLang || undefined, tone: genTone, coverLetter: genCover }) });
                })}>
                  {job.status === "generating" ? "Generating…" : "Generate draft"}
                </Button>
                <Button variant="secondary" disabled={!job.extractedAt} loading={busy === "template-draft"} onClick={() => useTemplateNow(isGenerating)}>
                  Use template
                </Button>
              </>
            )}
            {nextAction.action === "scroll" && (
              <a className="btn btn-secondary" href="#duplicates">Review duplicate</a>
            )}
            {nextAction.action === "none" && (job.status === "sent" || job.status === "archived") && (
              <Button variant="secondary" onClick={() => updateJobStatus("draft_ready")} loading={statusSaving}>Reopen job</Button>
            )}
          </div>
        </div>
        <div className="next-action-status">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <label className="next-status-label" htmlFor="pipeline-status">Status</label>
            <select id="pipeline-status" className="input next-status-select" style={{ width: 170, minHeight: 34 }} value={job.status} onChange={(e) => updateJobStatus(e.target.value)} disabled={statusSaving || aiBusy} title={aiBusy ? "Locked while an AI step is running" : undefined}>
              <option value="captured">Captured</option>
              <option value="needs_attention">Needs attention</option>
              <option value="duplicate_review">Duplicate review</option>
              <option value="extracted">Extracted</option>
              <option value="draft_ready">Draft ready</option>
              <option value="draft_created">Draft created</option>
              <option value="sent">Applied / Sent</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="btn-row">
            {job.status !== "sent" && <Button variant="ghost" size="sm" loading={statusSaving} onClick={() => updateJobStatus("sent")}>Mark applied</Button>}
            {job.status !== "archived" && <Button variant="ghost" size="sm" loading={statusSaving} onClick={() => updateJobStatus("archived")}>Archive</Button>}
          </div>
        </div>
      </div>

      <div className={`job-detail-layout${(job.sourceType === "image" || job.sourceType === "pdf") ? " has-source" : ""}`}>
        <div className="job-detail-main stack">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Job details</h2>
                <p className="meta" style={{ marginTop: 4 }}>
                  {manualOpen ? "Fill in details directly while viewing the source." : "Extracted from the captured source."}
                </p>
              </div>
              {!job.extractedAt && !manualOpen && (
                <Button variant="secondary" size="sm" onClick={openManualEntry}>Manual entry</Button>
              )}
              {manualOpen && (
                <Button variant="ghost" size="sm" onClick={() => setManualOpen(false)}>Cancel</Button>
              )}
            </div>
            {manualOpen ? (
              <>
                <div className="panel-body stack" style={{ gap: 14 }}>
                  <div className="field-row">
                    <ManualField id="manual-title" label="Title *" value={manualForm.title} onChange={(v) => setManualForm({ ...manualForm, title: v })} />
                    <ManualField id="manual-company" label="Company" value={manualForm.company} onChange={(v) => setManualForm({ ...manualForm, company: v })} />
                  </div>
                  <div className="field-row">
                    <ManualField id="manual-location" label="Location" value={manualForm.location} onChange={(v) => setManualForm({ ...manualForm, location: v })} />
                    <ManualField id="manual-employmentType" label="Employment type" value={manualForm.employmentType} onChange={(v) => setManualForm({ ...manualForm, employmentType: v })} />
                  </div>
                  <div className="field-row">
                    <ManualField id="manual-language" label="Language" value={manualForm.language} onChange={(v) => setManualForm({ ...manualForm, language: v })} />
                    <ManualField id="manual-deadline" label="Deadline" value={manualForm.deadline} onChange={(v) => setManualForm({ ...manualForm, deadline: v })} />
                  </div>
                  <ManualField id="manual-recruiterEmail" label="Recruiter email" value={manualForm.recruiterEmail} onChange={(v) => setManualForm({ ...manualForm, recruiterEmail: v })} />
                  <ManualField id="manual-applicationInstructions" label="Application instructions" value={manualForm.applicationInstructions} onChange={(v) => setManualForm({ ...manualForm, applicationInstructions: v })} textarea />
                  <ManualField id="manual-description" label="Description" value={manualForm.description} onChange={(v) => setManualForm({ ...manualForm, description: v })} textarea />
                  <ManualField id="manual-requirements" label="Requirements (one per line)" value={manualForm.requirements} onChange={(v) => setManualForm({ ...manualForm, requirements: v })} textarea />
                </div>
                <div className="panel-footer">
                  <div className="form-actions" style={{ marginTop: 0 }}>
                    <Button loading={manualSaving} disabled={!manualForm.title.trim()} onClick={submitManualEntry}>Save details</Button>
                    <Button variant="secondary" onClick={() => setManualOpen(false)}>Cancel</Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="panel-body">
                <div className="fact-grid">
                  {facts.map((f) => (
                    <div className="fact" key={f.label}>
                      <div className="fact-label">{f.label}</div>
                      <div className={`fact-value ${!f.value ? "fact-value-empty" : ""}`}>{f.value || "Not found"}</div>
                    </div>
                  ))}
                  {job.applicationInstructions && (
                    <div className="fact fact-full">
                      <div className="fact-label">Application instructions</div>
                      <div className="fact-value">{job.applicationInstructions}</div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {!hasSource && fitAnalysisPanel}
          {!hasSource && referenceSection}

          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Application draft</h2>
                <p className="meta" style={{ marginTop: 4 }}>Uses AI only for drafting — automatically falls back to your local template if AI is unavailable. Nothing sends without your approval.</p>
              </div>
              {latestDraft && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <Button variant="secondary" size="sm" disabled={aiBusy} loading={busy === "regenerate" || job.status === "generating"} onClick={() => runAction("regenerate", "Regenerating draft…", async () => {
                    await fetch(`/api/jobs/${id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: genLang || undefined, tone: genTone, coverLetter: genCover }) });
                  })}>
                    {job.status === "generating" ? "Generating…" : "Regenerate all"}
                  </Button>
                  {(["subject", "body", "coverLetter"] as const).map((s) => (
                    <Button key={s} variant="ghost" size="sm" disabled={aiBusy} onClick={() => runAction(`regen-${s}`, `Regenerating ${s} only — your edits to the other sections are kept…`, async () => {
                      await fetch(`/api/jobs/${id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sections: [s] }) });
                    })}>{s === "coverLetter" ? "Regen cover" : `Regen ${s}`}</Button>
                  ))}
                </div>
              )}
            </div>
            <div className="panel-body stack">
              {!latestDraft ? (
                <div className="stack-sm">
                  <p className="muted" style={{ fontSize: 14, lineHeight: 1.7 }}>No draft yet. Generation uses your profile facts, fit results, and the posting&apos;s instructions.</p>
                  <div className="field-row">
                    <label className="field"><span className="field-label">Language override</span>
                      <select className="input" value={genLang} onChange={(e) => setGenLang(e.target.value)}>
                        <option value="">Posting language (default)</option><option value="en">English</option><option value="id">Bahasa Indonesia</option>
                      </select></label>
                    <label className="field"><span className="field-label">Tone</span>
                      <select className="input" value={genTone} onChange={(e) => setGenTone(e.target.value)}>
                        <option value="professional">Professional</option><option value="concise">Concise</option><option value="friendly">Friendly</option>
                      </select></label>
                    <label className="field"><span className="field-label">Cover letter</span>
                      <select className="input" value={genCover ? "yes" : "no"} onChange={(e) => setGenCover(e.target.value === "yes")}>
                        <option value="no">Only if posting requires</option><option value="yes">Always generate</option>
                      </select></label>
                  </div>
                  <div>
                    <Button disabled={!job.extractedAt || aiBusy} loading={busy === "generate" || job.status === "generating"} onClick={() => runAction("generate", "Generating draft…", async () => {
                      await fetch(`/api/jobs/${id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: genLang || undefined, tone: genTone, coverLetter: genCover }) });
                    })}>
                      {job.status === "generating" ? "Generating…" : "Generate application draft"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div key={latestDraft.id} className="stack">
                  <div className="draft-save-row">
                    <p className="meta">Draft v{latestDraft.version} — edits save when you leave a field.</p>
                    <span className={`status-line ${draftSave.tone === "saved" ? "is-success" : draftSave.tone === "error" ? "is-error" : ""}`} aria-live="polite">{draftSave.message}</span>
                  </div>
                  {draftValidation && !draftValidation.ok && (
                    <div className="notice notice-danger">
                      <strong>Claim check found unsupported claims — fix before sending:</strong>
                      <ul>{draftValidation.unsupported.map((u, i) => <li key={i}>“{u.claim}” — {u.reason}</li>)}</ul>
                    </div>
                  )}
                  {draftValidation?.ok && <p className="meta">✓ Claim check passed — every factual claim is backed by your profile.</p>}
                  <div className="field-row">
                    <label className="field"><span className="field-label">Recipient</span>
                      <input className="input" type="email" defaultValue={latestDraft.recipient ?? ""} onBlur={(e) => saveDraftField("recipient", e.target.value)} placeholder="recruiter@example.com" /></label>
                    <label className="field"><span className="field-label">Subject</span>
                      <input className="input" defaultValue={latestDraft.subject ?? ""} onBlur={(e) => saveDraftField("subject", e.target.value)} /></label>
                  </div>
                  <label className="field"><span className="field-label">Email body</span>
                    <textarea className="textarea" rows={7} defaultValue={latestDraft.body ?? ""} onBlur={(e) => saveDraftField("body", e.target.value)} /></label>
                  <details className="details-toggle">
                    <summary>Cover letter (optional attachment)</summary>
                    <div className="details-body">
                      <div className="panel-body" style={{ paddingTop: 14, paddingBottom: 14 }}>
                        <label className="field" style={{ margin: 0 }}><span className="field-label">Cover letter text</span>
                          <textarea className="textarea" rows={6} defaultValue={latestDraft.coverLetter ?? ""} onBlur={(e) => saveDraftField("coverLetter", e.target.value)} placeholder="No cover letter — generate one if the posting requires it." /></label>
                      </div>
                    </div>
                  </details>
                  <div className="stack-sm" style={{ borderTop: "1px solid var(--border)", paddingTop: 14 }}>
                    {cvs.length > 0 && (
                      <div className="field" style={{ maxWidth: 360 }}>
                        <label className="field-label" htmlFor="attach-cv">CV attachment</label>
                        <select id="attach-cv" className="input" value={selectedCvId} onChange={(e) => setSelectedCvId(e.target.value)}>
                          {cvs.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.fileName}{c.isDefault ? " (Default)" : ""}{latestDraft.recommendedCvId === c.id ? " — Recommended" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {sentForLatestDraft && <p className="meta"><strong>✓ This draft version was already sent.</strong> To send again, regenerate a new draft version first.</p>}
                    {draftCreatedForLatest && !sentForLatestDraft && <p className="meta">✓ Gmail draft already created for this version (in your Gmail Drafts). Sending below creates a separate sent message.</p>}
                    {draftValidation && !draftValidation.ok && (
                      <label style={{ fontSize: 14 }}><input type="checkbox" checked={confirmUnsupported} onChange={(e) => setConfirmUnsupported(e.target.checked)} /> I reviewed the unsupported claims above and confirm anyway</label>
                    )}
                    <div className="row" style={{ gap: 8, display: "flex", flexWrap: "wrap" }}>
                      <Button variant="secondary" disabled={sentForLatestDraft || draftCreatedForLatest || aiBusy} loading={busy === "gmail-draft"} onClick={() => runAction("gmail-draft", "Creating Gmail draft…", async () => {
                        const r = await fetch(`/api/jobs/${id}/send`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "draft", cvId: selectedCvId || undefined, confirmUnsupported }) });
                        const d = await r.json().catch(() => ({}));
                        if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
                        setActionStatus({ tone: "success", message: `Gmail draft created (${d.gmailId}). Find it in your Gmail Drafts.` });
                      })}>{sentForLatestDraft ? "Already sent" : draftCreatedForLatest ? "Gmail draft created" : "Create Gmail Draft"}</Button>
                      <Button disabled={sentForLatestDraft || aiBusy} loading={busy === "gmail-send"} onClick={() => setConfirmSendOpen(true)}>{sentForLatestDraft ? "✓ Sent" : "Send via Gmail"}</Button>
                      {aiBusy && <span className="meta">Locked while an AI step is running for this job.</span>}
                      <Button variant="secondary" onClick={async () => {
                        const pack = `Subject: ${latestDraft.subject ?? ""}\n\n${latestDraft.body ?? ""}${latestDraft.coverLetter ? `\n\n--- COVER LETTER (attach separately) ---\n${latestDraft.coverLetter}` : ""}`;
                        try { await navigator.clipboard.writeText(pack); await fetch(`/api/jobs/${id}/copy-pack`, { method: "POST" }).catch(() => {}); setActionStatus({ tone: "success", message: "Application pack copied (and logged as a portal application) — paste into the portal/ATS form. Attach your CV (and cover letter file) there." }); }
                        catch { setActionStatus({ tone: "error", message: "Clipboard blocked — select the draft text manually." }); }
                      }}>Copy application pack</Button>
                    </div>
                    <p className="meta">For portal-only jobs (no email): use Copy application pack, paste into their form, and attach your CV there. Then mark the application below as “sent”.</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {(job.applications ?? []).length > 0 && (
            <div className="panel">
              <div className="panel-header"><div>
                <h2 className="section-title">Sent mail &amp; drafts</h2>
                <p className="meta" style={{ marginTop: 4 }}>Gmail drafts/sends for this job. Update status as recruiters reply.</p>
              </div></div>
              <div className="panel-body">
                <ul className="kv-list">
                  {(job.applications ?? []).map((a) => (
                    <li key={a.id}>
                      <strong>{a.channel.replace("_", " ")}</strong> · {a.status.replace("_", " ")} · {a.sentAt ? `sent ${formatDate(a.sentAt)}` : formatDate(a.createdAt)}
                      {a.messages?.[0]?.gmailId ? ` · Gmail ${a.messages[0].gmailId}` : ""}
                      {" · "}
                      <select className="input" style={{ width: 160, display: "inline-block" }} value={a.status} aria-label="Application status"
                        onChange={async (e) => { await fetch(`/api/applications/${a.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: e.target.value }) }).catch(() => {}); }}>
                        {["draft_created", "sent", "replied", "interview", "rejected", "archived"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
                <p className="meta" style={{ marginTop: 8 }}>Manage all applications at <Link href="/applications">Applications</Link>.</p>
              </div>
            </div>
          )}

        </div>

        {hasSource && (
          <aside className="job-detail-side stack">
            <div className="panel source-panel">
              <div className="panel-header">
                <div>
                  <h2 className="section-title">Source file</h2>
                  <p className="meta" style={{ marginTop: 4 }}>Original {job.sourceType === "pdf" ? "PDF" : "image"} upload.</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setSourcePreviewOpen(true)}>Preview</Button>
              </div>
              <div className="panel-body source-panel-body">
                {job.sourceType === "image" ? (
                  <button
                    type="button"
                    onClick={() => setSourcePreviewOpen(true)}
                    className="preview-media-link"
                    style={{ width: "100%", padding: 0, cursor: "pointer", display: "block" }}
                    aria-label="Open full source image preview"
                  >
                    <img
                      src={`/api/jobs/${job.id}/file`}
                      alt={`Uploaded source for ${job.title ?? "this job"}`}
                      className="preview-image"
                      loading="lazy"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSourcePreviewOpen(true)}
                    className="preview-doc"
                    style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, cursor: "pointer", padding: 28 }}
                    aria-label="Open PDF preview modal"
                  >
                    <div className="file-preview-doc-icon" aria-hidden="true">PDF</div>
                    <span style={{ fontSize: 14, fontWeight: 550, color: "var(--ink)" }}>Click to preview PDF</span>
                    <span className="meta">Opens in a full-size popup</span>
                  </button>
                )}
              </div>
            </div>

            {fitAnalysisPanel}
            {referenceSection}
          </aside>
        )}
      </div>

      <Dialog
        open={sourcePreviewOpen}
        title={`Source file — ${job.title ?? "Job posting"}`}
        onClose={() => setSourcePreviewOpen(false)}
        actions={
          <>
            <a className="btn btn-secondary" href={`/api/jobs/${job.id}/file`} target="_blank" rel="noreferrer">Open in new tab</a>
            <Button onClick={() => setSourcePreviewOpen(false)}>Close</Button>
          </>
        }
      >
        {job.sourceType === "image" ? (
          <img
            src={`/api/jobs/${job.id}/file`}
            alt={`Full preview of ${job.title ?? "job source"}`}
            style={{ width: "100%", maxHeight: "75vh", objectFit: "contain", borderRadius: 8, display: "block", background: "var(--bg-subtle)" }}
          />
        ) : (
          <object data={`/api/jobs/${job.id}/file`} type="application/pdf" style={{ width: "100%", height: "72vh", border: 0, borderRadius: 8, background: "#fff" }}>
            <p className="meta">PDF preview not available in this browser. <a href={`/api/jobs/${job.id}/file`} target="_blank" rel="noreferrer">Open PDF in new tab</a>.</p>
          </object>
        )}
      </Dialog>

      <Dialog
        open={confirmSendOpen}
        title="Send this application?"
        onClose={() => setConfirmSendOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmSendOpen(false)}>Cancel</Button>
            <Button loading={busy === "gmail-send"} onClick={async () => {
              setConfirmSendOpen(false);
              await runAction("gmail-send", "Sending…", async () => {
                const r = await fetch(`/api/jobs/${id}/send`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", cvId: selectedCvId || undefined, confirmUnsupported }) });
                const d = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
                setActionStatus({ tone: "success", message: `Sent via Gmail (${d.gmailId}).` });
              });
            }}>Send now</Button>
          </>
        }
      >
        <p><strong>To:</strong> {latestDraft?.recipient || "No recipient"}</p>
        <p style={{ marginTop: 8 }}><strong>Subject:</strong> {latestDraft?.subject || "(No subject)"}</p>
        <p style={{ marginTop: 10 }}>This sends the email through Gmail. It cannot be undone.</p>
      </Dialog>
    </main>
  );
}
