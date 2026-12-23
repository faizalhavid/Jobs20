import { probeUrl } from "../lib/spike/fetch-url";
// Usage: bun run spike:fetch -- https://board1/... https://board2/... (5 real boards, PRD Slice 0)
const urls = process.argv.slice(2);
if (!urls.length) { console.error("Usage: bun run spike:fetch -- <url...>"); process.exit(1); }
for (const u of urls) {
  const r = await probeUrl(u);
  console.log(`${r.verdict.padEnd(12)} status=${r.status ?? "-"} chars=${r.chars} ${u}\n  ${r.preview.slice(0, 160)}`);
}
