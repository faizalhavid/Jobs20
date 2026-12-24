"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AiProgressView, Button, Dialog, EmptyState, Field, Notice, SegmentedControl, Skeleton, TextInput } from "../components/ui";

type Profile = {
  fullName?: string | null;
  headline?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  links?: string | null;
  summary?: string | null;
  skills?: { name: string }[];
  experience?: { title: string; company: string }[];
};

type Cv = { id: string; fileName: string; category: string | null; tags: string | null; isDefault: boolean; createdAt: string };
type ScalarKey = "fullName" | "headline" | "email" | "phone" | "location" | "links";
type ProfileTab = "profile" | "cvs";

function isPdf(name: string) {
  return name.toLowerCase().endsWith(".pdf");
}

function ProfileInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialTab = params.get("tab") === "cvs" ? "cvs" : "profile";
  const [tab, setTab] = useState<ProfileTab>(initialTab);

  // Profile state
  const [p, setP] = useState<Profile>({});
  const [skillsText, setSkillsText] = useState("");
  const [expText, setExpText] = useState("");
  const [status, setStatus] = useState<{ tone: "idle" | "loading" | "success" | "error"; message: string }>({ tone: "idle", message: "" });
  const [expDetails, setExpDetails] = useState<Record<string, { startDate?: string | null; endDate?: string | null; description?: string | null; skills?: string | null }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importingCv, setImportingCv] = useState(false);
  const [importStartedAt, setImportStartedAt] = useState(0);

  // CVs state
  const [cvs, setCvs] = useState<Cv[]>([]);
  const [cvsLoading, setCvsLoading] = useState(true);
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState("");
  const [cvStatus, setCvStatus] = useState<{ tone: "idle" | "success" | "error" | "loading"; message: string }>({ tone: "idle", message: "" });
  const [uploading, setUploading] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; fileName: string } | null>(null);
  const [editTarget, setEditTarget] = useState<{ id: string; fileName: string; category: string; tags: string } | null>(null);

  useEffect(() => {
    const t = params.get("tab");
    if (t === "cvs" || t === "profile") setTab(t);
  }, [params]);

  function switchTab(next: ProfileTab) {
    setTab(next);
    router.replace(`/profile?tab=${next}`, { scroll: false });
  }

  const loadCvs = () =>
    fetch("/api/cvs")
      .then((r) => r.json())
      .then((d) => setCvs(Array.isArray(d) ? d : []))
      .catch(() => setCvStatus({ tone: "error", message: "Could not load CVs." }))
      .finally(() => setCvsLoading(false));

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => r.json())
      .then((d: Profile) => {
        setP(d ?? {});
        setSkillsText((d?.skills ?? []).map((s) => s.name).join(", "));
        setExpText((d?.experience ?? []).map((e) => `${e.title} @ ${e.company}`).join("\n"));
      })
      .catch(() => setStatus({ tone: "error", message: "Could not load your profile." }))
      .finally(() => setLoading(false));
    loadCvs();
  }, []);

  const setField = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setP((prev) => ({ ...prev, [k]: e.target.value }));

  async function importFromCv(file: File) {
    setImportingCv(true);
    setImportStartedAt(Date.now());
    setStatus({ tone: "loading", message: "Extracting profile from CV…" });
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/profile/import-cv", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setImportingCv(false);
      return setStatus({ tone: "error", message: `Import failed: ${data.error ?? res.status}` });
    }
    setP((prev) => ({
      ...prev,
      fullName: data.fullName ?? prev.fullName,
      headline: data.headline ?? prev.headline,
      email: data.email ?? prev.email,
      phone: data.phone ?? prev.phone,
      location: data.location ?? prev.location,
      links: data.links ?? prev.links,
      summary: data.summary ?? prev.summary,
    }));
    if (Array.isArray(data.skills) && data.skills.length) setSkillsText(data.skills.map((s: { name: string }) => s.name).join(", "));
    if (Array.isArray(data.experience) && data.experience.length) {
      setExpText(data.experience.map((e: { title: string; company: string }) => `${e.title} @ ${e.company}`).join("\n"));
      setExpDetails(
        Object.fromEntries(
          data.experience.map((e: { title: string; company: string; startDate?: string | null; endDate?: string | null; description?: string | null; skills?: string | null }) => [
            `${e.title} @ ${e.company}`,
            { startDate: e.startDate ?? null, endDate: e.endDate ?? null, description: e.description ?? null, skills: e.skills ?? null },
          ]),
        ),
      );
    }
    setImportingCv(false);
    setStatus({ tone: "success", message: "Imported from CV — review below, then click Save profile." });
  }

  async function saveProfile() {
    setSaving(true);
    setStatus({ tone: "loading", message: "Saving profile…" });
    try {
      const body = {
        fullName: p.fullName,
        headline: p.headline,
        email: p.email,
        phone: p.phone,
        location: p.location,
        links: p.links,
        summary: p.summary,
        skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
        experience: expText.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
          const [title, ...rest] = l.split("@").map((s) => s.trim());
          return { title: title || "Role", company: rest.join("@").trim() || "Company", ...(expDetails[l] ?? {}) };
        }),
      };
      const res = await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error("save failed");
      setStatus({ tone: "success", message: "Profile saved. AI drafts use these facts as the source of truth." });
    } catch {
      setStatus({ tone: "error", message: "Save failed. Try again." });
    } finally {
      setSaving(false);
    }
  }

  async function uploadCv(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = (form.elements.namedItem("file") as HTMLInputElement).files?.[0];
    if (!file) {
      setCvStatus({ tone: "error", message: "Choose a file to upload." });
      return;
    }
    setUploading(true);
    setCvStatus({ tone: "loading", message: "Uploading…" });
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", category);
    fd.append("tags", tags);
    try {
      const res = await fetch("/api/cvs", { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Upload failed");
      setCvStatus({ tone: "success", message: `Uploaded ${body.fileName || file.name}.` });
      form.reset();
      setCategory("");
      setTags("");
      await loadCvs();
    } catch (err: unknown) {
      setCvStatus({ tone: "error", message: `Upload failed: ${err instanceof Error ? err.message : "unknown error"}` });
    } finally {
      setUploading(false);
    }
  }

  async function patchCv(id: string, data: object) {
    await fetch(`/api/cvs/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    await loadCvs();
  }

  async function saveCvEdit() {
    if (!editTarget) return;
    await patchCv(editTarget.id, { category: editTarget.category.trim() || null, tags: editTarget.tags.trim() || null });
    setCvStatus({ tone: "success", message: `Updated ${editTarget.fileName}.` });
    setEditTarget(null);
  }

  async function confirmDeleteCv() {
    if (!deleteTarget) return;
    await fetch(`/api/cvs/${deleteTarget.id}`, { method: "DELETE" });
    setCvStatus({ tone: "success", message: `Deleted ${deleteTarget.fileName}.` });
    if (previewId === deleteTarget.id) setPreviewId(null);
    setDeleteTarget(null);
    await loadCvs();
  }

  const input = (k: ScalarKey, props?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input id={k} className="input" value={(p[k] as string) ?? ""} onChange={setField(k)} {...props} />
  );

  return (
    <main className="page-enter page-narrow">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Profile &amp; CVs</h1>
          <p className="page-subtitle">Your verified career facts and CV documents. AI never claims anything outside this profile.</p>
        </div>
        <div className="page-header-actions" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Link href="/welcome" className="btn btn-secondary btn-sm">Quickstart</Link>
          <SegmentedControl
            label="Profile section"
            value={tab}
            onChange={switchTab}
            options={[
              { value: "profile", label: "Profile" },
              { value: "cvs", label: `CVs (${cvs.length})` },
            ]}
          />
        </div>
      </div>

      {tab === "profile" ? (
        <div className="stack">
          {importingCv && (
            <AiProgressView
              progress={{
                flow: "profile-import",
                stageIndex: 1,
                stages: ["Reading CV", "AI extraction", "Preparing form"],
                label: "Extracting your profile from CV",
                startedAt: importStartedAt || Date.now(),
              }}
            />
          )}

          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Auto-fill from CV</h2>
                <p className="meta" style={{ marginTop: 4 }}>Upload a PDF or DOCX CV to prefill your profile. Nothing saves until you click Save.</p>
              </div>
            </div>
            <div className="panel-body">
              <Field label="CV file" htmlFor="cv-import" hint="PDF or DOCX with a text layer.">
                <input id="cv-import" className="file-input" type="file" accept=".pdf,.docx" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFromCv(f); }} />
              </Field>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2 className="section-title">Basics &amp; Experience</h2>
            </div>
            <div className="panel-body">
              {loading ? (
                <div className="stack">
                  <Skeleton className="skeleton-line" style={{ width: "40%" }} />
                  <Skeleton className="skeleton-line" />
                  <Skeleton className="skeleton-line" style={{ width: "70%" }} />
                </div>
              ) : (
                <div className="stack">
                  <div className="field-row">
                    <Field label="Full name" htmlFor="fullName">{input("fullName", { placeholder: "Your name", autoComplete: "name" })}</Field>
                    <Field label="Headline" htmlFor="headline">{input("headline", { placeholder: "Backend Engineer — Node/TypeScript" })}</Field>
                  </div>
                  <div className="field-row">
                    <Field label="Email" htmlFor="email">{input("email", { type: "email", placeholder: "you@example.com", autoComplete: "email" })}</Field>
                    <Field label="Phone" htmlFor="phone">{input("phone", { type: "tel", placeholder: "+62…", autoComplete: "tel" })}</Field>
                  </div>
                  <div className="field-row">
                    <Field label="Location" htmlFor="location">{input("location", { placeholder: "City, Country" })}</Field>
                    <Field label="Links" htmlFor="links" hint="Website, LinkedIn, or GitHub.">{input("links", { placeholder: "https://linkedin.com/in/…" })}</Field>
                  </div>
                  <Field label="Professional summary" htmlFor="summary">
                    <textarea id="summary" className="textarea" rows={4} value={p.summary ?? ""} onChange={setField("summary")} placeholder="A few sentences about what you do." />
                  </Field>
                  <Field label="Skills" htmlFor="skills" hint="Comma-separated.">
                    <textarea id="skills" className="textarea" rows={3} value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="TypeScript, Node.js, PostgreSQL, React" />
                  </Field>
                  <Field label="Experience" htmlFor="experience" hint="One role per line, formatted as “Title @ Company”.">
                    <textarea id="experience" className="textarea textarea-mono" rows={5} value={expText} onChange={(e) => setExpText(e.target.value)} placeholder={"Backend Engineer @ Acme\nFrontend Developer @ Studio"} />
                  </Field>
                </div>
              )}
            </div>
            <div className="panel-footer">
              <div className="form-actions" style={{ marginTop: 0 }}>
                <Button onClick={saveProfile} loading={saving} disabled={loading}>{saving ? "Saving…" : "Save profile"}</Button>
                <span className={`status-line ${status.tone === "success" ? "is-success" : status.tone === "error" ? "is-error" : ""}`} aria-live="polite">
                  {status.message}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="section-title">Upload a CV</h2>
                <p className="meta" style={{ marginTop: 4 }}>PDF, DOC, or DOCX. Set a default for Gmail attachments.</p>
              </div>
            </div>
            <div className="panel-body">
              <form onSubmit={uploadCv} className="stack">
                <Field label="File" htmlFor="cv-file">
                  <input id="cv-file" className="file-input" type="file" name="file" accept=".pdf,.doc,.docx" required />
                </Field>
                <div className="field-row">
                  <Field label="Category" htmlFor="cv-category" hint="Optional, e.g. Backend">
                    <input id="cv-category" className="input" placeholder="Backend" value={category} onChange={(e) => setCategory(e.target.value)} />
                  </Field>
                  <Field label="Tags" htmlFor="cv-tags" hint="Optional, comma-separated">
                    <input id="cv-tags" className="input" placeholder="node, typescript, api" value={tags} onChange={(e) => setTags(e.target.value)} />
                  </Field>
                </div>
                <div className="form-actions" style={{ marginTop: 4 }}>
                  <Button type="submit" loading={uploading}>{uploading ? "Uploading…" : "Upload CV"}</Button>
                  <span className={`status-line ${cvStatus.tone === "success" ? "is-success" : cvStatus.tone === "error" ? "is-error" : ""}`} aria-live="polite">
                    {cvStatus.message}
                  </span>
                </div>
              </form>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <h2 className="section-title">Your CVs ({cvs.length})</h2>
            </div>
            {cvsLoading ? (
              <div className="panel-body stack">
                <Skeleton className="skeleton-line" />
                <Skeleton className="skeleton-line" style={{ width: "75%" }} />
              </div>
            ) : cvs.length === 0 ? (
              <div className="panel-body">
                <EmptyState title="No CVs yet" text="Upload a CV above to attach it to applications." />
              </div>
            ) : (
              <ul className="list">
                {cvs.map((cv) => {
                  const open = previewId === cv.id;
                  const pdf = isPdf(cv.fileName);
                  return (
                    <li key={cv.id} className="cv-row">
                      <div className="list-row" style={{ borderBottom: open ? "1px solid var(--border)" : undefined }}>
                        <div className="list-row-main">
                          <div className="row-title" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span>{cv.fileName}</span>
                            {cv.isDefault && <span className="badge-default">Default</span>}
                          </div>
                          <div className="row-sub">{[cv.category, cv.tags].filter(Boolean).join(" · ") || "No category or tags"}</div>
                        </div>
                        <div className="row-actions">
                          <Button variant="secondary" size="sm" onClick={() => setPreviewId(open ? null : cv.id)}>
                            {open ? "Hide preview" : "Preview"}
                          </Button>
                          <a className="btn btn-ghost btn-sm" href={`/api/cvs/${cv.id}/file`}>Download</a>
                          {!cv.isDefault && <Button variant="ghost" size="sm" onClick={() => patchCv(cv.id, { isDefault: true })}>Set default</Button>}
                          <Button variant="ghost" size="sm" onClick={() => setEditTarget({ id: cv.id, fileName: cv.fileName, category: cv.category ?? "", tags: cv.tags ?? "" })}>Edit</Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget({ id: cv.id, fileName: cv.fileName })}>Delete</Button>
                        </div>
                      </div>
                      {open && (
                        <div className="cv-preview">
                          {pdf ? (
                            <object data={`/api/cvs/${cv.id}/file?inline=1`} type="application/pdf" className="preview-pdf">
                              <p className="meta">Preview unavailable. <a href={`/api/cvs/${cv.id}/file?inline=1`} target="_blank" rel="noreferrer">Open PDF</a></p>
                            </object>
                          ) : (
                            <p className="meta">Preview is available for PDF files. <a href={`/api/cvs/${cv.id}/file`}>Download file</a>.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      <Dialog
        open={editTarget !== null}
        title={`Edit ${editTarget?.fileName ?? "CV"}`}
        onClose={() => setEditTarget(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={saveCvEdit}>Save changes</Button>
          </>
        }
      >
        {editTarget && (
          <div className="stack">
            <Field label="Category" htmlFor="edit-cv-category">
              <TextInput
                id="edit-cv-category"
                value={editTarget.category}
                onChange={(e) => setEditTarget({ ...editTarget, category: e.target.value })}
                placeholder="Backend"
              />
            </Field>
            <Field label="Tags" htmlFor="edit-cv-tags" hint="Comma-separated">
              <TextInput
                id="edit-cv-tags"
                value={editTarget.tags}
                onChange={(e) => setEditTarget({ ...editTarget, tags: e.target.value })}
                placeholder="node, typescript, api"
              />
            </Field>
          </div>
        )}
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        title="Delete this CV?"
        onClose={() => setDeleteTarget(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDeleteCv}>Delete</Button>
          </>
        }
      >
        <p className="meta">Delete {deleteTarget?.fileName}? This removes the file permanently.</p>
      </Dialog>
    </main>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<main className="page-enter page-narrow"><Skeleton className="skeleton-title" /></main>}>
      <ProfileInner />
    </Suspense>
  );
}
