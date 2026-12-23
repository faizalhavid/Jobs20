"use client";
import React, { useEffect, useState } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "md" | "sm";

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className = "",
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  const classes = ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", className].filter(Boolean).join(" ");
  return (
    <button className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; tone: string; pulse?: boolean }> = {
    captured: { label: "Captured", tone: "neutral" },
    extracting: { label: "Extracting", tone: "info", pulse: true },
    extracted: { label: "Extracted", tone: "success" },
    analyzing: { label: "Analyzing", tone: "info", pulse: true },
    generating: { label: "Generating", tone: "info", pulse: true },
    needs_attention: { label: "Needs attention", tone: "warn" },
    duplicate_review: { label: "Duplicate review", tone: "warn" },
    draft_ready: { label: "Draft ready", tone: "success" },
    draft_created: { label: "Draft created", tone: "success" },
    sent: { label: "Sent", tone: "success" },
    replied: { label: "Replied", tone: "success" },
    interview: { label: "Interview", tone: "success" },
    rejected: { label: "Rejected", tone: "danger" },
    archived: { label: "Archived", tone: "neutral" },
  };
  const s = map[status] || { label: status.replace(/_/g, " "), tone: "neutral" as const };
  return (
    <span className={`pill pill-${s.tone}${s.pulse ? " pill-pulse" : ""}`} aria-label={`Status: ${s.label}`}>
      <span className="pill-dot" aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className}`.trim()}>
      <label className="field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <p className="field-hint">{hint}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: "info" | "warn" | "danger" | "success";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`notice notice-${tone} ${className}`.trim()} role={tone === "danger" ? "alert" : "status"}>
      <div>
        {title && <div className="notice-title">{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-title">{title}</div>
      <p className="empty-text">{text}</p>
      {action && <div className="empty-actions">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`skeleton ${className}`.trim()} style={style} aria-hidden="true" />;
}

/** Default loading patterns (jobs-page style, app-wide): header lines + panel of shimmer rows. */
export function PageHeaderSkeleton() {
  return (
    <div className="stack" style={{ gap: 10, marginBottom: 20 }} aria-hidden="true">
      <Skeleton className="skeleton-title" style={{ width: "42%" }} />
      <Skeleton className="skeleton-line" style={{ width: "65%" }} />
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  const widths = ["60%", "85%", "72%", "92%", "66%"];
  return (
    <div className="panel"><div className="panel-body stack" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="skeleton-line" style={{ width: widths[i % widths.length] }} />)}
    </div></div>
  );
}

export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 14 }} aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="panel"><div className="panel-body stack" style={{ gap: 10 }}>
          <Skeleton className="skeleton-line" style={{ width: "70%" }} />
          <Skeleton className="skeleton-line" style={{ width: "90%" }} />
          <Skeleton className="skeleton-line" style={{ width: "50%" }} />
        </div></div>
      ))}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="stack" style={{ gap: 20 }} aria-label="Loading">
      <Skeleton className="skeleton-title" style={{ width: "45%" }} />
      <Skeleton className="skeleton-block" style={{ height: 140 }} />
      <Skeleton className="skeleton-block" style={{ height: 200 }} />
    </div>
  );
}

export interface AiProgressInfo { flow: string; stageIndex: number; stages: string[]; label: string; startedAt: number }

/** Special AI-process loading status: live stage checklist + animated bar + elapsed timer.
 *  Stages come from the server pipeline (lib/ai/progress.ts); elapsed hints after 20s that
 *  local models are slow and the page can be left — work continues in the background. */
export function AiProgressView({ progress }: { progress: AiProgressInfo }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - progress.startedAt) / 1000));
  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const pct = Math.round(((progress.stageIndex + 0.5) / progress.stages.length) * 100);
  return (
    <div className="panel ai-progress mb-16" role="status" aria-live="polite" aria-label={`${progress.label}, stage ${progress.stageIndex + 1} of ${progress.stages.length}: ${progress.stages[progress.stageIndex]}`}>
      <div className="panel-body">
        <div className="ai-progress-head">
          <span className="ai-pulse-dot" aria-hidden="true" />
          <strong>{progress.label}…</strong>
          <span className="mono tabular ai-elapsed">{mm}:{ss}</span>
        </div>
        <div className="ai-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${progress.label} progress`}>
          <div className="ai-bar-fill" style={{ width: `${pct}%` }} />
        </div>
        <ol className="ai-stages">
          {progress.stages.map((s, i) => (
            <li key={s} className={i < progress.stageIndex ? "is-done" : i === progress.stageIndex ? "is-current" : "is-pending"}>
              {i < progress.stageIndex
                ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                : <span className="ai-stage-dot" aria-hidden="true" />}
              <span>{s}{i === progress.stageIndex ? "…" : ""}</span>
            </li>
          ))}
        </ol>
        <p className="meta ai-hint">{elapsed >= 20 ? "Local AI can take a minute or two — you can leave this page; the work continues in the background and will be here when you return." : "This page updates automatically as each step finishes."}</p>
      </div>
    </div>
  );
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function shortDate(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}


export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input ${props.className ?? ""}`.trim()} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`textarea ${props.className ?? ""}`.trim()} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`input ${props.className ?? ""}`.trim()} />;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          className={`segmented-btn${value === opt.value ? " is-active" : ""}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({
  open,
  title,
  children,
  actions,
  onClose,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose}>
      <div className="dialog-header dialog-header-row">
        <h2 className="section-title">{title}</h2>
        <button type="button" className="dialog-close" onClick={onClose} aria-label="Close dialog">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
        </button>
      </div>
      <div className="dialog-body">{children}</div>
      {actions && <div className="dialog-actions">{actions}</div>}
    </dialog>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Button type="button" variant="secondary" size="sm" onClick={copy}>
      {copied ? "Copied" : label}
    </Button>
  );
}
