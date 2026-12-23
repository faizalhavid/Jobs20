"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Dialog, EmptyState, Notice, SegmentedControl, Skeleton, StatusPill, formatDate } from "../components/ui";

type AppRow = {
  id: string;
  channel: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
  job: { id: string; company: string | null; title: string | null };
  draft: { subject: string | null; recipient: string | null; version: number } | null;
  messages: { gmailId: string | null; action: string }[];
  followUps?: { id: string; dueDate: string; done: boolean; note: string | null }[];
  notes?: { id: string; body: string; createdAt: string }[];
};

type ReviewJob = {
  id: string;
  company: string | null;
  title: string | null;
  status: string;
  createdAt: string;
  fit: { score: number | null; priority: string | null } | null;
  drafts: { id: string; version: number; subject: string | null; recipient: string | null; validation: string | null }[];
  applications: { id: string; channel: string; status: string; createdAt: string; draftId?: string | null }[];
  aiProgress?: { label: string; stages: string[]; stageIndex: number } | null;
};

type PipelineTab = "review" | "applications" | "insights";
const STATUSES = ["draft_created", "sent", "replied", "interview", "rejected", "archived"] as const;
const FUNNEL = [
  { key: "captured", label: "Jobs captured" },
  { key: "drafted", label: "With draft" },
  { key: "gmail_draft", label: "Gmail drafts" },
  { key: "sent", label: "Sent" },
  { key: "replied", label: "Replied" },
  { key: "interview", label: "Interview" },
] as const;

function validationOf(job: ReviewJob): { ok: boolean } | null {
  try {
    return job.drafts[0]?.validation ? JSON.parse(job.drafts[0].validation) : null;
  } catch {
    return null;
  }
}

function PipelineInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialTab = (params.get("tab") as PipelineTab) || "review";
  const [tab, setTab] = useState<PipelineTab>(
    ["review", "applications", "insights"].includes(initialTab) ? initialTab : "review",
  );

  const [jobs, setJobs] = useState<ReviewJob[]>([]);
  const [apps, setApps] = useState<AppRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [report, setReport] = useState<{ tone: "info" | "success" | "danger" | "warn"; message: string } | null>(null);

  // Review state
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [confirmSendJob, setConfirmSendJob] = useState<ReviewJob | null>(null);
  const [confirmUnsupported, setConfirmUnsupported] = useState(false);

  // Applications state
  const [appFilter, setAppFilter] = useState("all");
  const [rowState, setRowState] = useState<Record<string, { saving?: boolean; savedAt?: string; error?: string }>>({});
  const [openEditors, setOpenEditors] = useState<Set<string>>(new Set());
  const [syncMsg, setSyncMsg] = useState("");
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const t = params.get("tab") as PipelineTab | null;
    if (t && ["review", "applications", "insights"].includes(t)) setTab(t);
  }, [params]);

  function switchTab(next: PipelineTab) {
    setTab(next);
    router.replace(`/pipeline?tab=${next}`, { scroll: false });
  }

  const load = () => {
    setLoading(true);
    Promise.all([
      fetch("/api/review").then((r) => r.json()),
      fetch("/api/applications").then((r) => r.json()),
    ])
      .then(([j, a]) => {
        setJobs(Array.isArray(j) ? j : []);
        setApps(Array.isArray(a) ? a : []);
      })
      .catch(() => setError("Could not load pipeline data."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  // Review helpers
  const withDraft = useMemo(() => jobs.filter((j) => j.drafts.length > 0), [jobs]);
  const selectable = withDraft.filter((j) => {
    const d = j.drafts[0];
    const alreadyDone = d && j.applications.some((a) => a.draftId === d.id && (a.channel === "gmail_send" || a.channel === "gmail_draft"));
    const aiBusy = !!j.aiProgress || ["extracting", "analyzing", "generating"].includes(j.status);
    return d?.recipient && d?.subject && validationOf(j)?.ok !== false && !alreadyDone && !aiBusy;
  });
  const allSelected = selectable.length > 0 && selectable.every((j) => selected.has(j.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulkDraft() {
    if (!selected.size) return;
    setBusy(true);
    setReport({ tone: "info", message: "Creating Gmail drafts…" });
    const res = await fetch("/api/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobIds: [...selected] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setReport({ tone: "danger", message: `Could not create drafts: ${data.error ?? res.status}` });
      setBusy(false);
      return;
    }
    const ok = (data.results ?? []).filter((r: { ok: boolean }) => r.ok).length;
    const failed = (data.results ?? []).filter((r: { ok: boolean }) => !r.ok);
    setReport({
      tone: failed.length ? "warn" : "success",
      message: `Created ${ok}/${selected.size} Gmail drafts.${failed.length ? ` Skipped: ${failed.map((f: { error?: string }) => f.error).join("; ")}` : ""}`,
    });
    setSelected(new Set());
    setBusy(false);
    setConfirmBulk(false);
    load();
  }

  async function sendOne(job: ReviewJob) {
    const v = validationOf(job);
    if (v && !v.ok && !confirmUnsupported) return;
    setBusy(true);
    const r = await fetch(`/api/jobs/${job.id}/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "send", confirmUnsupported: Boolean(v && !v.ok) }),
    });
    const d = await r.json().catch(() => ({}));
    setReport(r.ok ? { tone: "success", message: `Sent to ${job.drafts[0]?.recipient}.` } : { tone: "danger", message: `Send failed: ${d.error ?? r.status}` });
    setBusy(false);
    setConfirmSendJob(null);
    setConfirmUnsupported(false);
    load();
  }

  // Applications helpers
  const patchRow = (id: string, fn: (a: AppRow) => AppRow) => setApps((prev) => prev.map((a) => (a.id === id ? fn(a) : a)));
  const setRow = (id: string, patch: { saving?: boolean; savedAt?: string; error?: string }) =>
    setRowState((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  async function setAppStatus(app: AppRow, status: string) {
    const prevStatus = app.status;
    patchRow(app.id, (a) => ({ ...a, status }));
    setRow(app.id, { saving: true, error: undefined });
    try {
      const r = await fetch(`/api/applications/${app.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
      setRow(app.id, { saving: false, savedAt: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) });
    } catch (e) {
      patchRow(app.id, (a) => ({ ...a, status: prevStatus }));
      setRow(app.id, { saving: false, error: e instanceof Error ? e.message : "Save failed — reverted." });
    }
  }

  async function syncReplies() {
    setSyncing(true);
    setSyncMsg("Scanning Gmail inbox for replies…");
    const r = await fetch("/api/gmail/sync-replies", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setSyncMsg(
      r.ok
        ? `Scanned ${d.scanned} inbox messages against ${d.checked} sent application(s). ${d.matched?.length ? `Detected ${d.matched.length} possible repl${d.matched.length === 1 ? "y" : "ies"}.` : "No replies detected yet."}`
        : `Reply sync failed: ${d.error ?? r.status}`,
    );
    setSyncing(false);
    load();
  }

  async function addFollowUp(appId: string, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const dueDate = String(fd.get("dueDate") ?? "");
    if (!dueDate) return;
    setRow(appId, { saving: true, error: undefined });
    try {
      const r = await fetch(`/api/applications/${appId}/followups`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dueDate, note: String(fd.get("note") ?? "") || undefined }),
      });
      const fu = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(fu.error ?? `HTTP ${r.status}`);
      patchRow(appId, (a) => ({ ...a, followUps: [...(a.followUps ?? []), fu] }));
      form.reset();
      setRow(appId, { saving: false, savedAt: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) });
    } catch (err) {
      setRow(appId, { saving: false, error: err instanceof Error ? err.message : "Could not add follow-up." });
    }
  }

  async function toggleFollowUp(app: AppRow, fu: { id: string; done: boolean }, done: boolean) {
    patchRow(app.id, (a) => ({ ...a, followUps: (a.followUps ?? []).map((x) => (x.id === fu.id ? { ...x, done } : x)) }));
    try {
      const r = await fetch(`/api/followups/${fu.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ done }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
    } catch {
      patchRow(app.id, (a) => ({ ...a, followUps: (a.followUps ?? []).map((x) => (x.id === fu.id ? { ...x, done: fu.done } : x)) }));
      setRow(app.id, { error: "Follow-up update failed — reverted." });
    }
  }

  async function addNote(appId: string, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get("note") ?? "").trim();
    if (!text) return;
    setRow(appId, { saving: true, error: undefined });
    try {
      const r = await fetch(`/api/applications/${appId}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const note = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(note.error ?? `HTTP ${r.status}`);
      patchRow(appId, (a) => ({ ...a, notes: [...(a.notes ?? []), note] }));
      form.reset();
      setRow(appId, { saving: false, savedAt: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) });
    } catch (err) {
      setRow(appId, { saving: false, error: err instanceof Error ? err.message : "Could not add note." });
    }
  }

  const shownApps = appFilter === "all" ? apps : apps.filter((a) => a.status === appFilter);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, apps.filter((a) => a.status === s).length]));

  const stats = useMemo(() => {
    const sent = apps.filter((a) => a.channel === "gmail_send" || ["sent", "replied", "interview", "rejected"].includes(a.status));
    const responded = apps.filter((a) => a.status === "replied" || a.status === "interview");
    const interviews = apps.filter((a) => a.status === "interview");
    const followUps = apps.flatMap((a) => (a.followUps ?? []).map((f) => ({ ...f, jobTitle: a.job.title, company: a.job.company, jobId: a.job.id })));
    const overdue = followUps.filter((f) => !f.done && new Date(f.dueDate).getTime() < Date.now());
    const upcoming = followUps.filter((f) => !f.done).sort((x, y) => +new Date(x.dueDate) - +new Date(y.dueDate)).slice(0, 5);
    const byCompany = new Map<string, { sent: number; interviews: number }>();
    for (const a of sent) {
      const name = a.job.company ?? "(Unknown company)";
      const row = byCompany.get(name) ?? { sent: 0, interviews: 0 };
      row.sent++;
      if (a.status === "interview") row.interviews++;
      byCompany.set(name, row);
    }
    return {
      sentCount: sent.length,
      responseRate: sent.length ? Math.round((responded.length / sent.length) * 100) : 0,
      interviewCount: interviews.length,
      overdue,
      upcoming,
      byCompany: [...byCompany.entries()].sort((a, b) => b[1].sent - a[1].sent),
      funnel: {
        captured: jobs.length,
        drafted: jobs.filter((j) => j.drafts.length > 0).length,
        gmail_draft: jobs.filter((j) => j.applications.some((a) => a.channel === "gmail_draft")).length,
        sent: sent.length,
        replied: responded.length,
        interview: interviews.length,
      },
    };
  }, [apps, jobs]);

  return (
    <main className="page-enter">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Pipeline</h1>
          <p className="page-subtitle">Review drafts, track sent applications, and check your search progress.</p>
        </div>
        <div className="page-header-actions">
          <SegmentedControl
            label="Pipeline view"
            value={tab}
            onChange={switchTab}
            options={[
              { value: "review", label: `To Review (${withDraft.length})` },
              { value: "applications", label: `Applications (${apps.length})` },
              { value: "insights", label: "Insights" },
            ]}
          />
        </div>
      </div>

      {error && <div className="mb-16"><Notice tone="danger">{error}</Notice></div>}
      {report && <div className="mb-16"><Notice tone={report.tone}>{report.message}</Notice></div>}

      {loading ? (
        <div className="panel"><div className="panel-body stack">
          <Skeleton className="skeleton-line" style={{ width: "65%" }} />
          <Skeleton className="skeleton-line" style={{ width: "85%" }} />
          <Skeleton className="skeleton-line" style={{ width: "55%" }} />
        </div></div>
      ) : tab === "review" ? (
        <div className="panel">
          <div className="panel-header review-header">
            <label className="review-select-all">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((j) => j.id)))}
              />
              <span>Select all ready ({selectable.length})</span>
            </label>
            <Button disabled={busy || selected.size === 0} onClick={() => setConfirmBulk(true)}>
              Create Gmail drafts ({selected.size})
            </Button>
          </div>
          {withDraft.length === 0 ? (
            <div className="panel-body">
              <EmptyState
                title="No drafts to review"
                text="Generate a draft from any job page and it will appear here."
                action={<Link href="/jobs" className="btn btn-primary">Go to jobs</Link>}
              />
            </div>
          ) : (
            <ul className="list">
              {withDraft.map((j) => {
                const d = j.drafts[0];
                const v = validationOf(j);
                const isSelectable = !!d?.recipient && !!d?.subject && v?.ok !== false && !j.applications.some((a) => a.draftId === d.id && (a.channel === "gmail_send" || a.channel === "gmail_draft"));
                const alreadySent = !!d && j.applications.some((a) => a.channel === "gmail_send" && a.draftId === d.id);
                return (
                  <li key={j.id}>
                    <div className={`list-row review-row${v && !v.ok ? " list-row-attention" : ""}`}>
                      <label className="review-check">
                        <input
                          type="checkbox"
                          disabled={!isSelectable}
                          checked={selected.has(j.id)}
                          onChange={() => toggle(j.id)}
                          aria-label={`Select ${j.title ?? "job"}`}
                        />
                      </label>
                      <div className="list-row-main">
                        <div className="row-title">
                          <Link href={`/jobs/${j.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                            {j.title ?? "Untitled"}{j.company ? ` — ${j.company}` : ""}
                          </Link>
                        </div>
                        <div className="row-sub">{d?.subject ?? "(No draft subject)"}{d?.recipient ? ` → ${d.recipient}` : " · No recipient"}</div>
                        <div className="row-meta">
                          {j.fit?.score != null && <span className="meta">Fit {j.fit.score}{j.fit.priority ? ` · ${j.fit.priority}` : ""}</span>}
                          {d && <span className="meta">Draft v{d.version}</span>}
                          {v ? (v.ok ? <StatusPill status="draft_ready" /> : <StatusPill status="needs_attention" />) : null}
                          <StatusPill status={j.status} />
                        </div>
                      </div>
                      <div className="row-actions">
                        <Link className="btn btn-secondary btn-sm" href={`/jobs/${j.id}`}>Open</Link>
                        {d && (alreadySent ? (
                          <StatusPill status="sent" />
                        ) : (
                          <Button
                            size="sm"
                            disabled={busy || !!j.aiProgress || ["extracting", "analyzing", "generating"].includes(j.status)}
                            onClick={() => { setConfirmSendJob(j); setConfirmUnsupported(false); }}
                          >
                            Send
                          </Button>
                        ))}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : tab === "applications" ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Sent &amp; drafted applications</h2>
              <p className="meta" style={{ marginTop: 4 }}>
                {apps.length} total · {stats.sentCount} sent · {stats.responseRate}% response rate · {stats.overdue.length} overdue follow-ups
              </p>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <Button variant="secondary" size="sm" loading={syncing} onClick={syncReplies}>
                  {syncing ? "Scanning…" : "Sync Gmail replies"}
                </Button>
                {syncMsg && <span className="meta">{syncMsg}</span>}
              </div>
            </div>
            <div className="field" style={{ minWidth: 190 }}>
              <label className="field-label" htmlFor="app-filter">Filter status</label>
              <select id="app-filter" className="input" value={appFilter} onChange={(e) => setAppFilter(e.target.value)}>
                <option value="all">All statuses ({apps.length})</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")} ({counts[s]})</option>)}
              </select>
            </div>
          </div>
          {apps.length > 0 && (
            <div style={{ display: "flex", height: 6, overflow: "hidden", background: "var(--bg-subtle)" }} aria-label="Pipeline distribution">
              {STATUSES.filter((s) => counts[s] > 0).map((s, i) => (
                <div
                  key={s}
                  title={`${s.replace("_", " ")}: ${counts[s]}`}
                  style={{
                    width: `${(counts[s] / apps.length) * 100}%`,
                    background: ["var(--ink-faint)", "var(--info)", "var(--accent)", "#4CA87E", "var(--danger)", "var(--border-strong)"][i % 6],
                  }}
                />
              ))}
            </div>
          )}
          <div className="panel-body" style={{ padding: shownApps.length === 0 ? 22 : 0 }}>
            {shownApps.length === 0 ? (
              <EmptyState
                title="No applications yet"
                text={appFilter === "all" ? "Create a Gmail draft or copy-pack from any job to track it here." : `No applications with status “${appFilter.replace("_", " ")}”.`}
                action={appFilter !== "all" ? <Button variant="secondary" onClick={() => setAppFilter("all")}>Show all</Button> : <Link href="/jobs" className="btn btn-primary">Go to jobs</Link>}
              />
            ) : (
              <ul className="list">
                {shownApps.map((a) => {
                  const rs = rowState[a.id] ?? {};
                  const editorOpen = openEditors.has(a.id);
                  const overdue = (a.followUps ?? []).filter((f) => !f.done && new Date(f.dueDate).getTime() < Date.now()).length;
                  const channelLabel = a.channel === "gmail_send" ? "Gmail sent" : a.channel === "gmail_draft" ? "Gmail draft" : "Portal (copy-pack)";
                  return (
                    <li key={a.id}>
                      <div className="list-row">
                        <div className="list-row-main">
                          <div className="row-title">
                            <Link href={`/jobs/${a.job.id}`}>{a.job.title ?? "Untitled role"}{a.job.company ? ` — ${a.job.company}` : ""}</Link>
                          </div>
                          <div className="row-sub">{a.draft?.subject ?? "(no subject)"} → {a.draft?.recipient ?? "no recipient"}</div>
                          <div className="row-meta">
                            <span className="badge badge-muted">{channelLabel}</span>
                            <span className="meta">{a.sentAt ? `Sent ${formatDate(a.sentAt)}` : `Created ${formatDate(a.createdAt)}`}</span>
                          </div>
                        </div>
                        <div className="app-status">
                          <label className="sr-only" htmlFor={`status-${a.id}`}>Application status</label>
                          <select
                            id={`status-${a.id}`}
                            className="input"
                            style={{ width: 170 }}
                            value={a.status}
                            disabled={rs.saving}
                            onChange={(e) => setAppStatus(a, e.target.value)}
                          >
                            {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                          </select>
                          <span className="app-feedback" aria-live="polite">
                            {rs.saving ? <span className="meta">Saving…</span> : rs.error ? <span className="app-error">{rs.error}</span> : rs.savedAt ? <span className="app-saved">Saved {rs.savedAt}</span> : null}
                          </span>
                        </div>
                      </div>

                      <div className="app-tools" style={{ paddingLeft: 18, paddingRight: 18 }}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={editorOpen}
                          onClick={() => setOpenEditors((prev) => { const n = new Set(prev); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
                        >
                          {editorOpen ? "Hide notes & follow-ups" : "Follow-ups & notes"}
                          {overdue ? ` (${overdue} overdue)` : (a.followUps?.length || a.notes?.length) ? ` (${(a.followUps?.length ?? 0) + (a.notes?.length ?? 0)})` : ""}
                        </Button>
                      </div>

                      {editorOpen && (
                        <div className="app-editor" style={{ paddingLeft: 18, paddingRight: 18 }}>
                          {(a.followUps ?? []).map((f) => {
                            const isOverdue = !f.done && new Date(f.dueDate).getTime() < Date.now();
                            return (
                              <label key={f.id} className={`app-followup${f.done ? " is-done" : ""}${isOverdue ? " is-overdue" : ""}`}>
                                <input type="checkbox" checked={f.done} onChange={(e) => toggleFollowUp(a, f, e.target.checked)} />
                                <span>Follow up by <strong>{new Date(f.dueDate).toLocaleDateString()}</strong>{f.note ? ` — ${f.note}` : ""}</span>
                                {isOverdue && <span className="badge badge-bad">Overdue</span>}
                              </label>
                            );
                          })}
                          <form onSubmit={(e) => addFollowUp(a.id, e)} className="app-form">
                            <input className="input" type="date" name="dueDate" required style={{ width: 170 }} aria-label="Follow-up due date" />
                            <input className="input" name="note" placeholder="Follow-up note (optional)" style={{ flex: 1, minWidth: 160 }} aria-label="Follow-up note" />
                            <Button variant="secondary" size="sm" type="submit" disabled={rs.saving}>Add follow-up</Button>
                          </form>
                          {(a.notes ?? []).map((n) => (
                            <p key={n.id} className="app-note"><span>{n.body}</span><span className="meta">{new Date(n.createdAt).toLocaleDateString()}</span></p>
                          ))}
                          <form onSubmit={(e) => addNote(a.id, e)} className="app-form">
                            <input className="input" name="note" placeholder="Add a note about this application…" style={{ flex: 1 }} aria-label="Add note" />
                            <Button variant="ghost" size="sm" type="submit" disabled={rs.saving}>Add note</Button>
                          </form>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          {stats.overdue.length > 0 && (
            <Notice tone="warn" title="Follow-ups need attention">
              You have {stats.overdue.length} overdue follow-up{stats.overdue.length === 1 ? "" : "s"}. Switch to the Applications tab to update them.
            </Notice>
          )}
          <div className="stats-grid">
            <div className="panel stat-card"><div className="panel-body"><div className="stat-label">Jobs captured</div><div className="stat-value tabular">{stats.funnel.captured}</div></div></div>
            <div className="panel stat-card"><div className="panel-body"><div className="stat-label">Applications sent</div><div className="stat-value tabular">{stats.sentCount}</div></div></div>
            <div className="panel stat-card"><div className="panel-body"><div className="stat-label">Response rate</div><div className="stat-value tabular">{stats.responseRate}%</div></div></div>
            <div className="panel stat-card"><div className="panel-body"><div className="stat-label">Interviews</div><div className="stat-value tabular">{stats.interviewCount}</div></div></div>
          </div>

          <div className="panel">
            <div className="panel-header"><h2 className="section-title">Conversion funnel</h2></div>
            <div className="panel-body">
              <div className="funnel-list">
                {FUNNEL.map((f) => {
                  const n = stats.funnel[f.key];
                  const pct = stats.funnel.captured ? Math.round((n / stats.funnel.captured) * 100) : 0;
                  return (
                    <div key={f.key} className="funnel-row">
                      <div className="funnel-label">{f.label}</div>
                      <div className="funnel-track" aria-hidden="true"><span className="funnel-fill" style={{ width: `${pct}%`, minWidth: n ? 4 : 0 }} /></div>
                      <div className="funnel-value tabular">{n}</div>
                      <div className="funnel-pct tabular">{pct}%</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="insight-grid">
            <div className="panel">
              <div className="panel-header"><h2 className="section-title">Upcoming follow-ups</h2></div>
              <div className="panel-body">
                {stats.upcoming.length === 0 ? <p className="meta">No pending follow-ups.</p> : (
                  <ul className="simple-list">
                    {stats.upcoming.map((f) => (
                      <li key={f.id} className="simple-list-item">
                        <div>
                          <Link href={`/jobs/${f.jobId}`} className="simple-list-title">{f.jobTitle ?? "Job"}{f.company ? ` — ${f.company}` : ""}</Link>
                          <div className="simple-list-meta">{f.note || "Follow up"} · due {new Date(f.dueDate).toLocaleDateString()}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="panel">
              <div className="panel-header"><h2 className="section-title">By company</h2></div>
              <div className="panel-body">
                {stats.byCompany.length === 0 ? <p className="meta">No sent applications yet.</p> : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead><tr><th>Company</th><th>Sent</th><th>Interviews</th></tr></thead>
                      <tbody>{stats.byCompany.map(([name, row]) => <tr key={name}><td>{name}</td><td className="tabular">{row.sent}</td><td className="tabular">{row.interviews}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <Dialog
        open={confirmBulk}
        title="Create Gmail drafts?"
        onClose={() => setConfirmBulk(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmBulk(false)}>Cancel</Button>
            <Button loading={busy} onClick={bulkDraft}>Create {selected.size} draft{selected.size === 1 ? "" : "s"}</Button>
          </>
        }
      >
        <p>This creates Gmail drafts for {selected.size} selected application{selected.size === 1 ? "" : "s"}. It does <strong>not</strong> send them.</p>
      </Dialog>

      <Dialog
        open={!!confirmSendJob}
        title="Send this application?"
        onClose={() => { setConfirmSendJob(null); setConfirmUnsupported(false); }}
        actions={
          <>
            <Button variant="secondary" onClick={() => { setConfirmSendJob(null); setConfirmUnsupported(false); }}>Cancel</Button>
            <Button loading={busy} disabled={!!(confirmSendJob && validationOf(confirmSendJob) && !validationOf(confirmSendJob)?.ok && !confirmUnsupported)} onClick={() => confirmSendJob && sendOne(confirmSendJob)}>
              Send now
            </Button>
          </>
        }
      >
        {confirmSendJob && (
          <div className="stack-sm">
            <p><strong>To:</strong> {confirmSendJob.drafts[0]?.recipient || "No recipient"}</p>
            <p><strong>Subject:</strong> {confirmSendJob.drafts[0]?.subject || "(No subject)"}</p>
            {validationOf(confirmSendJob) && !validationOf(confirmSendJob)?.ok && (
              <label style={{ fontSize: 14 }}>
                <input type="checkbox" checked={confirmUnsupported} onChange={(e) => setConfirmUnsupported(e.target.checked)} /> I reviewed the flagged claims and want to send anyway.
              </label>
            )}
            <p className="meta">This sends through Gmail and cannot be undone.</p>
          </div>
        )}
      </Dialog>
    </main>
  );
}

export default function PipelinePage() {
  return (
    <Suspense fallback={<main className="page-enter"><Skeleton className="skeleton-title" /></main>}>
      <PipelineInner />
    </Suspense>
  );
}
