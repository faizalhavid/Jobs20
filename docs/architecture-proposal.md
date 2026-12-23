# Job Application Assistant — Architecture Proposal

**Version:** 0.1 (draft) · **Date:** 2026-12-22 · **Companion:** `prd.md` (requirements FR/NFR, MoSCoW, decision log D-1…D-5)
**Decisions baked in (user-confirmed):** Next.js + SQLite local app · **dynamic multi-provider AI (D-7)** + goal-based effort pipelines capped at medium (D-8) · Gmail Desktop OAuth client + loopback redirect, encrypted tokens, no read scope in MVP.

---

## 1. How the target outcome is achieved

Capture any vacancy form → server-side pipeline (extract → dedupe-check → fit/CV-match → generate → validate) runs automatically as a tracked background job → results land in one review workspace → user edits and clicks **Create Draft** or **Send** → Gmail API does only that one action → snapshot + status recorded. Every automated step is read-only or local; the only external writes are (a) AI API calls with profile-minimized payloads and (b) the single Gmail action the user explicitly approved.

### Feasibility verdict: local-only + Gmail OAuth ✅ feasible, with caveats
Google supports "Desktop app" OAuth clients with loopback redirects (`http://127.0.0.1:<ephemeral>/…`) — designed exactly for installed/local apps, no domain verification needed for personal use. Caveats handled in §6: unverified-app consent screen, 7-day refresh-token expiry while app is in "Testing" mode (plan reconnect UX), and scopes `gmail.compose` + `gmail.send` (sensitive-but-standard; own-account use doesn't need Google verification, but publishing/verification would be required before any SaaS launch).

## 2. System context

```
Browser (localhost:3000, 127.0.0.1 only)
  └─ Next.js app (single process, `next start` bound to 127.0.0.1)
       ├─ Web UI (server components + client editor)
       ├─ API routes (capture, jobs, drafts, gmail/*, settings, export)
       ├─ Job runner (in-process queue; SQLite-backed job rows)
       ├─ AI registry ──→ dynamic provider per capability (OpenAI/Gemini/…), fallback chain, effort pipelines (cap: medium)
       ├─ Gmail service ──→ Gmail API (users.drafts.create, users.messages.send)
       ├─ SQLite (Prisma) — all domain data, job queue, usage log
       └─ Local files dir (data/files/) — uploaded CVs, screenshots, PDFs, exports
```

No Docker-required, no separate backend, no frontend-held secrets. One command to run: `npm run build && npm run start -- -H 127.0.0.1 -p 3000` (wrap later in a desktop-ish launcher if desired).

## 3. Layered design (single codebase, clean seams)

| Layer | Responsibility | Notes |
|---|---|---|
| UI | Capture form, job workspace, editor, profile/CV/settings | Editor state is authoritative pre-send; autosave drafts to DB |
| API | Validation, auth-less localhost guard, orchestration | Reject non-localhost `Host` headers (DNS-rebinding/CSRF basic guard) |
| Domain services | Capture, Extraction, Dedupe, Fit, Generation, Validation, Gmail actions | Pure-ish functions over repositories; unit-testable |
| AI registry (`lib/ai/registry.ts`) | `resolveProvider(capability)`, `withFallback()`, goal entry points (`extractJobForGoal`, `completeJsonForGoal`, …) | **Dynamic (D-7):** provider+model resolved at runtime per capability: settings DB → `AI_<CAP>_PROVIDER/MODEL` env → `AI_PROVIDER/AI_MODEL` → fallback chain (`AI_FALLBACK_PROVIDERS`). OpenAI + Gemini adapters implemented; new provider = one `AiProvider` class + registry entry |
| Effort pipelines (`lib/ai/effort.ts`) | `mapEffortForGoal(goal, signals)`, `capEffort()`, `providerEffortParams()` | **Smart mapping (D-8):** caller states a goal; effort derived from goal table + complexity signals; hard cap `medium` — `high`/`xhigh`/`max` clamped+warned at every layer (registry, provider adapters) |
| Persistence | Prisma/SQLite repositories + file store | `user_id` column everywhere from day 1 (SaaS seam, zero MVP cost) |

### 3.1 Main pipeline (async job, one row per capture)
```
capture → store raw source (+file) → job: extract
  → extract (text rules + AI structured output; vision for images; PDF text layer
     else vision) → normalized Job fields + confidence/flags
  → dedupe (URL exact → company+title normalized → text similarity score)
     ├─ score ≥ threshold → PAUSED_FOR_USER (Job Detail shows merge dialog)
     └─ else → fit analysis (profile facts vs requirements) → CV recommendation
        → generation (subject/body[/cover letter]) → claim validation
        → DRAFT_READY (or NEEDS_ATTENTION with reasons; raw source always kept)
```
Job states persist in SQLite; UI polls/SSEs status. Failures are first-class states with retry buttons — never lost data (NFR-06).

## 4. AI workflow & prompt architecture

- **Structured outputs everywhere:** JSON-schema-constrained responses (OpenAI `response_format`/structured outputs); validate with zod; retry once on schema failure, else NEEDS_ATTENTION.
- **Pipeline prompts (separate, versioned templates — `ai/prompts/v1/*`):**
  1. `extract` — vacancy text/image → fields; instruction: *verbatim facts only, nulls over guesses*, extract recruiter email + application instructions as separate sections.
  2. `fit` — profile facts (only relevant slices) + requirements → matched/gaps/priority **with cited profile evidence ids**.
  3. `generate` — vacancy + application instructions + matched evidence + recruiter instructions (highest priority block) + language/tone → subject, body, optional cover letter, recommended CV id. System prompt hard rules: *never invent employers, dates, skills, metrics; omit unsupported requirements; concise professional tone unless posting dictates otherwise.*
  4. `validate` — claim checker: every generated factual assertion must map to a profile fact; returns unsupported claims list → block Gmail actions until resolved (edit or regenerate).
- **Data minimization:** send only profile sections relevant to the posting (skill/experience slices), never the whole profile by default; log payload size; no training-data opt-out needed (API terms) but document it in Settings.
- **Cost control:** provider+model configurable per capability in Settings/env (D-7); `AiUsageLog` per call (provider, model, **effort**, tokens, est. cost); monthly budget cap → hard stop with clear UI; vision only for image inputs.
- **Dynamic routing (D-7):** capabilities = `extract | vision | fit | generate | validate`. Resolution: settings DB → `AI_<CAPABILITY>_PROVIDER`/`AI_<CAPABILITY>_MODEL` env → `AI_PROVIDER`/`AI_MODEL` defaults → `AI_FALLBACK_PROVIDERS` chain on failure/unconfigured. Callers never hardcode a provider; they call goal entry points in `lib/ai/registry.ts`.

### 4.1 Effort pipelines & smart mapping (D-8) — hard cap: `medium`

Callers state a **goal**; `mapEffortForGoal(goal, signals)` derives effort. Complexity signals (input chars >20k, items >25, instruction conflicts >0) bump one level — **never above medium**. Any request for `high`/`xhigh`/`max` (config, UI, or code) is clamped to `medium` with a warning at `capEffort()` and again in each provider adapter. Token knobs per provider: OpenAI `reasoning_effort` (reasoning models only), Gemini `thinkingConfig.thinkingBudget` (minimal 256 / low 1024 / **medium 4096 = max allowed**).

| Goal | Base effort | Why |
|---|---|---|
| `capture.extract-text` / `.extract-pdf` | low | structured formatting task |
| `capture.extract-vision` | **medium** | OCR + layout disambiguation — hardest extraction |
| `dedupe.score` | none (local) | deterministic scoring; LLM tiebreak only in ambiguous band (low) |
| `fit.analyze` | **medium** | multi-requirement evidence matching + gaps |
| `fit.cv-recommend` | low | ranking over precomputed fit |
| `generate.draft` / `.cover-letter` | **medium** | instruction compliance + truthfulness; quality-critical, still capped |
| `validate.claims` / `quality.check` | low | checklist verification (+ deterministic pre-pass) |
| `career.next-action` | low | short summarization |
| `career.reply-classify` (future) | minimal | single-label classification |

Source of truth: `EFFORT_PIPELINES` in `lib/ai/effort.ts` — tuning effort = editing that table, not call sites.

## 5. Gmail integration

| Concern | Design |
|---|---|
| Client type | Google Cloud → OAuth client type **Desktop app**; redirect `http://127.0.0.1:<port>/oauth/callback` |
| Flow | Auth-code + PKCE, `access_type=offline`, `prompt=consent` (to reliably get refresh token) |
| Scopes (MVP) | `https://www.googleapis.com/auth/gmail.compose` (drafts) + `.../auth/gmail.send` (send). **No read scope** — reply monitoring is a separate future consent (brief §8) |
| Token storage | Refresh token encrypted (AES-256-GCM) with key from env/`data/.key` file (0600, gitignored); access token in memory/short cache only. Never in DB plaintext, never in browser |
| Connect UX | Settings → Connect Gmail → Google consent → callback stores account email + encrypted token; Disconnect revokes (`googleapis.com/oauth2/revoke`) + wipes token |
| Draft create | Build MIME (To/Subject/body text+HTML?, attachments base64 via `users.drafts.create`) — plain-text body preferred for fidelity; cover letter as `.pdf/.docx` attachment only when generated as separate letter |
| Send | Same MIME → `users.messages.send`, **only** from explicit                               approval handler; idempotency key per draft-version prevents double-send on retry |
| Errors | Quota/401 → mark `TOKEN_EXPIRED`, prompt reconnect; never auto-retry a send |

Testing-mode caveat: refresh tokens for unverified apps expire after 7 days → UI must treat expired-token as a normal reconnect prompt, not data loss. Publishing the app in Google Cloud console (still free, no verification for these scopes if app stays personal… verification *is* typically required for `gmail.send` beyond testing) is tracked as OQ-A1 below — own-account use in Testing mode is sufficient for MVP.

## 6. Security & privacy requirements (implementation checklist)
- Bind `127.0.0.1` only; validate `Host` header; no CORS needed (same-origin).
- All secrets server-side env (`.env.local`, gitignored): `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID/SECRET`, `TOKEN_ENCRYPTION_KEY`.
- File uploads (CV/PDF/image): size/type limits, random filenames, stored outside web root, served via authenticated-by-localhost route.
- Export = zip of DB + files + JSON dump; deletion = hard delete of record + files (with confirm); backup runs Prisma `-vacuum`/file copy pre-migration.
- Audit: `Application` snapshot stores exact subject/body/attachments sent (`GmailMessage`), timestamp, channel — so history never depends on Gmail retention.
- Threat note: localhost apps are exposed mainly via DNS-rebinding/CSRF and malicious local processes — Host check + per-action confirmation + non-public binding covers personal-use risk; this is **not** sufficient for hosted SaaS (needs real auth) — flagged, not built.

## 7. Data model
See `prd.md` §12. SQLite via Prisma; JSON columns only for prompt-version output snapshots, never for core facts (citable profile facts as rows). Migrations committed; `data/` dir (db, files, key) entirely gitignored with `.gitignore` + README setup.

## 8. SaaS-readiness seams (cheap now, expensive later — build only these)
`user_id` on all tables · AI provider interface · Gmail token store behind repository interface · file storage behind interface (local ⇄ S3 later) · no localhost assumptions inside domain services (only in the HTTP edge). **Not** built: auth, multi-tenancy UI, billing, deployment pipeline.

## 9. Alternatives considered
| Option | Verdict |
|---|---|
| Next.js monolith + SQLite (**chosen**) | 1 process, TS end-to-end, easiest local install, Gmail/AI SDKs mature |
| Separate API (Go/Laravel) + SPA | Rejected: two processes, more boilerplate; revisit only if SaaS/team needs emerge |
| Desktop app (Electron/Tauri) | Rejected MVP: packaging/signing cost; web-on-localhost reaches same UX |
| Hosted-from-day-1 | Rejected: contradicts local-only/privacy-first brief; OAuth verification burden |

## 10. Risks & open questions
| ID | Item | Action |
|---|---|---|
| OQ-A1 | Google verification requirement for `gmail.send` beyond Testing mode | Slice-0 spike: connect own account, confirm draft+send works; document token-expiry behavior |
| OQ-A2 | URL fetch success on real boards (anti-bot/JS) | Slice-0 spike on 5 boards; fallback UX already specified (PRD FR-03) |
| OQ-A3 | PDF text extraction quality (scanned vs text PDFs) | Vision fallback path in pipeline §3.1 |
| R-1 | Provider price/model drift or outage (any provider) | Dynamic per-capability routing + fallback chain (D-7); effort cap bounds reasoning-token spend (D-8); usage log + budget cap (NFR-05) |

## 11. Definition of done (MVP)
All Must FRs (PRD §7) demonstrable end-to-end on 3 real postings (one per capture type minimum: text, URL, image/PDF); zero sends without explicit approval; claim-validator catches a seeded fabrication in test; local run documented in README (`setup → connect Gmail → first application` in <15 min).

*No implementation starts until PRD §10 open questions OQ-1…OQ-5 are answered or explicitly accepted as working assumptions.*
