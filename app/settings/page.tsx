"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button, Dialog, Field, Notice, Select, Skeleton, TextInput } from "../components/ui";

type GmailState = { connected: boolean; email: string | null; source: string | null; connectedAt?: string };
type ProviderInfo = { id: string; configured: boolean; defaultModel: string };
type EffectiveEntry = { provider: string | null; model: string | null; configured: boolean; error?: string };
type SettingsData = {
  aiRouting: Record<string, { provider?: string; model?: string }>;
  monthlyBudgetUsd: number | null;
  providers: ProviderInfo[];
  effective: Record<string, EffectiveEntry>;
};

const CAPABILITIES = [
  { key: "extract", label: "Text Extraction" },
  { key: "vision", label: "Image / PDF Vision" },
  { key: "fit", label: "Fit Analysis" },
  { key: "generate", label: "Draft Generation" },
  { key: "validate", label: "Claim Validation" },
] as const;

function SettingsInner() {
  const params = useSearchParams();
  const gmailQuery = params.get("gmail");
  const gmailReason = params.get("reason");

  const [gmail, setGmail] = useState<GmailState | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [gmailMsg, setGmailMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(() => {
    if (gmailQuery === "connected") return { tone: "success", text: "Gmail connected successfully." };
    if (gmailQuery === "error") return { tone: "danger", text: `Gmail connection failed (${gmailReason ?? "unknown"}).` };
    return null;
  });

  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [routing, setRouting] = useState<Record<string, { provider?: string; model?: string }>>({});
  const [savingAi, setSavingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ tone: "idle" | "success" | "error"; message: string }>({ tone: "idle", message: "" });

  const loadAll = () => {
    fetch("/api/gmail").then((r) => r.json()).then(setGmail).catch(() => {});
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d: SettingsData) => {
        setSettings(d);
        setRouting(d.aiRouting ?? {});
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  async function connectGmail() {
    setGmailBusy(true);
    try {
      const res = await fetch("/api/gmail", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error ?? "Could not start Gmail OAuth");
      window.location.href = data.url;
    } catch (e) {
      setGmailMsg({ tone: "danger", text: e instanceof Error ? e.message : "Gmail OAuth failed." });
      setGmailBusy(false);
    }
  }

  async function disconnectGmail() {
    setGmailBusy(true);
    try {
      await fetch("/api/gmail", { method: "DELETE" });
      setConfirmDisconnect(false);
      setGmailMsg({ tone: "info", text: "Gmail disconnected." });
      loadAll();
    } finally {
      setGmailBusy(false);
    }
  }

  async function saveAiRouting() {
    setSavingAi(true);
    setAiStatus({ tone: "idle", message: "" });
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ aiRouting: routing }),
      });
      if (!res.ok) throw new Error("Save failed");
      setAiStatus({ tone: "success", message: "AI routing saved." });
      loadAll();
    } catch {
      setAiStatus({ tone: "error", message: "Could not save AI routing." });
    } finally {
      setSavingAi(false);
    }
  }

  return (
    <main className="page-enter page-narrow">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Gmail connection, Cloud AI routing, workspace backup, and secondary tools.</p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="section-title">Gmail</h2>
            <p className="meta" style={{ marginTop: 4 }}>Used to create drafts, send approved applications, and sync replies.</p>
          </div>
          {gmail ? (
            <span className={`pill ${gmail.connected ? "pill-success" : "pill-neutral"}`}>
              <span className="pill-dot" aria-hidden="true" />
              {gmail.connected ? "Connected" : "Not connected"}
            </span>
          ) : (
            <Skeleton className="skeleton-line" style={{ width: 90, height: 22 }} />
          )}
        </div>
        <div className="panel-body stack">
          {gmailMsg && <Notice tone={gmailMsg.tone}>{gmailMsg.text}</Notice>}
          <div className="fact-grid" style={{ borderTop: "1px solid var(--border)" }}>
            <div className="fact">
              <div className="fact-label">Scopes</div>
              <div className="fact-value">gmail.compose, gmail.send, gmail.readonly</div>
            </div>
            <div className="fact">
              <div className="fact-label">Send safety</div>
              <div className="fact-value">Never automatic — explicit click required</div>
            </div>
          </div>
          <div className="btn-row">
            <Button loading={gmailBusy} onClick={connectGmail}>
              {gmail?.connected ? "Reconnect Gmail" : "Connect Gmail"}
            </Button>
            {gmail?.connected && (
              <Button variant="ghost" disabled={gmailBusy} onClick={() => setConfirmDisconnect(true)}>
                Disconnect
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="section-title">Cloud AI Routing</h2>
            <p className="meta" style={{ marginTop: 4 }}>Cloud-first for fast Vercel execution. Effort is hard-capped at medium.</p>
          </div>
        </div>
        <div className="panel-body stack">
          {!settings ? (
            <Skeleton className="skeleton-block" />
          ) : (
            <>
              <div className="btn-row">
                {settings.providers.map((p) => (
                  <span key={p.id} className={`pill ${p.configured ? "pill-success" : "pill-neutral"}`}>
                    <span className="pill-dot" aria-hidden="true" />
                    {p.id} {p.configured ? `(${p.defaultModel})` : "(unconfigured)"}
                  </span>
                ))}
              </div>
              <div className="stack-sm">
                {CAPABILITIES.map(({ key, label }) => {
                  const val = routing[key] ?? {};
                  const eff = settings.effective[key];
                  return (
                    <div key={key} className="field-row" style={{ alignItems: "end" }}>
                      <Field label={label} htmlFor={`ai-prov-${key}`} hint={eff?.configured ? `Active: ${eff.provider} / ${eff.model}` : eff?.error}>
                        <Select
                          id={`ai-prov-${key}`}
                          value={val.provider ?? ""}
                          onChange={(e) => setRouting((prev) => ({ ...prev, [key]: { ...prev[key], provider: e.target.value || undefined } }))}
                        >
                          <option value="">Auto (Cloud-first default)</option>
                          {settings.providers.map((p) => (
                            <option key={p.id} value={p.id} disabled={!p.configured}>
                              {p.id}{!p.configured ? " (missing key)" : ""}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Model override" htmlFor={`ai-model-${key}`}>
                        <TextInput
                          id={`ai-model-${key}`}
                          value={val.model ?? ""}
                          onChange={(e) => setRouting((prev) => ({ ...prev, [key]: { ...prev[key], model: e.target.value || undefined } }))}
                          placeholder={eff?.model ?? "Default"}
                        />
                      </Field>
                    </div>
                  );
                })}
              </div>
              <div className="form-actions" style={{ marginTop: 4 }}>
                <Button onClick={saveAiRouting} loading={savingAi}>Save AI routing</Button>
                <Button variant="ghost" onClick={() => setRouting({})}>Reset to defaults</Button>
                {aiStatus.message && (
                  <span className={`status-line ${aiStatus.tone === "success" ? "is-success" : "is-error"}`}>{aiStatus.message}</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="section-title">Workspace Data &amp; Tools</h2>
            <p className="meta" style={{ marginTop: 4 }}>Backup your data or open secondary practice tools.</p>
          </div>
        </div>
        <div className="panel-body btn-row">
          <a className="btn btn-primary" href="/api/export" download>Download backup (JSON)</a>
          <Link className="btn btn-secondary" href="/warmup">Open HR Warmup Tests</Link>
        </div>
      </div>

      <Dialog
        open={confirmDisconnect}
        title="Disconnect Gmail?"
        onClose={() => setConfirmDisconnect(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmDisconnect(false)}>Cancel</Button>
            <Button variant="danger" loading={gmailBusy} onClick={disconnectGmail}>Disconnect</Button>
          </>
        }
      >
        <p>This removes the stored Gmail connection from Job20. You can reconnect at any time.</p>
      </Dialog>
    </main>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<main className="page-enter page-narrow"><Skeleton className="skeleton-title" /></main>}>
      <SettingsInner />
    </Suspense>
  );
}
