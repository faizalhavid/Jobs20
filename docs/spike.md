# Slice 0 Spike — Runbook

**Purpose:** collapse the riskiest assumptions before MVP estimates are commitments (PRD §11 Slice 0).
**Working assumptions while OQ-1…OQ-5 remain open (user decision 2026-12-22: spike + note OQs):**
OQ-3 cover letter only when instructed/requested · OQ-4 regeneration preserves edits (section-level regen) · OQ-5 duplicate threshold 0.8 (calibrate here) · OQ-1/OQ-2 measured during first real use.

## Setup (you)
1. `cp .env.example .env.local` — fill `OPENAI_API_KEY`, Google Desktop OAuth client id/secret, `openssl rand -hex 32` for `TOKEN_ENCRYPTION_KEY`.
2. Google Cloud Console: enable **Gmail API**; OAuth client type **Desktop app**; authorized redirect `http://127.0.0.1:3000/api/gmail/callback` (loopback port must match GOOGLE_REDIRECT_URI); add your own account as test user.
3. `bun install`

## Experiments & pass criteria
| # | Spike | Command | Pass = |
|---|---|---|---|
| S1 | URL fetch on 5 real boards you use | `bun run spike:fetch -- <urls>` | ≥3/5 verdict `ok` with usable text; else text/image/PDF capture is primary |
| S2 | Text extraction quality — **dynamic provider (D-7):** run twice, `AI_PROVIDER=openai` then `AI_PROVIDER=gemini` (keys in `.env.local`); effort smart-mapped `low` for this goal (D-8) | `bun run spike:extract -- posting.txt` | company/title/instructions correct; recruiter email never hallucinated; compare cost/latency across providers in `AiUsageLog` fashion (spike: console) |
| S2b | Effort cap check | set a goal/config requesting `high` (e.g. temporary env/code probe of `capEffort("high")`) | clamped to `medium` with warning; no provider call ever carries effort above medium (`lib/ai/effort.ts`) |
| S3 | Screenshot vision | `bun run spike:vision -- shot.png` (3 shots) | ✅ **PASSED 2026-12-22 (local, after optimizations)** — all 3 posters extracted accurately (~3 min each, CPU, async-job acceptable). Initial blockers (120s timeout, Gemini 503) resolved via downscale ≤1024px + `num_ctx` 8192 + vision `num_predict` 1600 + 600s timeout. See S3 retest below |
| S4 | Gmail OAuth + draft | `bun run spike:gmail-auth` → consent → `bun run dev`, open callback URL, save token to `data/refresh-token.txt`, then `bun run spike:gmail-draft -- data/refresh-token.txt you@…` | ✅ **PASSED 2026-12-22** — `draftId: r-3807230375230730931` (required: redirect URI registered, Gmail API enabled on project). Token-expiry behavior (Testing mode, 7-day refresh) still to observe in Slice 6 reconnect UX |
| S5 | Dedupe calibration | feed pairs (same posting reposted / different posting) through `lib/spike/dedupe.ts:similarity` | pick threshold separating the two groups; record in PRD |

## Results (2026-12-22, agent-run without user credentials)
| # | Experiment | Result | Verdict |
|---|---|---|---|
| S1 | URL fetch, 5 ID/global boards (listing/search pages — detail pages still to probe) | LinkedIn `ok` 9150 chars · Glints `ok` 6721 · Indeed `blocked` 403 security-check · Jobstreet `blocked` 403 Cloudflare · Kalibrr `js-shell` 546 chars | ⚠️ Partial: 2/5 fetchable. URL capture cannot be the only path — paste/image/PDF fallback is mandatory (already FR-03). Next: probe 2–3 actual posting *detail* URLs per board |
| S2 | Text extraction | Sample posting prepared at `docs/spike-samples/posting.txt` (includes REF subject + attachment instructions). **Blocked: no `OPENAI_API_KEY`** | 🔴 Needs user credential |
| S3 | Vision extraction | Script ready. **Blocked: no API key, no screenshots supplied** | 🔴 Needs user |
| S4 | Gmail OAuth + draft | Script/route ready. **Blocked: no Google client, no `.env.local`, user consent required interactively** | 🔴 Needs user |
| S5 | Dedupe calibration (`scripts/spike-dedupe-calibration.ts`, synthetic pairs) | SAME: 1.00 / 0.97 / 0.95 · DIFF: 0.40 / 0.60 / 0.00 → threshold **0.8 separates cleanly**. Found+fixed bug: company/title string-equality scored "Acme" vs "Acme Inc." at 0.17; now token-overlap → 0.97. Typecheck ✅ | ✅ Synthetic pass; recalibrate on real postings |

### S2 retest with local Ollama (2026-12-22, schema-constrained)
| Model | Result | Time |
|---|---|---|
| `job-assistant-e4b:latest` (tuned) | ✅ All 9 fields valid; company/title/location/recruiterEmail/instructions/requirements/description correct (language+employmentType correctly null) | ~80s |
| `gemma4:e4b` (base, `AI_EXTRACT_MODEL=gemma4:e4b`) | ✅ Identical output | ~81s |

**Verdict:** schema-constrained `format` fixed the missing-fields failure — tuned model passes S2 quality. Bottleneck is **hardware/decoding latency (CPU, ~80s both models)**, not the tuned system prompt. 80s exceeds the ≤60s capture→draft p50 target (NFR-08) if extraction is synchronous → MVP must run extraction as async background job (already designed, §3.1) and/or move to GPU. Latency optimizations to try in Slice 1: smaller `num_ctx` (8192), `num_predict` cap ~1024, batch grammar off (`format:"json"` + zod repair retry) as A/B.

### S3 retest with optimizations (2026-12-22) — ✅ PASSED (local)
Optimizations applied: image downscale ≤1024px wide (PIL, spike script), `num_ctx` 16384→8192, `num_predict` 800 (text) / **1600 (vision — dense posters overflow 800 → truncated JSON, found on Gramedia, fixed)**, `OLLAMA_TIMEOUT_MS=600000`. Text extraction halved too: 80s→39s.

| Poster | Local vision result (~3 min each, CPU) |
|---|---|
| Bogasari — IT Supervisor | ✅ Company/title/location/employmentType/language correct; 3/5 requirement bullets (deadline bullet missed — **schema has no `deadline` field, logged as design gap for Slice 1**) |
| Gramedia — IT Junior Software Developer | ✅ Near-perfect: all 7 qualifications verbatim, descriptions captured, instructions incl. portal URL `gramedia.id/careers` |
| Esa Sampoerna — IT Technical Engineer JR | ✅ Company/title/location correct, all 6 requirements verbatim |

**Verdict:** ✅ S3 passes on local Ollama vision with downscale+timeout+cap fixes. Latency ~3min/poster on CPU is acceptable only because capture runs as async background job; GPU/cloud remains the speed path. Recruiter email correctly null on all 3 (none printed) — portal/QR applications confirmed real-world pattern (FR-18).

### S3 vision attempt (2026-12-22, 3 poster screenshots, ground truth read directly)
| Poster | Ground truth | Ollama `job-assistant-e4b` vision | Gemini 3.8-flash vision |
|---|---|---|---|
| WhatsApp …20.04.28.jpeg | Bogasari Flour Mills — IT Supervisor — Tanjung Perak, Surabaya — deadline 12 Feb 2027 | ❌ TimeoutError at 120s (CPU) | ❌ Empty-fields ZodError after 4m43s; retry → 503 UNAVAILABLE (4s) |
| WhatsApp …20.04.29.jpeg | Gramedia — IT Junior Software Developer — careers portal | not run (same path/blocker) | not run |
| WhatsApp …(1).jpeg | Esa Sampoerna — IT Technical Engineer JR — Surabaya | not run | not run |

**Verdict:** S3 **blocked by environment, not disproven**: CPU-only vision too slow at full resolution + Gemini capacity 503. Queued Slice-1 mitigations: image downscale (~1024px), longer async timeout for local vision, retry Gemini. Note all 3 posters are portal/QR applications (no recruiter email) — reinforces FR-18 copy-ready pack priority and OQ-2.

### S2 cloud retest with user .env (2026-12-22)
- **Credentials:** `.env` present — `GEMINI_API_KEY` ✅ (authenticates), Google OAuth ✅, `TOKEN_ENCRYPTION_KEY` ✅ (64-hex valid). `OPENAI_API_KEY` empty. Fixed `.gitignore` to cover `.env` (was only `.env.local` — .env would have been committed!).
- **Model id bug (user env):** `AI_MODEL=gemini-neon` → 404 NOT_FOUND. Correct ids via ListModels: **`gemini-4-neon`** exists but **429 quota-exceeded** on this key; `gemini-3.8-flash`/`gemini-flash-latest`/`gemini-3.7-flash` → **503 high-demand** (transient Google-side); `gemini-2.0-flash` deprecated (404, use 3.8-flash). `.env` AI_MODEL set to `gemini-3.8-flash` pending Google capacity. **Local Ollama path unaffected** ✅.
- **Routing bug found+fixed:** efficiency routing selected Ollama but `AI_MODEL` (Gemini id) was passed to it. Model resolution is now provider-scoped (`lib/ai/registry.ts`); verified: extract→ollama/job-assistant-e4b, validate→ollama, vision/fit/generate→gemini/gemini-3.8-flash.
- **S4 Gmail:** ✅ **PASSED 2026-12-22.** Consent completed (after fixing `redirect_uri_mismatch`: registered `http://127.0.0.1:3000/api/gmail/callback`), token saved to `data/refresh-token.txt` (211 bytes, encrypted, gitignored). First draft attempt: 403 Gmail-API-not-enabled on project 672999495469 → user enabled Gmail API → retry succeeded: **`draftId: r-3807230375230730931`**. Draft-only path proven end-to-end (OAuth → decrypt → `users.drafts.create`); send path intentionally untested in spike (MVP Slice 6, explicit approval per D-4).

## Record results
Append a Results table here (date, board, verdict, notes) before Slice 1 estimates are locked. If S1 fails broadly → drop URL-fetch promise, keep paste/image/PDF. If S4 hits verification walls → docs/architecture-proposal.md §10 OQ-A1 becomes a blocking decision.
