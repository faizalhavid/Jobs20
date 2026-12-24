"use client";

/** Preprocess image on an offscreen canvas before Tesseract OCR:
 *  upscales small screenshots (~1600px wide), converts to grayscale, and stretches contrast. */
async function preprocessForOcr(file: Blob): Promise<Blob> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxW = 2000;
    const minW = 1200;
    let scale = 1;
    if (bitmap.width < minW) scale = Math.min(2.5, minW / bitmap.width);
    else if (bitmap.width > maxW) scale = maxW / bitmap.width;

    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return file;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    // Grayscale + mild contrast boost (keeps text sharp without destroying light-on-dark posters)
    let lumSum = 0;
    const pixels = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      lumSum += lum;
    }
    const avgLum = lumSum / Math.max(1, pixels);
    const invert = avgLum < 110; // Dark-mode screenshot -> invert to dark text on white background

    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (invert) lum = 255 - lum;
      // Contrast stretch around midpoint
      lum = Math.max(0, Math.min(255, (lum - 128) * 1.45 + 128));
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);

    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    return out ?? file;
  } catch {
    return file;
  }
}

/** Client-side OCR via Tesseract.js (runs in a browser WebWorker — zero Vercel CPU cost).
 *  Supports English + Indonesian job posters with automatic grayscale/contrast/dark-mode preprocessing. */
export async function runTesseractOcr(
  file: Blob,
  onProgress?: (pct: number, status: string) => void,
): Promise<string> {
  onProgress?.(5, "preparing image");
  const prepared = await preprocessForOcr(file);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["eng", "ind"], 1, {
    logger: (m) => {
      if (m && typeof m.progress === "number" && onProgress) {
        onProgress(Math.max(10, Math.round(m.progress * 100)), String(m.status ?? "processing"));
      }
    },
  });
  try {
    const result = await worker.recognize(prepared);
    return (result.data?.text ?? "").trim();
  } finally {
    await worker.terminate().catch(() => {});
  }
}
