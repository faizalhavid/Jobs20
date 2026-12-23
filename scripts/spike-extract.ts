import { readFileSync } from "node:fs";
import { extractFromText } from "../lib/spike/extract";
// Usage: bun run spike:extract -- path/to/posting.txt   (OPENAI_API_KEY in .env.local)
const path = process.argv[2];
if (!path) { console.error("Usage: bun run spike:extract -- <posting.txt>"); process.exit(1); }
console.log(JSON.stringify(await extractFromText(readFileSync(path, "utf8")), null, 2));
