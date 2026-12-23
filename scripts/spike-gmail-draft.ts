import { readFileSync } from "node:fs";
import { createDraft } from "../lib/spike/gmail";
// Usage: bun run spike:gmail-draft -- data/refresh-token.txt you@example.com
// Creates a DRAFT only — spike never sends.
const [file, to] = process.argv.slice(2);
if (!file || !to) { console.error("Usage: bun run spike:gmail-draft -- <token-file> <recipient>"); process.exit(1); }
const id = await createDraft(readFileSync(file, "utf8").trim(), to, "[spike] draft test", "Slice 0 spike draft. Safe to delete.");
console.log("draftId:", id);
