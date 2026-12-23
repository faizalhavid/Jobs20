import { execFileSync } from "node:child_process";
import { readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { extractFromImage } from "../lib/spike/extract";
// Usage: bun run spike:vision -- path/to/screenshot.png
// Downscales to max-width 1024 via python3+PIL (spike-only; production Slice 3 uses sharp).
// Vision token count scales with image area — full-res posters timed out Ollama at 120s on CPU.
const path = process.argv[2];
if (!path) { console.error("Usage: bun run spike:vision -- <screenshot.png>"); process.exit(1); }

function downscaleJpeg(src: string): { file: string; cleanup: () => void } {
  const out = `${tmpdir()}/spike-vision-${Date.now()}.jpg`;
  const py = `from PIL import Image; im=Image.open(${JSON.stringify(src)}).convert("RGB"); w,h=im.size; s=min(1,1024/max(w,1)); im.resize((round(w*s),round(h*s))).save(${JSON.stringify(out)},quality=85)`;
  try { execFileSync("python3", ["-c", py], { stdio: "pipe" }); }
  catch (e) { console.error("downscale failed, using original:", String(e).slice(0, 200)); return { file: src, cleanup: () => {} }; }
  return { file: out, cleanup: () => { try { unlinkSync(out); } catch {} } };
}

const { file, cleanup } = downscaleJpeg(path);
try {
  const orig = readFileSync(path).length, small = readFileSync(file).length;
  console.log(`image: ${orig} -> ${small} bytes (downscaled to <=1024px wide, jpeg q85)`);
  const dataUrl = `data:image/jpeg;base64,${readFileSync(file).toString("base64")}`;
  console.log(JSON.stringify(await extractFromImage(dataUrl), null, 2));
} finally { cleanup(); }
