"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button, Dialog, Field, Notice, Select, Skeleton, TextInput } from "../components/ui";

type GmailState = { connected: boolean; email: string | null; source: string | null; connectedAt?: string };
type ProviderInfo = { id: string; configured: boolean; defaultModel: string };
type EffectiveEntry = { provider: string | null; model: string | null; configured: boolean; error?: string };
type SettingsData = {
  aiRouting: Record<string, { provider?: string; model?: string }>;
  trainConsent?: "full" | "ocr_only" | null;
  monthlyBudgetUsd: number | null;
  providers: ProviderInfo[];
  modelSuggestions?: Record<string, string[]>;
  userKeys?: { hasGeminiKey: boolean; hasOpenaiKey: boolean; openaiBaseUrl: string; canEncrypt: boolean };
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
  const router = useRouter();
  const params = useSearchParams();
  const gmailQuery = params.get("gmail");
  const gmailReason = params.get("reason");

  const [sessionUser, setSessionUser] = useState<{ email?: string | null; name?: string | null } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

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
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [openaiKeyInput, setOpenaiKeyInput] = useState("");
  const [openaiBaseUrlInput, setOpenaiBaseUrlInput] = useState("");
  const [savingAi, setSavingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ tone: "idle" | "success" | "error"; message: string }>({ tone: "idle", message: "" });

  const loadAll = () => {
    authClient.getSession().then((r) => setSessionUser(r.data?.user ?? null)).catch(() => {});
    fetch("/api/gmail").then((r) => r.json()).then(setGmail).catch(() => {});
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d: SettingsData) => {
        setSettings(d);
        setRouting(d.aiRouting ?? {});
        setOpenaiBaseUrlInput(d.userKeys?.openaiBaseUrl ?? "");
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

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
      const apiKeysPayload =
        geminiKeyInput.trim() || openaiKeyInput.trim() || openaiBaseUrlInput !== (settings?.userKeys?.openaiBaseUrl ?? "")
          ? {
              ...(geminiKeyInput.trim() ? { geminiApiKey: geminiKeyInput.trim() } : {}),
              ...(openaiKeyInput.trim() ? { openaiApiKey: openaiKeyInput.trim() } : {}),
              openaiBaseUrl: openaiBaseUrlInput.trim(),
            }
          : undefined;
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ aiRouting: routing, ...(apiKeysPayload ? { apiKeys: apiKeysPayload } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      setGeminiKeyInput("");
      setOpenaiKeyInput("");
      setAiStatus({ tone: "success", message: "AI provider, model & key preferences saved." });
      loadAll();
    } catch (e) {
      setAiStatus({ tone: "error", message: e instanceof Error ? e.message : "Could not save AI preferences." });
    } finally {
      setSavingAi(false);
    }
  }

  async function clearUserKey(which: "gemini" | "openai") {
    setSavingAi(true);
    try {
      await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiKeys: which === "gemini" ? { clearGeminiKey: true } : { clearOpenaiKey: true },
        }),
      });
      setAiStatus({ tone: "success", message: `Removed saved ${which} key.` });
      loadAll();
    } finally {
      setSavingAi(false);
    }
  }

  const defaultEntry = routing.default ?? {};
  const defaultSuggestions = defaultEntry.provider
    ? settings?.modelSuggestions?.[defaultEntry.provider] ?? []
    : [];

  return (
    <main className="page-enter page-narrow">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Account, AI model selection, Gmail connection, and workspace backup.</p>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="section-title">Account</h2>
            <p className="meta" style={{ marginTop: 4 }}>
              {sessionUser?.email ? `Signed in as ${sessionUser.name ? `${sessionUser.name} (${sessionUser.email})` : sessionUser.email}` : "Neon Managed Better Auth session"}
            </p>
          </div>
          <Button variant="secondary" size="sm" loading={signingOut} onClick={signOut}>
            Sign out
          </Button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="section-title">AI Provider &amp; Model</h2>
            <p className="meta" style={{ marginTop: 4 }}>
              Choose one provider and model for all AI tasks — helpful if you only have Gemini, only OpenAI, or an OpenAI-compatible API.
            </p>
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
                    {p.id} {p.configured ? "ready" : "missing key"}
                  </span>
                ))}
              </div>

              <div className="field-row" style={{ alignItems: "end" }}>
                <Field label="Default provider (all AI usage)" htmlFor="ai-prov-default">
                  <Select
                    id="ai-prov-default"
                    value={defaultEntry.provider ?? ""}
                    onChange={(e) =>
                      setRouting((prev) => ({
                        ...prev,
                        default: { ...prev.default, provider: e.target.value || undefined },
                      }))
                    }
                  >
                    <option value="">Auto (pick any configured cloud provider)</option>
                    {settings.providers.map((p) => (
                      <option key={p.id} value={p.id} disabled={!p.configured}>
                        {p.id}{!p.configured ? " (missing key)" : ` — default: ${p.defaultModel}`}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Default model" htmlFor="ai-model-default" hint="Leave blank to use provider default.">
                  <TextInput
                    id="ai-model-default"
                    list="default-model-suggestions"
                    value={defaultEntry.model ?? ""}
                    onChange={(e) =>
                      setRouting((prev) => ({
                        ...prev,
                        default: { ...prev.default, model: e.target.value || undefined },
                      }))
                    }
                    placeholder={
                      defaultEntry.provider
                        ? settings.providers.find((p) => p.id === defaultEntry.provider)?.defaultModel ?? "Default"
                        : "Provider default"
                    }
                  />
                  <datalist id="default-model-suggestions">
                    {defaultSuggestions.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Field>
              </div>

              <details className="details-toggle">
                <summary>Your own API keys (BYOK — optional)</summary>
                <div className="details-body">
                  <div className="panel-body stack-sm">
                    <p className="meta">Keys are encrypted with AES-256-GCM and stored only for your account. Leave blank to use server defaults.</p>
                    {!settings.userKeys?.canEncrypt && (
                      <Notice tone="warn">TOKEN_ENCRYPTION_KEY is not configured on the server, so custom API keys cannot be saved yet.</Notice>
                    )}
                    <div className="field-row" style={{ alignItems: "end" }}>
                      <Field
                        label={`Gemini API key${settings.userKeys?.hasGeminiKey ? " (saved)" : ""}`}
                        htmlFor="byok-gemini"
                      >
                        <TextInput
                          id="byok-gemini"
                          type="password"
                          value={geminiKeyInput}
                          onChange={(e) => setGeminiKeyInput(e.target.value)}
                          placeholder={settings.userKeys?.hasGeminiKey ? "•••••••• (enter new key to replace)" : "AIza..."}
                        />
                      </Field>
                      {settings.userKeys?.hasGeminiKey && (
                        <div>
                          <Button type="button" variant="ghost" size="sm" onClick={() => clearUserKey("gemini")}>Remove Gemini key</Button>
                        </div>
                      )}
                    </div>
                    <div className="field-row" style={{ alignItems: "end" }}>
                      <Field
                        label={`OpenAI API key${settings.userKeys?.hasOpenaiKey ? " (saved)" : ""}`}
                        htmlFor="byok-openai"
                      >
                        <TextInput
                          id="byok-openai"
                          type="password"
                          value={openaiKeyInput}
                          onChange={(e) => setOpenaiKeyInput(e.target.value)}
                          placeholder={settings.userKeys?.hasOpenaiKey ? "•••••••• (enter new key to replace)" : "sk-..."}
                        />
                      </Field>
                      {settings.userKeys?.hasOpenaiKey && (
                        <div>
                          <Button type="button" variant="ghost" size="sm" onClick={() => clearUserKey("openai")}>Remove OpenAI key</Button>
                        </div>
                      )}
                    </div>
                    <Field
                      label="OpenAI-compatible Base URL (optional)"
                      htmlFor="byok-openai-url"
                      hint="For Groq (https://api.groq.com/openai/v1), OpenRouter (https://openrouter.ai/api/v1), etc."
                    >
                      <TextInput
                        id="byok-openai-url"
                        type="url"
                        value={openaiBaseUrlInput}
                        onChange={(e) => setOpenaiBaseUrlInput(e.target.value)}
                        placeholder="https://api.openai.com/v1"
                      />
                    </Field>
                  </div>
                </div>
              </details>

              <details className="details-toggle">
                <summary>Advanced: override model per task</summary>
                <div className="details-body">
                  <div className="panel-body stack-sm">
                    {CAPABILITIES.map(({ key, label }) => {
                      const val = routing[key] ?? {};
                      const eff = settings.effective[key];
                      const capSuggestions = val.provider ? settings.modelSuggestions?.[val.provider] ?? [] : [];
                      return (
                        <div key={key} className="field-row" style={{ alignItems: "end" }}>
                          <Field
                            label={label}
                            htmlFor={`ai-prov-${key}`}
                            hint={eff?.configured ? `Active: ${eff.provider} / ${eff.model}` : eff?.error}
                          >
                            <Select
                              id={`ai-prov-${key}`}
                              value={val.provider ?? ""}
                              onChange={(e) =>
                                setRouting((prev) => ({
                                  ...prev,
                                  [key]: { ...prev[key], provider: e.target.value || undefined },
                                }))
                              }
                            >
                              <option value="">Use default</option>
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
                              list={`model-suggestions-${key}`}
                              value={val.model ?? ""}
                              onChange={(e) =>
                                setRouting((prev) => ({
                                  ...prev,
                                  [key]: { ...prev[key], model: e.target.value || undefined },
                                }))
                              }
                              placeholder={eff?.model ?? "Default"}
                            />
                            <datalist id={`model-suggestions-${key}`}>
                              {capSuggestions.map((m) => (
                                <option key={m} value={m} />
                              ))}
                            </datalist>
                          </Field>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </details>

              <div className="form-actions" style={{ marginTop: 4 }}>
                <Button onClick={saveAiRouting} loading={savingAi}>Save AI preferences</Button>
                <Button variant="ghost" onClick={() => setRouting({})}>Reset to defaults</Button>
                {aiStatus.message && (
                  <span className={`status-line ${aiStatus.tone === "success" ? "is-success" : "is-error"}`}>
                    {aiStatus.message}
                  </span>
                )}
              </div>
            </>
          )}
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
            <h2 className="section-title">Workspace Data &amp; Tools</h2>
            <p className="meta" style={{ marginTop: 4 }}>Backup your data or open HR Warmup tests.</p>
          </div>
        </div>
        <div className="panel-body stack">
          <div className="field" style={{ maxWidth: 420 }}>
            <label className="field-label" htmlFor="train-consent">Persetujuan data training</label>
            <Select
              id="train-consent"
              value={settings?.trainConsent ?? "ocr_only"}
              onChange={async (e) => {
                const next = e.target.value as "full" | "ocr_only";
                await fetch("/api/settings", {
                  method: "PUT",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ trainConsent: next }),
                });
                loadAll();
              }}
            >
              <option value="ocr_only">Hanya OCR (jangan simpan diff draft email)</option>
              <option value="full">Setuju: OCR + perbandingan draft email</option>
            </Select>
          </div>
          <div className="btn-row">
            <a className="btn btn-primary" href="/api/export" download>Download backup (JSON)</a>
            <a className="btn btn-secondary" href="/api/export/training" download>Download training data (JSONL)</a>
            <Link className="btn btn-secondary" href="/warmup">Open HR Warmup Tests</Link>
          </div>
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
