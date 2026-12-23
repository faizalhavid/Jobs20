import { createTemplateDraft } from "../lib/jobs/templates";

// Usage: bun run scripts/make-template-draft.ts --job <id> [--template <id>]
const args = process.argv.slice(2);
let jobId: string | undefined;
let templateId: string | undefined;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--job") jobId = args[++i];
  else if (args[i] === "--template") templateId = args[++i];
}
if (!jobId) {
  console.error("Usage: bun run scripts/make-template-draft.ts --job <id> [--template <id>]");
  process.exit(1);
}
const draft = await createTemplateDraft(jobId, templateId ?? "standard");
console.log(JSON.stringify(draft, null, 2));
