"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, EmptyState, StatusPill, Skeleton, formatDate } from "../components/ui";

type Job = { id: string; company: string | null; title: string | null; sourceType: string; status: string; createdAt: string; aiProgress?: { label: string; stages: string[]; stageIndex: number } | null };
type CaptureMode = "text" | "url" | "file";
type JobFilter = "all" | "attention" | "drafted" | "applied" | "closed";
type CropRect = { x: number; y: number; w: number; h: number };
type DragState = { kind: "move" | "resize"; startX: number; startY: number; origin: CropRect };

function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)); }
function needsAttention(status: string) { return status === "needs_attention" || status === "duplicate_review"; }
function isDrafted(status: string) { return status === "draft_ready" || status === "draft_created"; }
function isApplied(status: string) { return status === "sent" || status === "applied"; }
function isClosed(status: string) { return status === "archived" || status === "rejected"; }
function matchesFilter(status: string, filter: JobFilter) {
  if (filter === "all") return true;
  if (filter === "attention") return needsAttention(status);
  if (filter === "drafted") return isDrafted(status);
  if (filter === "applied") return isApplied(status);
  if (filter === "closed") return isClosed(status);
  return true;
}
function nextStepLabel(status: string) {
  if (status === "needs_attention") return "Retry extraction";
  if (status === "duplicate_review") return "Review duplicate";
  if (status === "captured" || status === "extracting") return "Waiting for extraction";
  if (status === "extracted") return "Analyze fit";
  if (status === "draft_ready" || status === "draft_created") return "Review draft";
  if (status === "sent" || status === "applied") return "Applied";
  if (status === "archived") return "Closed";
  return "";
}

export default function JobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<{ tone: "idle" | "success" | "error" | "loading"; message: string }>({ tone: "idle", message: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<CaptureMode>("text");
  const [filePreview, setFilePreview] = useState<{ url: string; name: string; kind: "image" | "pdf" } | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [imgBox, setImgBox] = useState({ left: 0, top: 0, w: 0, h: 0, natW: 0, natH: 0 });
  const [croppedName, setCroppedName] = useState<string | null>(null);
  const [showCapture, setShowCapture] = useState(false);
  const [filter, setFilter] = useState<JobFilter>("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const hasLoadedRef = useRef(false);

  const load = (quiet = false) => {
    if (!quiet) setLoading(true);
    fetch("/api/jobs")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setJobs(list);
        if (!hasLoadedRef.current) {
          hasLoadedRef.current = true;
          if (list.length === 0) setShowCapture(true);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const hasInFlight = jobs.some((j) => ["extracting", "analyzing", "generating"].includes(j.status));
  useEffect(() => {
    if (!hasInFlight) return;
    const t = setInterval(() => load(true), 4000);
    return () => clearInterval(t);
  }, [hasInFlight]);

  useEffect(() => {
    return () => { if (filePreview?.url) URL.revokeObjectURL(filePreview.url); };
  }, [filePreview]);
  useEffect(() => {
    return () => { if (cropSrc) URL.revokeObjectURL(cropSrc); };
  }, [cropSrc]);

  function clearFile() {
    if (filePreview?.url) URL.revokeObjectURL(filePreview.url);
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setFilePreview(null);
    setSelectedFile(null);
    setCropSrc(null);
    setCropRect(null);
    setCroppedName(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function onFileChange(file: File | undefined) {
    if (filePreview?.url) URL.revokeObjectURL(filePreview.url);
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCroppedName(null);
    if (!file) { setFilePreview(null); setSelectedFile(null); setCropSrc(null); setCropRect(null); return; }
    const kind = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "image";
    const url = URL.createObjectURL(file);
    setSelectedFile(file);
    setFilePreview({ url, name: file.name, kind });
    if (kind === "image") {
      const cropUrl = URL.createObjectURL(file);
      setCropSrc(cropUrl);
      setCropRect(null);
    } else {
      setCropSrc(null);
      setCropRect(null);
    }
  }

  function syncImageBox() {
    const img = imgRef.current;
    if (!img) return;
    const w = img.clientWidth;
    const h = img.clientHeight;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    const left = img.offsetLeft;
    const top = img.offsetTop;
    setImgBox({ left, top, w, h, natW, natH });
    setCropRect((prev) => prev ?? (() => {
      const marginX = w * 0.06;
      const marginY = h * 0.06;
      return { x: marginX, y: marginY, w: Math.max(40, w - marginX * 2), h: Math.max(40, h - marginY * 2) };
    })());
  }

  function startDrag(kind: "move" | "resize", e: React.PointerEvent) {
    if (!cropRect) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { kind, startX: e.clientX, startY: e.clientY, origin: cropRect };
  }

  function onDrag(e: React.PointerEvent) {
    const drag = dragRef.current;
    if (!drag || !imgBox.w || !imgBox.h) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const minSize = 40;
    if (drag.kind === "move") {
      const x = clamp(drag.origin.x + dx, 0, imgBox.w - drag.origin.w);
      const y = clamp(drag.origin.y + dy, 0, imgBox.h - drag.origin.h);
      setCropRect({ ...drag.origin, x, y });
    } else {
      const w = clamp(drag.origin.w + dx, minSize, imgBox.w - drag.origin.x);
      const h = clamp(drag.origin.h + dy, minSize, imgBox.h - drag.origin.y);
      setCropRect({ ...drag.origin, w, h });
    }
  }

  function endDrag() { dragRef.current = null; }

  function nudgeCrop(key: string) {
    setCropRect((prev) => {
      if (!prev) return prev;
      const step = key.includes("Shift") ? 24 : 8;
      const minSize = 40;
      if (key === "ArrowLeft" || key === "Shift+ArrowLeft") return { ...prev, x: clamp(prev.x - step, 0, imgBox.w - prev.w) };
      if (key === "ArrowRight" || key === "Shift+ArrowRight") return { ...prev, x: clamp(prev.x + step, 0, imgBox.w - prev.w) };
      if (key === "ArrowUp" || key === "Shift+ArrowUp") return { ...prev, y: clamp(prev.y - step, 0, imgBox.h - prev.h) };
      if (key === "ArrowDown" || key === "Shift+ArrowDown") return { ...prev, y: clamp(prev.y + step, 0, imgBox.h - prev.h) };
      if (key === "+" || key === "=") return { ...prev, w: clamp(prev.w + step, minSize, imgBox.w - prev.x), h: clamp(prev.h + step, minSize, imgBox.h - prev.y) };
      if (key === "-" || key === "_") return { ...prev, w: clamp(prev.w - step, minSize, imgBox.w - prev.x), h: clamp(prev.h - step, minSize, imgBox.h - prev.y) };
      return prev;
    });
  }

  async function applyCrop() {
    if (!cropSrc || !cropRect || !imgBox.natW || !imgBox.natH || !imgBox.w || !imgBox.h) return;
    const img = imgRef.current;
    if (!img) return;
    const scaleX = imgBox.natW / imgBox.w;
    const scaleY = imgBox.natH / imgBox.h;
    const sx = Math.round(cropRect.x * scaleX);
    const sy = Math.round(cropRect.y * scaleY);
    const sw = Math.round(cropRect.w * scaleX);
    const sh = Math.round(cropRect.h * scaleY);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, sw);
    canvas.height = Math.max(1, sh);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) return;
    const base = (selectedFile?.name || "job-image").replace(/\.[^.]+$/, "");
    const croppedFile = new File([blob], `${base}-cropped.jpg`, { type: "image/jpeg" });
    if (filePreview?.url) URL.revokeObjectURL(filePreview.url);
    const url = URL.createObjectURL(croppedFile);
    setSelectedFile(croppedFile);
    setFilePreview({ url, name: croppedFile.name, kind: "image" });
    setCroppedName(croppedFile.name);
    setStatus({ tone: "success", message: "Crop applied. The cropped image will be uploaded." });
  }

  async function sendJson(body: object, label: string) {
    setBusy(label);
    setStatus({ tone: "loading", message: `Capturing ${label}…` });
    try {
      const res = await fetch("/api/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setStatus({ tone: "success", message: "Job captured and extracted." });
      if (label === "text" && textRef.current) textRef.current.value = "";
      if (label === "URL" && urlRef.current) urlRef.current.value = "";
      load(true);
    } catch (err: any) {
      setStatus({ tone: "error", message: `Could not capture ${label.toLowerCase()}: ${err?.message ?? "unknown error"}` });
    } finally {
      setBusy(null);
    }
  }

  async function uploadFile() {
    const file = selectedFile ?? fileRef.current?.files?.[0];
    if (!file) { setStatus({ tone: "error", message: "Choose an image or PDF first." }); return; }
    setBusy("file");
    setStatus({ tone: "loading", message: "Uploading file…" });
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch("/api/jobs", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setStatus({ tone: "success", message: "File uploaded and extracted." });
      clearFile();
      load(true);
    } catch (err: any) {
      setStatus({ tone: "error", message: `Upload failed: ${err?.message ?? "unknown error"}` });
    } finally {
      setBusy(null);
    }
  }

  const attentionCount = jobs.filter((j) => needsAttention(j.status)).length;
  const draftedCount = jobs.filter((j) => isDrafted(j.status)).length;
  const appliedCount = jobs.filter((j) => isApplied(j.status)).length;
  const closedCount = jobs.filter((j) => isClosed(j.status)).length;
  const sortedJobs = [...jobs].sort((a, b) => {
    const aa = needsAttention(a.status) ? 0 : 1;
    const bb = needsAttention(b.status) ? 0 : 1;
    if (aa !== bb) return aa - bb;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const visibleJobs = sortedJobs.filter((j) => matchesFilter(j.status, filter));

  return (
    <main className="page-enter">
      <div className="page-header">
        <div className="page-header-main">
          <h1 className="page-title">Jobs</h1>
          <p className="page-subtitle">Track captured roles and review the ones that need action.</p>
        </div>
        <div className="page-header-actions">
          <Button variant={showCapture ? "secondary" : "primary"} onClick={() => setShowCapture((v) => !v)}>
            {showCapture ? "Close capture" : "Add job"}
          </Button>
        </div>
      </div>

      {showCapture && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-header capture-header">
            <div>
              <h2 className="section-title">Capture a job</h2>
              <p className="meta" style={{ marginTop: 4 }}>Paste a description for the fastest result.</p>
            </div>
          </div>
          <div className="panel-body">
            <div className="segmented" role="radiogroup" aria-label="Capture method">
              {([
                { value: "text", label: "Paste text" },
                { value: "url", label: "URL" },
                { value: "file", label: "File" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={mode === opt.value}
                  className={`segmented-btn${mode === opt.value ? " is-active" : ""}`}
                  onClick={() => setMode(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {mode === "text" && (
              <form className="capture-form" onSubmit={(e) => { e.preventDefault(); const t = textRef.current?.value?.trim() ?? ""; if (t) sendJson({ text: t }, "text"); }}>
                <label className="capture-label" htmlFor="job-text">Job description</label>
                <textarea ref={textRef} id="job-text" name="text" className="textarea" rows={5} placeholder="Paste the job description here…" required />
                <div className="form-actions">
                  <Button type="submit" loading={busy === "text"}>{busy === "text" ? "Capturing…" : "Capture job"}</Button>
                  <span className="form-note">Fastest way to add a job.</span>
                </div>
              </form>
            )}

            {mode === "url" && (
              <form className="capture-form" onSubmit={(e) => { e.preventDefault(); const u = urlRef.current?.value?.trim() ?? ""; if (u) sendJson({ url: u }, "URL"); }}>
                <label className="capture-label" htmlFor="job-url">Job post URL</label>
                <p className="capture-hint">We’ll fetch the page and extract the posting. Some boards (LinkedIn, Glints, paid walls) block fetching — if extraction fails or looks empty, switch to <strong>Text</strong> and paste the description, or upload a screenshot/PDF under <strong>File</strong>.</p>
                <div className="inline-form">
                  <input ref={urlRef} id="job-url" name="url" type="url" className="input" placeholder="https://company.com/careers/role" required />
                  <Button type="submit" loading={busy === "URL"}>{busy === "URL" ? "Fetching…" : "Fetch job"}</Button>
                </div>
              </form>
            )}

            {mode === "file" && (
              <div className="capture-form">
                <label className="capture-label" htmlFor="job-file">Screenshot or PDF</label>
                <p className="capture-hint">For images, you can crop before uploading.</p>
                <div className="inline-form">
                  <input ref={fileRef} id="job-file" className="file-input" type="file" accept="image/*,.pdf" onChange={(e) => onFileChange(e.target.files?.[0])} />
                  <Button type="button" onClick={uploadFile} loading={busy === "file"}>{busy === "file" ? "Uploading…" : "Upload job"}</Button>
                </div>

                {filePreview?.kind === "image" && cropSrc && (
                  <div className="cropper">
                    <div className="cropper-stage" ref={stageRef} onPointerMove={onDrag} onPointerUp={endDrag} onPointerLeave={endDrag}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img ref={imgRef} src={cropSrc} alt="Crop preview" className="cropper-image" onLoad={syncImageBox} />
                      {cropRect && imgBox.w > 0 && (
                        <div
                          className="cropper-shade"
                          style={{ left: imgBox.left + cropRect.x, top: imgBox.top + cropRect.y, width: cropRect.w, height: cropRect.h }}
                          onPointerDown={(e) => startDrag("move", e)}
                          tabIndex={0}
                          role="group"
                          aria-label="Crop area. Use arrow keys to move, plus or minus to resize, Shift for larger steps."
                          onKeyDown={(e) => {
                            const key = e.shiftKey ? `Shift+${e.key}` : e.key;
                            if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","=","-","_","Shift+ArrowLeft","Shift+ArrowRight","Shift+ArrowUp","Shift+ArrowDown"].includes(key)) {
                              e.preventDefault();
                              nudgeCrop(key);
                            }
                          }}
                        >
                          <div className="cropper-grid" aria-hidden="true" />
                          <div className="cropper-handle" aria-hidden="true" onPointerDown={(e) => startDrag("resize", e)} />
                        </div>
                      )}
                    </div>
                    <div className="cropper-toolbar">
                      <p className="cropper-note">{croppedName ? `Using cropped image: ${croppedName}` : "Drag to move the crop. Drag the corner to resize. Keyboard: arrow keys move, +/- resize."}</p>
                      <div className="cropper-actions">
                        <Button type="button" variant="secondary" size="sm" onClick={() => { onFileChange(fileRef.current?.files?.[0]); setStatus({ tone: "idle", message: "" }); }}>Reset crop</Button>
                        <Button type="button" size="sm" onClick={applyCrop}>Apply crop</Button>
                      </div>
                    </div>
                  </div>
                )}

                {filePreview?.kind === "pdf" && (
                  <div className="file-preview">
                    <div className="file-preview-doc">
                      <div className="file-preview-doc-icon" aria-hidden="true">PDF</div>
                      <div className="file-preview-doc-meta">
                        <div className="file-preview-name">{filePreview.name}</div>
                        <div className="meta">Selected PDF — ready to upload</div>
                      </div>
                    </div>
                  </div>
                )}

                {filePreview?.kind === "image" && croppedName && (
                  <div className="file-preview" style={{ marginTop: 10 }}>
                    <img src={filePreview.url} alt={`Preview of ${filePreview.name}`} className="file-preview-image" />
                  </div>
                )}
              </div>
            )}

            <div className={`status-line ${status.tone === "success" ? "is-success" : status.tone === "error" ? "is-error" : ""}`} aria-live="polite" style={{ marginTop: 12 }}>
              {status.message}
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-header jobs-list-header">
          <div>
            <h2 className="section-title">Captured jobs</h2>
            <p className="meta" style={{ marginTop: 4 }}>{loading ? "Loading…" : `${visibleJobs.length} shown · ${jobs.length} total`}</p>
          </div>
          <div className="filter-row" aria-label="Job filters">
            <button type="button" className={`filter-chip${filter === "all" ? " is-active" : ""}`} onClick={() => setFilter("all")}>
              All <span className="filter-count">{jobs.length}</span>
            </button>
            <button type="button" className={`filter-chip${filter === "attention" ? " is-active" : ""}`} onClick={() => setFilter("attention")}>
              Needs attention <span className={`filter-count${attentionCount > 0 ? " is-alert" : ""}`}>{attentionCount}</span>
            </button>
            <button type="button" className={`filter-chip${filter === "drafted" ? " is-active" : ""}`} onClick={() => setFilter("drafted")}>
              Drafted <span className="filter-count">{draftedCount}</span>
            </button>
            <button type="button" className={`filter-chip${filter === "applied" ? " is-active" : ""}`} onClick={() => setFilter("applied")}>
              Applied <span className="filter-count">{appliedCount}</span>
            </button>
            <button type="button" className={`filter-chip${filter === "closed" ? " is-active" : ""}`} onClick={() => setFilter("closed")}>
              Closed <span className="filter-count">{closedCount}</span>
            </button>
          </div>
        </div>
        {loading ? (
          <div className="panel-body stack">
            <Skeleton className="skeleton-line" style={{ width: "60%" }} />
            <Skeleton className="skeleton-line" style={{ width: "85%" }} />
            <Skeleton className="skeleton-line" style={{ width: "72%" }} />
          </div>
        ) : visibleJobs.length === 0 ? (
          <div className="panel-body">
            <EmptyState
              title={filter === "all" ? "No jobs captured yet" : `No ${filter} jobs`}
              text={filter === "all" ? "Add a job to start tracking a role." : "No jobs match this filter right now."}
              action={filter === "all" ? <Button onClick={() => setShowCapture(true)}>Add job</Button> : <Button variant="secondary" onClick={() => setFilter("all")}>Show all jobs</Button>}
            />
          </div>
        ) : (
          <ul className="list">
            {visibleJobs.map((j) => (
              <li key={j.id}>
                <Link href={`/jobs/${j.id}`} className={`list-row list-row-link${needsAttention(j.status) ? " list-row-attention" : ""}`}>
                  <div className="list-row-main">
                    <div className="row-title">{j.title ?? "Untitled job (extracting…)"}</div>
                    <div className="row-sub">{j.company ? j.company : "Company not extracted yet"}</div>
                    <div className="row-meta">
                      <StatusPill status={j.status} />
                      <span className="meta">{j.sourceType}</span>
                      <span className="meta">{formatDate(j.createdAt)}</span>
                    </div>
                    {j.aiProgress && (
                      <div className="ai-mini" role="status" aria-label={`${j.aiProgress.label}: ${j.aiProgress.stages[j.aiProgress.stageIndex]}`}>
                        <span className="ai-pulse-dot" aria-hidden="true" />
                        <span className="ai-mini-track"><span className="ai-mini-fill" style={{ width: `${Math.round(((j.aiProgress.stageIndex + 0.5) / j.aiProgress.stages.length) * 100)}%` }} /></span>
                        <span className="meta">{j.aiProgress.stages[j.aiProgress.stageIndex]}…</span>
                      </div>
                    )}
                    {nextStepLabel(j.status) && <div className="row-next-step">Next: {nextStepLabel(j.status)}</div>}
                  </div>
                  <span className="row-chevron" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
