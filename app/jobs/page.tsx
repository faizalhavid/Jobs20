"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, EmptyState, Notice, StatusPill, Skeleton, formatDate } from "../components/ui";
import { runTesseractOcr } from "@/lib/ocr/tesseract-client";

const MAX_CLIENT_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (matches server limit)
const MAX_CLIENT_IMAGE_DIM = 4096;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type UploadQuota = { used: number; limit: number; remaining: number | null; unlimited: boolean; allowed: boolean };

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
  const [showCropper, setShowCropper] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [imgBox, setImgBox] = useState({ left: 0, top: 0, w: 0, h: 0, natW: 0, natH: 0 });
  const [croppedName, setCroppedName] = useState<string | null>(null);
  const [quota, setQuota] = useState<UploadQuota | null>(null);
  const [useVisionAi, setUseVisionAi] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{ pct: number; label: string } | null>(null);
  const [showCapture, setShowCapture] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupDismissed, setSetupDismissed] = useState(false);
  const [filter, setFilter] = useState<JobFilter>("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const hasLoadedRef = useRef(false);

  const load = (quiet = false, includeMeta = false) => {
    if (!quiet) setLoading(true);
    fetch(includeMeta ? "/api/jobs?meta=1" : "/api/jobs")
      .then((r) => r.json())
      .then((data) => {
        const list = includeMeta && data && Array.isArray(data.jobs) ? data.jobs : Array.isArray(data) ? data : [];
        setJobs(list);
        if (includeMeta && data) {
          if (data.quota && typeof data.quota.used === "number") setQuota(data.quota);
          if (typeof data.needsSetup === "boolean") setNeedsSetup(data.needsSetup);
        }
        if (!hasLoadedRef.current) {
          hasLoadedRef.current = true;
          if (list.length === 0) setShowCapture(true);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  const loadQuota = () => {
    fetch("/api/jobs/quota")
      .then((r) => r.json())
      .then((q: UploadQuota) => { if (q && typeof q.used === "number") setQuota(q); })
      .catch(() => {});
  };

  useEffect(() => {
    load(false, true);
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
    setShowCropper(false);
    setCropRect(null);
    setCroppedName(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function onFileChange(file: File | undefined) {
    if (filePreview?.url) URL.revokeObjectURL(filePreview.url);
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCroppedName(null);
    setShowCropper(false);
    setOcrProgress(null);
    if (!file) { setFilePreview(null); setSelectedFile(null); setCropSrc(null); setCropRect(null); return; }

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const isImage = ALLOWED_IMAGE_TYPES.has(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isPdf && !isImage) {
      clearFile();
      setStatus({ tone: "error", message: "Unsupported file type. Use JPEG, PNG, WebP, or PDF." });
      return;
    }
    if (file.size > MAX_CLIENT_FILE_BYTES) {
      clearFile();
      setStatus({ tone: "error", message: `File too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max size is 4 MB.` });
      return;
    }

    const kind = isPdf ? "pdf" : "image";
    const url = URL.createObjectURL(file);
    if (kind === "image") {
      // Validate dimensions before accepting to prevent memory/DDoS spikes
      const probe = new Image();
      probe.onload = () => {
        if (probe.naturalWidth > MAX_CLIENT_IMAGE_DIM || probe.naturalHeight > MAX_CLIENT_IMAGE_DIM) {
          URL.revokeObjectURL(url);
          clearFile();
          setStatus({ tone: "error", message: `Image dimensions too large (${probe.naturalWidth}×${probe.naturalHeight}px). Max is ${MAX_CLIENT_IMAGE_DIM}×${MAX_CLIENT_IMAGE_DIM}px.` });
          return;
        }
        setSelectedFile(file);
        setFilePreview({ url, name: file.name, kind });
        setCropSrc(URL.createObjectURL(file));
        setCropRect(null);
        setStatus({ tone: "idle", message: "" });
      };
      probe.onerror = () => {
        URL.revokeObjectURL(url);
        clearFile();
        setStatus({ tone: "error", message: "Could not read this image file." });
      };
      probe.src = url;
    } else {
      setSelectedFile(file);
      setFilePreview({ url, name: file.name, kind });
      setCropSrc(null);
      setCropRect(null);
      setStatus({ tone: "idle", message: "" });
    }
  }

  function computeRenderedImageBox(img: HTMLImageElement) {
    const elemW = img.clientWidth;
    const elemH = img.clientHeight;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (!elemW || !elemH || !natW || !natH) return null;
    const natRatio = natW / natH;
    const elemRatio = elemW / elemH;
    let renderW = elemW;
    let renderH = elemH;
    let padX = 0;
    let padY = 0;
    if (natRatio > elemRatio) {
      // Wider than container: letterboxed top/bottom
      renderH = elemW / natRatio;
      padY = (elemH - renderH) / 2;
    } else {
      // Taller than container: pillarboxed left/right
      renderW = elemH * natRatio;
      padX = (elemW - renderW) / 2;
    }
    return { left: img.offsetLeft + padX, top: img.offsetTop + padY, w: renderW, h: renderH, natW, natH };
  }

  function syncImageBox() {
    const img = imgRef.current;
    if (!img) return;
    const box = computeRenderedImageBox(img);
    if (!box) return;
    setImgBox(box);
    setCropRect((prev) => prev ?? { x: 0, y: 0, w: box.w, h: box.h });
  }

  useEffect(() => {
    if (!showCropper) return;
    const onResize = () => {
      const img = imgRef.current;
      if (!img) return;
      const box = computeRenderedImageBox(img);
      if (!box) return;
      setImgBox((prev) => {
        if (prev.w && prev.h) {
          const rx = box.w / prev.w;
          const ry = box.h / prev.h;
          setCropRect((c) => c ? { x: c.x * rx, y: c.y * ry, w: c.w * rx, h: c.h * ry } : { x: 0, y: 0, w: box.w, h: box.h });
        }
        return box;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [showCropper]);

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
    const img = imgRef.current;
    if (!cropSrc || !cropRect || !img) return;
    const box = computeRenderedImageBox(img);
    if (!box) return;
    const scaleX = box.natW / box.w;
    const scaleY = box.natH / box.h;
    const sx = clamp(Math.round(cropRect.x * scaleX), 0, box.natW - 1);
    const sy = clamp(Math.round(cropRect.y * scaleY), 0, box.natH - 1);
    const sw = clamp(Math.round(cropRect.w * scaleX), 1, box.natW - sx);
    const sh = clamp(Math.round(cropRect.h * scaleY), 1, box.natH - sy);
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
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
    setShowCropper(false);
    setStatus({ tone: "success", message: "Crop applied. The cropped image will be uploaded." });
  }

  function useOriginalImage() {
    const orig = fileRef.current?.files?.[0];
    if (!orig) return;
    if (filePreview?.url) URL.revokeObjectURL(filePreview.url);
    const url = URL.createObjectURL(orig);
    setSelectedFile(orig);
    setFilePreview({ url, name: orig.name, kind: "image" });
    setCroppedName(null);
    setCropRect(null);
    setShowCropper(false);
    setStatus({ tone: "idle", message: "Using original uncropped image." });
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
    if (quota && !quota.allowed) {
      setStatus({ tone: "error", message: `Daily file upload limit reached (${quota.used}/${quota.limit}). Paste text instead or try again tomorrow.` });
      return;
    }
    setBusy("file");
    setOcrProgress(null);
    try {
      const fd = new FormData();
      fd.append("file", file);

      const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
      if (isImage && useVisionAi) {
        fd.append("useVisionAi", "true");
      } else if (isImage && !useVisionAi) {
        setStatus({ tone: "loading", message: "Running free OCR in your browser (Tesseract.js)…" });
        try {
          const ocrText = await runTesseractOcr(file, (pct, label) => {
            setOcrProgress({ pct, label });
          });
          if (ocrText.length >= 30) {
            fd.append("ocrText", ocrText);
          }
        } catch (ocrErr) {
          console.warn("[ocr] client Tesseract failed:", ocrErr);
        }
        setOcrProgress(null);
      }

      setStatus({ tone: "loading", message: "Uploading and extracting job details…" });
      const res = await fetch("/api/jobs", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setStatus({ tone: "success", message: "File uploaded and extracted." });
      clearFile();
      load(true);
      loadQuota();
    } catch (err: any) {
      setStatus({ tone: "error", message: `Upload failed: ${err?.message ?? "unknown error"}` });
    } finally {
      setOcrProgress(null);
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

      {needsSetup && !setupDismissed && (
        <Notice tone="info" title="Finish setting up your Job20 profile" className="mb-16">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
            <span>Upload a CV and set your headline, summary, and skills for better job matching and drafts.</span>
            <div className="btn-row">
              <Link href="/welcome" className="btn btn-primary btn-sm">Open Quickstart</Link>
              <Button variant="ghost" size="sm" onClick={() => setSetupDismissed(true)}>Dismiss</Button>
            </div>
          </div>
        </Notice>
      )}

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
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <label className="capture-label" htmlFor="job-file" style={{ marginBottom: 0 }}>Screenshot or PDF</label>
                  {quota && (
                    <span className="meta tabular">
                      {quota.unlimited
                        ? "Unlimited file uploads"
                        : `${quota.remaining}/${quota.limit} file uploads left today`}
                    </span>
                  )}
                </div>
                <p className="capture-hint">Max 4 MB (JPEG, PNG, WebP, or PDF). Images are read locally in your browser with free Tesseract OCR first to save AI costs.</p>
                {quota && !quota.allowed && (
                  <Notice tone="warn">Daily upload limit reached ({quota.used}/{quota.limit}). Switch to <strong>Paste text</strong> or try again tomorrow.</Notice>
                )}
                <div className="inline-form">
                  <input ref={fileRef} id="job-file" className="file-input" type="file" accept="image/jpeg,image/png,image/webp,.pdf" onChange={(e) => onFileChange(e.target.files?.[0])} />
                  <Button type="button" onClick={uploadFile} loading={busy === "file"} disabled={Boolean(quota && !quota.allowed)}>
                    {busy === "file" ? (ocrProgress ? `OCR ${ocrProgress.pct}%…` : "Uploading…") : "Upload job"}
                  </Button>
                </div>
                <label className="meta" style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={useVisionAi} onChange={(e) => setUseVisionAi(e.target.checked)} />
                  Skip free browser OCR and use Vision AI directly (uses more AI tokens)
                </label>
                {ocrProgress && (
                  <div className="session-progress" role="progressbar" aria-valuenow={ocrProgress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Browser OCR progress" style={{ marginBottom: 0 }}>
                    <div className="session-progress-fill" style={{ width: `${ocrProgress.pct}%` }} />
                  </div>
                )}

                {filePreview?.kind === "image" && !showCropper && (
                  <div className="file-preview" style={{ marginTop: 10 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={filePreview.url} alt={`Preview of ${filePreview.name}`} className="file-preview-image" />
                    <div className="cropper-toolbar">
                      <p className="cropper-note">{croppedName ? `Cropped: ${croppedName}` : `Original: ${filePreview.name}`}</p>
                      <div className="cropper-actions">
                        {croppedName && (
                          <Button type="button" variant="ghost" size="sm" onClick={useOriginalImage}>Use full image</Button>
                        )}
                        <Button type="button" variant="secondary" size="sm" onClick={() => { setCropRect(null); setShowCropper(true); }}>
                          {croppedName ? "Re-crop image" : "Crop image (optional)"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {filePreview?.kind === "image" && cropSrc && showCropper && (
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
                      <p className="cropper-note">Drag to move the crop. Drag the corner to resize. Keyboard: arrow keys move, +/- resize.</p>
                      <div className="cropper-actions">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setShowCropper(false)}>Cancel</Button>
                        <Button type="button" variant="secondary" size="sm" onClick={() => { if (imgRef.current) { const box = computeRenderedImageBox(imgRef.current); if (box) { setImgBox(box); setCropRect({ x: 0, y: 0, w: box.w, h: box.h }); } } }}>Reset crop</Button>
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
