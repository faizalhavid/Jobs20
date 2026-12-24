import Link from "next/link";
import { db, getSingletonUser } from "@/lib/db";
import { StatusPill } from "./components/ui";

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export const dynamic = "force-dynamic";

type FunnelRow = { label: string; count: number; hint?: string };

export default async function OverviewPage() {
  const user = await getSingletonUser();

  const [
    profile,
    cvCount,
    jobStatusGroups,
    fitAgg,
    appStatusGroups,
    recentJobs,
    upcomingFollowUps,
    warmupCount,
  ] = await Promise.all([
    db.candidateProfile.findUnique({
      where: { userId: user.id },
      select: { fullName: true, headline: true, summary: true, _count: { select: { skills: true, experience: true } } },
    }),
    db.cvDocument.count({ where: { userId: user.id } }),
    db.job.groupBy({
      by: ["status"],
      where: { userId: user.id },
      _count: { _all: true },
    }),
    db.fitAnalysis.aggregate({
      where: { job: { userId: user.id }, score: { not: null } },
      _avg: { score: true },
      _count: { score: true },
    }),
    db.application.groupBy({
      by: ["status"],
      where: { job: { userId: user.id } },
      _count: { _all: true },
    }),
    db.job.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        title: true,
        company: true,
        status: true,
        createdAt: true,
        fit: { select: { score: true } },
      },
    }),
    db.followUp.findMany({
      where: { done: false, application: { job: { userId: user.id } } },
      orderBy: { dueDate: "asc" },
      take: 5,
      select: {
        id: true,
        dueDate: true,
        note: true,
        application: {
          select: {
            job: { select: { id: true, title: true, company: true } },
          },
        },
      },
    }),
    db.warmupAttempt.count({ where: { userId: user.id } }),
  ]);

  const jobByStatus = new Map<string, number>();
  let totalJobs = 0;
  for (const row of jobStatusGroups) {
    jobByStatus.set(row.status, row._count._all);
    totalJobs += row._count._all;
  }

  const appByStatus = new Map<string, number>();
  for (const row of appStatusGroups) {
    appByStatus.set(row.status, row._count._all);
  }

  const sentCount = appByStatus.get("sent") ?? 0;
  const repliedCount = appByStatus.get("replied") ?? 0;
  const interviewCount = appByStatus.get("interview") ?? 0;
  const rejectedCount = appByStatus.get("rejected") ?? 0;
  const appDraftCount = appByStatus.get("draft_created") ?? 0;

  // Applied includes any submitted application (sent / replied / interview / rejected)
  const totalAppliedFromApps = sentCount + repliedCount + interviewCount + rejectedCount;
  const totalAppliedFallback = jobByStatus.get("sent") ?? 0;
  const totalApplied = Math.max(totalAppliedFromApps, totalAppliedFallback);

  const responded = repliedCount + interviewCount;
  const responseRate = totalApplied > 0 ? Math.round((responded / totalApplied) * 100) : 0;
  const interviewRate = totalApplied > 0 ? Math.round((interviewCount / totalApplied) * 100) : 0;

  const avgFit = fitAgg._avg.score != null ? Math.round(fitAgg._avg.score) : null;
  const analyzedCount = fitAgg._count.score;

  const needsAttention = (jobByStatus.get("needs_attention") ?? 0) + (jobByStatus.get("duplicate_review") ?? 0);
  const activePipeline =
    (jobByStatus.get("captured") ?? 0) +
    (jobByStatus.get("extracted") ?? 0) +
    (jobByStatus.get("draft_ready") ?? 0) +
    (jobByStatus.get("draft_created") ?? 0) +
    needsAttention;

  const funnelBase = Math.max(totalJobs, totalApplied, 1);
  const funnelRows: FunnelRow[] = [
    { label: "Captured", count: totalJobs },
    { label: "Extracted", count: (jobByStatus.get("extracted") ?? 0) + (jobByStatus.get("draft_ready") ?? 0) + (jobByStatus.get("draft_created") ?? 0) + totalAppliedFallback },
    { label: "Draft ready", count: (jobByStatus.get("draft_ready") ?? 0) + (jobByStatus.get("draft_created") ?? 0) + appDraftCount },
    { label: "Applied / Sent", count: totalApplied },
    { label: "Replied", count: repliedCount },
    { label: "Interview", count: interviewCount },
    { label: "Rejected", count: rejectedCount },
  ];

  const profileChecks = [
    Boolean(profile?.fullName),
    Boolean(profile?.headline),
    Boolean(profile?.summary),
    (profile?._count.skills ?? 0) > 0,
    cvCount > 0,
  ];
  const profilePct = Math.round((profileChecks.filter(Boolean).length / profileChecks.length) * 100);
  const firstName = profile?.fullName?.trim().split(/\s+/)[0] || null;
  const now = new Date();

  return (
    <main className="page-enter stack" style={{ gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div className="page-header-main">
          <h1 className="page-title">{firstName ? `Welcome back, ${firstName}` : "Job search overview"}</h1>
          <p className="page-subtitle">
            Track your applications, response rate, fit score, and next actions in one place.
          </p>
        </div>
        <div className="page-header-actions btn-row">
          <Link href="/jobs" className="btn btn-primary">Capture job</Link>
          <Link href="/pipeline" className="btn btn-secondary">Open pipeline</Link>
        </div>
      </div>

      <section className="stats-grid" aria-label="Key metrics">
        <div className="panel stat-card">
          <div className="panel-body">
            <div className="stat-label">Total applied</div>
            <div className="stat-value">{totalApplied}</div>
            <div className="stat-hint">{totalJobs} total jobs captured</div>
          </div>
        </div>
        <div className="panel stat-card">
          <div className="panel-body">
            <div className="stat-label">Response rate</div>
            <div className="stat-value">{totalApplied > 0 ? `${responseRate}%` : "—"}</div>
            <div className="stat-hint">
              {responded} replied / interview · {totalApplied > 0 ? `${interviewRate}% interview` : "no sent apps yet"}
            </div>
          </div>
        </div>
        <div className="panel stat-card">
          <div className="panel-body">
            <div className="stat-label">Avg. fit score</div>
            <div className="stat-value">{avgFit != null ? `${avgFit}` : "—"}</div>
            <div className="stat-hint">
              {analyzedCount > 0 ? `Out of 100 across ${analyzedCount} job${analyzedCount === 1 ? "" : "s"}` : "Analyze a job to score fit"}
            </div>
          </div>
        </div>
        <div className="panel stat-card">
          <div className="panel-body">
            <div className="stat-label">Active pipeline</div>
            <div className="stat-value">{activePipeline}</div>
            <div className={`stat-hint${needsAttention > 0 ? " stat-alert" : ""}`}>
              {needsAttention > 0 ? `${needsAttention} needs attention` : "All caught up"}
            </div>
          </div>
        </div>
      </section>

      <section className="insight-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Application funnel</h2>
              <p className="meta" style={{ marginTop: 4 }}>Progress across every stage of your job hunt.</p>
            </div>
            <Link href="/pipeline" className="btn btn-ghost btn-sm">Details</Link>
          </div>
          <div className="panel-body">
            <div className="funnel-list">
              {funnelRows.map((row) => {
                const pct = totalJobs > 0 || totalApplied > 0 ? Math.min(100, Math.round((row.count / funnelBase) * 100)) : 0;
                return (
                  <div className="funnel-row" key={row.label}>
                    <span className="funnel-label">{row.label}</span>
                    <div className="funnel-track" aria-hidden="true">
                      <span className="funnel-fill" style={{ width: `${row.count > 0 ? Math.max(4, pct) : 0}%` }} />
                    </div>
                    <span className="funnel-value">{row.count}</span>
                    <span className="funnel-pct">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Recent jobs</h2>
              <p className="meta" style={{ marginTop: 4 }}>Latest captured roles and fit status.</p>
            </div>
            <Link href="/jobs" className="btn btn-ghost btn-sm">View all</Link>
          </div>
          <div className="panel-body">
            {recentJobs.length === 0 ? (
              <div className="empty-state" style={{ padding: "24px 16px" }}>
                <p className="empty-title">No jobs captured yet</p>
                <p className="muted small mt-8">Paste a posting or upload a screenshot to get started.</p>
                <Link href="/jobs" className="btn btn-primary btn-sm mt-16">Capture first job</Link>
              </div>
            ) : (
              <ul className="simple-list">
                {recentJobs.map((j) => (
                  <li className="simple-list-item" key={j.id} style={{ alignItems: "center" }}>
                    <div style={{ minWidth: 0 }}>
                      <Link href={`/jobs/${j.id}`} className="simple-list-title" style={{ display: "block" }}>
                        {j.title ?? "Untitled job"}
                      </Link>
                      <div className="simple-list-meta">
                        {j.company ?? "Company pending"} · {formatDate(j.createdAt)}
                        {j.fit?.score != null ? ` · Fit ${j.fit.score}/100` : ""}
                      </div>
                    </div>
                    <StatusPill status={j.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="insight-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Upcoming follow-ups</h2>
              <p className="meta" style={{ marginTop: 4 }}>Scheduled reminders for sent applications.</p>
            </div>
          </div>
          <div className="panel-body">
            {upcomingFollowUps.length === 0 ? (
              <p className="muted small">No pending follow-ups. Add reminders inside your applications to stay on top of replies.</p>
            ) : (
              <ul className="simple-list">
                {upcomingFollowUps.map((f) => {
                  const overdue = f.dueDate.getTime() < now.getTime();
                  return (
                    <li className="simple-list-item" key={f.id}>
                      <div style={{ minWidth: 0 }}>
                        <Link href={`/jobs/${f.application.job.id}`} className="simple-list-title">
                          {f.application.job.title ?? "Untitled job"}
                        </Link>
                        <div className="simple-list-meta">
                          {f.application.job.company ?? "Company"}
                          {f.note ? ` · ${f.note}` : ""}
                        </div>
                      </div>
                      <span className={`pill ${overdue ? "pill-danger" : "pill-neutral"}`} style={{ flexShrink: 0 }}>
                        {overdue ? "Overdue · " : ""}{formatDate(f.dueDate)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Readiness &amp; shortcuts</h2>
              <p className="meta" style={{ marginTop: 4 }}>Keep your profile complete for sharper smart templates.</p>
            </div>
          </div>
          <div className="panel-body stack" style={{ gap: 14 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                <span className="muted">Profile completeness</span>
                <strong>{profilePct}%</strong>
              </div>
              <div className="funnel-track" aria-hidden="true">
                <span className="funnel-fill" style={{ width: `${profilePct}%` }} />
              </div>
              <p className="meta" style={{ marginTop: 6 }}>
                {cvCount} CV{cvCount === 1 ? "" : "s"} uploaded · {profile?._count.skills ?? 0} skills · {warmupCount} warmup attempt{warmupCount === 1 ? "" : "s"}
              </p>
            </div>
            <div className="btn-row">
              {profilePct < 100 && <Link href="/welcome" className="btn btn-secondary btn-sm">Run Quickstart</Link>}
              <Link href="/profile" className="btn btn-secondary btn-sm">Edit profile &amp; CVs</Link>
              <Link href="/warmup" className="btn btn-ghost btn-sm">Practice warmup</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
