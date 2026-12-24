"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Field, Notice, Skeleton, TextInput } from "../components/ui";

type Step = 1 | 2 | 3;

type ProfileDraft = {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  links: string;
  summary: string;
  skillsText: string;
  expText: string;
};

const EMPTY_DRAFT: ProfileDraft = {
  fullName: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  links: "",
  summary: "",
  skillsText: "",
  expText: "",
};

const STEP_LABELS: Record<Step, string> = {
  1: "Upload CV",
  2: "Identity & summary",
  3: "Skills & experience",
};

export default function WelcomePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_DRAFT);
  const [expDetails, setExpDetails] = useState<
    Record<string, { startDate?: string | null; endDate?: string | null; description?: string | null; skills?: string | null }>
  >({});
  const [cvCount, setCvCount] = useState(0);
  const [uploadedCvName, setUploadedCvName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "info" | "success" | "warn" | "danger"; text: string } | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/profile").then((r) => r.json()).catch(() => ({})),
      fetch("/api/cvs").then((r) => r.json()).catch(() => []),
    ])
      .then(([p, cvs]) => {
        setDraft({
          fullName: p?.fullName ?? "",
          headline: p?.headline ?? "",
          email: p?.email ?? "",
          phone: p?.phone ?? "",
          location: p?.location ?? "",
          links: p?.links ?? "",
          summary: p?.summary ?? "",
          skillsText: Array.isArray(p?.skills) ? p.skills.map((s: { name: string }) => s.name).join(", ") : "",
          expText: Array.isArray(p?.experience)
            ? p.experience.map((e: { title: string; company: string }) => `${e.title} @ ${e.company}`).join("\n")
            : "",
        });
        setCvCount(Array.isArray(cvs) ? cvs.length : 0);
      })
      .finally(() => setLoading(false));
  }, []);

  const skillChips = useMemo(
    () => draft.skillsText.split(",").map((s) => s.trim()).filter(Boolean),
    [draft.skillsText],
  );

  const setField = (k: keyof ProfileDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((prev) => ({ ...prev, [k]: e.target.value }));

  async function handleCvUpload(file: File | undefined) {
    if (!file) return;
    setImporting(true);
    setNotice({ tone: "info", text: `Uploading ${file.name} and reading your profile…` });
    try {
      // 1. Save CV to library (so it's ready for applications right away)
      const saveFd = new FormData();
      saveFd.append("file", file);
      saveFd.append("category", "General");
      saveFd.append("tags", "");
      const saveRes = await fetch("/api/cvs", { method: "POST", body: saveFd });
      if (saveRes.ok) {
        const saved = await saveRes.json().catch(() => ({}));
        setUploadedCvName(saved.fileName || file.name);
        setCvCount((c) => c + 1);
      }

      // 2. Try auto-filling profile fields (non-blocking if AI isn't configured)
      const importFd = new FormData();
      importFd.append("file", file);
      const importRes = await fetch("/api/profile/import-cv", { method: "POST", body: importFd });
      const data = await importRes.json().catch(() => ({}));
      if (importRes.ok) {
        setDraft((prev) => ({
          fullName: data.fullName ?? prev.fullName,
          headline: data.headline ?? prev.headline,
          email: data.email ?? prev.email,
          phone: data.phone ?? prev.phone,
          location: data.location ?? prev.location,
          links: data.links ?? prev.links,
          summary: data.summary ?? prev.summary,
          skillsText: Array.isArray(data.skills) && data.skills.length
            ? data.skills.map((s: { name: string }) => s.name).join(", ")
            : prev.skillsText,
          expText: Array.isArray(data.experience) && data.experience.length
            ? data.experience.map((e: { title: string; company: string }) => `${e.title} @ ${e.company}`).join("\n")
            : prev.expText,
        }));
        if (Array.isArray(data.experience) && data.experience.length) {
          setExpDetails(
            Object.fromEntries(
              data.experience.map((e: { title: string; company: string; startDate?: string | null; endDate?: string | null; description?: string | null; skills?: string | null }) => [
                `${e.title} @ ${e.company}`,
                { startDate: e.startDate ?? null, endDate: e.endDate ?? null, description: e.description ?? null, skills: e.skills ?? null },
              ]),
            ),
          );
        }
        setNotice({ tone: "success", text: `Saved ${file.name} and prefilled your profile. Review and reshape it in the next steps.` });
        setStep(2);
      } else {
        setNotice({
          tone: "warn",
          text: `Saved ${file.name} to your CVs, but auto-fill wasn't available (${data.error ?? "fill manually"}). You can type your details next.`,
        });
      }
    } catch {
      setNotice({ tone: "danger", text: "Could not upload this CV. You can skip and fill your profile manually." });
    } finally {
      setImporting(false);
    }
  }

  async function finishSetup() {
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        fullName: draft.fullName.trim() || null,
        headline: draft.headline.trim() || null,
        email: draft.email.trim() || null,
        phone: draft.phone.trim() || null,
        location: draft.location.trim() || null,
        links: draft.links.trim() || null,
        summary: draft.summary.trim() || null,
        skills: skillChips.map((name) => ({ name })),
        experience: draft.expText
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const [title, ...rest] = l.split("@").map((s) => s.trim());
            return { title: title || "Role", company: rest.join("@").trim() || "Company", ...(expDetails[l] ?? {}) };
          }),
      };
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Save failed");
      router.push("/jobs");
      router.refresh();
    } catch {
      setNotice({ tone: "danger", text: "Could not save your profile. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  const pct = Math.round((step / 3) * 100);

  return (
    <main className="page-enter" style={{ maxWidth: 680, margin: "0 auto" }}>
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Welcome to Job20</h1>
          <p className="page-subtitle">
            Set up your CV, identity, summary, and skills once so Job20 can match jobs accurately and draft truthful applications.
          </p>
        </div>
        <Link href="/jobs" className="btn btn-ghost btn-sm">Skip for now</Link>
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
          <span className="meta">
            Step <strong className="tabular" style={{ color: "var(--ink)" }}>{step}</strong> of 3 · {STEP_LABELS[step]}
          </span>
          <span className="meta tabular">{pct}%</span>
        </div>
        <div className="session-progress" style={{ marginBottom: 0 }}>
          <div className="session-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {notice && (
        <div className="mb-16">
          <Notice tone={notice.tone}>{notice.text}</Notice>
        </div>
      )}

      {loading ? (
        <div className="panel">
          <div className="panel-body stack">
            <Skeleton className="skeleton-title" style={{ width: "45%" }} />
            <Skeleton className="skeleton-line" />
            <Skeleton className="skeleton-line" style={{ width: "75%" }} />
          </div>
        </div>
      ) : step === 1 ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Start with your CV</h2>
              <p className="meta" style={{ marginTop: 4 }}>
                Upload a PDF or DOCX CV to store it for applications and prefill your profile.
              </p>
            </div>
          </div>
          <div className="panel-body stack">
            <Field label="CV file (PDF or DOCX)" htmlFor="welcome-cv" hint="Optional — max 10 MB. You can also skip and enter your details manually.">
              <input
                id="welcome-cv"
                className="file-input"
                type="file"
                accept=".pdf,.docx"
                disabled={importing}
                onChange={(e) => void handleCvUpload(e.target.files?.[0])}
              />
            </Field>
            {(uploadedCvName || cvCount > 0) && (
              <p className="meta">
                {uploadedCvName ? `Uploaded: ${uploadedCvName}` : `${cvCount} CV${cvCount === 1 ? "" : "s"} already in your library.`}
              </p>
            )}
          </div>
          <div className="panel-footer">
            <div className="form-actions" style={{ marginTop: 0, justifyContent: "space-between", width: "100%" }}>
              <span className="meta">{importing ? "Reading CV…" : "Nothing is sent anywhere without your approval."}</span>
              <Button onClick={() => setStep(2)} loading={importing}>
                {uploadedCvName || cvCount > 0 ? "Continue" : "Skip & enter manually"}
              </Button>
            </div>
          </div>
        </div>
      ) : step === 2 ? (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Identity &amp; career voice</h2>
              <p className="meta" style={{ marginTop: 4 }}>
                Shape how you introduce yourself in job applications.
              </p>
            </div>
          </div>
          <div className="panel-body stack">
            <div className="field-row">
              <Field label="Full name" htmlFor="w-fullName">
                <TextInput id="w-fullName" value={draft.fullName} onChange={setField("fullName")} placeholder="Your full name" />
              </Field>
              <Field label="Headline" htmlFor="w-headline" hint="Role + specialization in one line.">
                <TextInput id="w-headline" value={draft.headline} onChange={setField("headline")} placeholder="Backend Engineer — Node/TypeScript" />
              </Field>
            </div>
            <div className="field-row">
              <Field label="Email" htmlFor="w-email">
                <TextInput id="w-email" type="email" value={draft.email} onChange={setField("email")} placeholder="you@example.com" />
              </Field>
              <Field label="Phone" htmlFor="w-phone">
                <TextInput id="w-phone" type="tel" value={draft.phone} onChange={setField("phone")} placeholder="+62..." />
              </Field>
            </div>
            <div className="field-row">
              <Field label="Location" htmlFor="w-location">
                <TextInput id="w-location" value={draft.location} onChange={setField("location")} placeholder="Jakarta, Indonesia" />
              </Field>
              <Field label="Links" htmlFor="w-links" hint="LinkedIn, GitHub, or portfolio.">
                <TextInput id="w-links" value={draft.links} onChange={setField("links")} placeholder="https://linkedin.com/in/..." />
              </Field>
            </div>
            <Field
              label="Summary, strengths & tone"
              htmlFor="w-summary"
              hint="Describe your background, working style, and what kind of role you want. Drafts mirror this voice."
            >
              <textarea
                id="w-summary"
                className="textarea"
                rows={4}
                value={draft.summary}
                onChange={setField("summary")}
                placeholder="Calm, ownership-driven engineer focused on reliable backend systems and clear communication..."
              />
            </Field>
          </div>
          <div className="panel-footer">
            <div className="form-actions" style={{ marginTop: 0, justifyContent: "space-between", width: "100%" }}>
              <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={() => setStep(3)}>Next: Skills &amp; experience</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="section-title">Skills &amp; experience</h2>
              <p className="meta" style={{ marginTop: 4 }}>
                Job20 matches postings against these real facts and never fabricates claims outside them.
              </p>
            </div>
          </div>
          <div className="panel-body stack">
            <Field label="Skills" htmlFor="w-skills" hint="Comma-separated.">
              <textarea
                id="w-skills"
                className="textarea"
                rows={3}
                value={draft.skillsText}
                onChange={setField("skillsText")}
                placeholder="TypeScript, Node.js, PostgreSQL, React, Docker"
              />
            </Field>
            {skillChips.length > 0 && (
              <ul className="chips" aria-label="Skill preview">
                {skillChips.map((s) => (
                  <li key={s} className="chip">{s}</li>
                ))}
              </ul>
            )}
            <Field label="Experience" htmlFor="w-exp" hint="One role per line, formatted as “Title @ Company”.">
              <textarea
                id="w-exp"
                className="textarea textarea-mono"
                rows={5}
                value={draft.expText}
                onChange={setField("expText")}
                placeholder={"Backend Engineer @ Acme\nSoftware Developer @ Studio"}
              />
            </Field>
          </div>
          <div className="panel-footer">
            <div className="form-actions" style={{ marginTop: 0, justifyContent: "space-between", width: "100%" }}>
              <Button variant="secondary" onClick={() => setStep(2)}>Back</Button>
              <Button onClick={finishSetup} loading={saving}>
                {saving ? "Saving…" : "Finish & go to Jobs"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
