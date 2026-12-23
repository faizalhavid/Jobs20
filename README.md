# Job Application Assistant

Personal-first AI job-application workspace. **Status: Slices 0–7 ✅ + Should items ✅ + Warmup ✅ + #2–4/#6–8 extras ✅** (portal-share logging, Gmail reply sync — reconnect Gmail once for the new readonly scope, deadline/follow-up nudges, section-wise regeneration, JSON backup export in Settings, duplicate-match guidance + capture fallback hints) — full pipeline: profile/CV import → capture → extract → fit/CV-recommend → generate+validate → Gmail draft/send → tracking (`/applications` with status pipeline, follow-up reminders, notes, analytics, copy-ready pack for portal jobs; home overview with pipeline/attention/recent/warmup summary) + **Warmup** (`/warmup`: HR-test practice from local `warmup/*.json` packs — IQ/Kraepelin/verbal scored with explanations, SJT keyed, DISC/Big-Five/PAPI trait profiles, technical skills tests (type `technical`); timed sessions, attempt history). Dev server log at `/tmp/opencode/dev-server.log`; restart it after `.env`/schema changes.

Run: `bun run dev` → http://127.0.0.1:3000 · DB: `data/app.db` (`bunx prisma db push` after schema changes) · Files: `data/files/`

- Product requirements: [`docs/prd.md`](docs/prd.md)
- Architecture proposal: [`docs/architecture-proposal.md`](docs/architecture-proposal.md)
- Spike runbook (Slice 0): [`docs/spike.md`](docs/spike.md)
- Original brief: [`docs/brief.md`](docs/brief.md)

## Decisions (confirmed)
Next.js + SQLite local app (`127.0.0.1` only) · **dynamic multi-provider AI** — provider/model resolved per capability at runtime (OpenAI, Gemini, …; `lib/ai/registry.ts`) with **goal-based effort pipelines hard-capped at `medium`** for token efficiency (`lib/ai/effort.ts`) · Gmail via Desktop OAuth client + loopback redirect, least scopes (`gmail.compose` + `gmail.send`), encrypted tokens, **never auto-sends**.

## Spike quickstart
```bash
cp .env.example .env.local   # fill keys; see docs/spike.md
bun install
bun run spike:fetch -- https://example.com/job-posting
bun run dev                  # http://127.0.0.1:3000
```
Secrets live only in `.env.local` / `data/` — both gitignored. Never commit them.
