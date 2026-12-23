# Job Application Assistant — PRD

**Version:** 0.1 (draft for review) · **Date:** 2026-12-22 · **Source:** `docs/brief.md`
**Status:** Personal-first, SaaS-ready · Responsive web · Local-only MVP · Gmail primary integration
**Legend:** Confirmed = from brief · 🔶 Assumption (unvalidated) · 🔵 Open Question (needs decision/discovery)

---

## 1. Executive Summary

We're building a personal AI-powered Job Application Assistant for a working professional actively job-seeking, to eliminate manual vacancy transfer, repeated candidate-context pasting, repetitive email/cover-letter customization, and scattered application tracking — producing, in one workspace, an analyzed vacancy, a fit assessment, a recommended CV, and a personalized Gmail-ready application (subject, body, optional cover letter) that the user reviews and explicitly approves before any draft is created in Gmail or mail is sent.

*How the outcome is achieved:* Capture (text/URL/image/PDF) → automated AI extraction → duplicate check → fit/CV matching against a master profile → one recommended draft → single review/edit workspace → Gmail Draft or explicit Send → tracked application. See `architecture-proposal.md` §3–5.

## 2. Problem Statement

**Who:** Working professional actively applying, currently juggling job boards, screenshots, PDFs, ad-hoc AI chats, and Gmail.

| # | Problem (brief §3) | Pain |
|---|---|---|
| 1–2 | Vacancies scattered across platforms/formats; manual transfer to AI tools | Copy/paste friction, lost context, slow pipeline |
| 3 | Candidate context re-provided to AI every time | Inconsistency, fatigue, errors |
| 4–5 | Repetitive subject/cover-letter customization; manual transfer to email | 20–45 min 🔶 per application (unmeasured — see §6 baseline task) |
| 6 | CV/supporting docs re-selected repeatedly | Wrong-CV risk, missed tailoring |
| 7 | History/reply tracking inconsistent | Missed follow-ups, duplicate applications |

**Evidence:** Brief states "Discovery Completed" but contains no research artifacts (quotes, counts, timings). 🔵 **Open Question OQ-1:** attach discovery notes/baselines before treating §6 targets as commitments.
**Business impact (personal product):** fewer, later, worse-tailored applications; duplicated effort; no reliable funnel visibility.

## 3. Target Users, Personas & JTBD

**Primary — "Active Applicant" (proto-persona, to validate):** employed professional, 3+ years experience, applying to 3–10 roles/week 🔶, comfortable with web apps, uses Gmail as primary mailbox, owns several CV variants. Goals: apply to well-matched roles quickly without fabricating claims. Pains: §2. Current behaviour: spreadsheets/docs + generic AI chat + manual Gmail composition.

**Secondary (future SaaS, not MVP):** multi-user job seeker; career coach reviewing clients. Explicitly excluded from MVP auth/multi-tenancy (architecture keeps a `user_id` seam — see proposal §8).

**JTBD**
- *Functional:* "When I find a vacancy in any format, get a ready-to-review, tailored application in minutes, with the right CV attached."
- *Emotional:* "Feel confident every claim is true and every instruction of the recruiter was followed."
- *Social:* "Be perceived as thorough and professional, not mass-applying."

## 4. Strategic Context

Personal-first tool; no OKR/TAM applies. Why now: user is actively searching; AI structured-output + vision APIs make capture→draft automation feasible in one local app. SaaS-readiness is an option value only — **must not** pull multi-user, billing, or hosted deployment into MVP (brief principle 8).
🔶 Assumption A1: Gmail is the application channel for most target postings (many employers use portals/ATS forms). **Challenge:** the MVP value collapses for portal-only roles. Mitigation in scope: "Copy-ready application pack" fallback (§5, FR-18) so non-Gmail postings still benefit. Validate share during first 2 weeks of use (OQ-2).

## 5. Solution Overview

One responsive local web workspace with six capabilities (brief §4 A–F): Job Acquisition · Candidate Intelligence (master profile = source of truth + CV repository) · AI Job Intelligence · AI Application Generation · Gmail Integration · Career Management (history in MVP; pipeline/analytics/reminders = Should).

**Main flow:** Capture → Analyze → Check Duplicate → Match Candidate → Select CV → Generate → Review → Gmail Draft / Send → Track.

**Key design rules (confirmed):** auto-process on capture; **never auto-send, never mass-apply**; recruiter instructions outrank defaults; language follows vacancy, tone professional/concise by default, user-overridable; never fabricate candidate facts; duplicate **merge requires explicit user confirmation** and preserves originals; email body ≠ cover-letter attachment — generate cover letter only when instructions warrant (or user requests).

## 6. Success Metrics

Baselines do not exist yet (personal tool). First-week instrumentation task: time 5 real applications end-to-end before judging targets. 🔶

| Metric | Type | Baseline | Target (measure after 20 applications) |
|---|---|---|---|
| Capture→review-ready draft time | Primary | 🔵 measure wk 1 | ≤5 min median 🔶 |
| Applications sent/week | Secondary | 🔵 | +50% vs baseline 🔶 |
| Draft acceptance (sent with ≤ minor edits) | Secondary | — | ≥70% 🔶 |
| Fabricated-claim incidents in sent mail | Guardrail | 0 tolerated | 0; any incident = stop-and-fix |
| Duplicate applications sent | Guardrail | — | 0 |
| AI cost / application | Secondary | — | ≤ budget cap set in settings (§7) |

## 7. User Stories & Requirements

### Epic hypothesis
We believe capture→auto-analyze→generate→review→Gmail in one workspace cuts per-application effort ≥50% because transfer, re-contextualization, and CV selection are automated, while explicit approval and claim-validation keep applications truthful. Measured by §6 primary metric over the first 20 real applications.

### Functional requirements (MoSCoW)
| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Master candidate profile CRUD (personal, education, experience, skills, projects, certifications, orgs); single source of truth for generation | Must |
| FR-02 | CV repository: upload/store multiple versions, category/tags, active flag | Must |
| FR-03 | Capture job: paste text, URL fetch, image/screenshot (vision OCR), PDF upload; store raw source verbatim | Must |
| FR-04 | Structured extraction: company, title, location/type, description, requirements, recruiter email, application instructions, language, deadline | Must |
| FR-05 | Duplicate detection (normalized title+company+URL/text similarity); **confirm-before-merge** dialog; never overwrite originals | Must |
| FR-06 | Fit analysis: skill/experience match, requirement gaps, priority recommendation — with reasons shown | Must |
| FR-07 | AI CV recommendation with rationale; user can override | Must |
| FR-08 | Generate subject + email body (+ cover letter when warranted/requested) from profile + matched evidence + recruiter instructions; language/tone overrides | Must |
| FR-09 | Regenerate/edit draft; preserve user edits across regeneration ⚠️ (see OQ-4) | Must |
| FR-10 | Application Editor: recipient, subject, body, cover letter, attachments — all editable pre-send | Must |
| FR-11 | Gmail OAuth (Desktop client, loopback), encrypted token storage, disconnect/revoke | Must |
| FR-12 | Create Gmail Draft (with attachments) from editor | Must |
| FR-13 | Send via Gmail **only** on explicit per-send approval click | Must |
| FR-14 | Application history: every capture/generation/send attempt + final sent content snapshot | Must |
| FR-15 | Pipeline board (statuses), notes | Should |
| FR-16 | Follow-up reminders (date-based, local) | Should |
| FR-17 | Analytics (counts by status/company, response rate) | Should |
| FR-18 | Copy-ready pack (copy subject/body/cover letter, download attachments list) for portal applications | Should→**recommend Must** (see §4 challenge) |
| FR-19 | Application quality check (missing recipient/instructions conflicts, length, placeholders) | Should |
| FR-20 | Attachment recommendations beyond CV | Should |

### Non-functional requirements
| ID | Requirement |
|---|---|
| NFR-01 | Local-only run: single localhost app + local DB/files; works offline except AI/Gmail calls |
| NFR-02 | Privacy: no candidate data to third parties beyond chosen AI provider (minimized payloads); API keys server-side only; tokens encrypted at rest (never plaintext) |
| NFR-03 | Truthfulness: generated claims must cite profile facts; validator flags unsupported claims before draft creation |
| NFR-04 | Explainability: fit/CV/priority show reasons, not just scores |
| NFR-05 | Cost/token efficiency: per-call + monthly budget caps, usage log (provider+model+effort per call), hard stop at cap; **reasoning effort hard-capped at `medium` for every goal/provider/model (D-8)** — requests above medium are clamped with a warning, never executed |
| NFR-06 | Reliability: AI/Gmail failures never lose captured source or user edits; queued jobs retryable; idempotent draft creation |
| NFR-07 | Backup/export: full DB + files export (zip/JSON), manual deletion per record, backup-before-migration |
| NFR-08 | Performance: capture→draft-ready ≤60s p50 🔶 on typical posting |
| NFR-09 | Responsive UI (mobile capture/review usable); accessible labels |

### User stories (Given-When-Then, excerpt — full set in backlog §11)

**US-1 Capture & auto-process.** As applicant, I paste a posting so a draft is prepared without manual steps.
- G: profile complete, AI configured · W: I capture text/URL/image/PDF · T: job extracted, duplicate check run, fit+CV+draft generated (or failure state with raw source preserved and retry), job appears in workspace.

**US-2 Duplicate guard.** G: a likely duplicate exists · W: I capture a similar posting · T: I see both records side-by-side and must explicitly choose Merge / Keep separate; originals never overwritten.

**US-3 Truthful generation.** G: profile has no evidence for a required skill · W: draft generates · T: gap is listed in fit analysis and the draft does **not** claim the skill; unsupported-claim validator passes before Gmail draft creation.

**US-4 Review & approve.** G: draft ready · W: I edit recipient/subject/body/attachments then click "Send" or "Create Gmail Draft" · T: exactly that action occurs once, snapshot stored in history; no path sends without this click.

**US-5 Recruiter instructions win.** G: posting says "Subject must be ref X; attach cover letter PDF only" · W: generation runs · T: subject follows X, cover letter produced as attachment, body follows instructions; conflicts with defaults are surfaced in editor.

## 8. Out of Scope (MVP)

Auto-send/mass-apply · browser extension · email forwarding/inbound monitoring · recruiter-reply intelligence & interview tracking (Future) · multi-user/SaaS, billing, hosted deployment · **high reasoning effort on any model (D-8 cap: medium max)** · LinkedIn/portal auto-submit · *(Challenge:)* standalone mobile app. ~~Multi-AI-provider UI~~ → now in scope as dynamic per-capability provider configuration (D-7); a polished provider-management UI remains post-MVP, env/settings config suffices for MVP.

## 9. Dependencies & Risks

| Risk | Impact | Mitigation |
|---|---|---|
| URL fetch blocked by JS-heavy/anti-bot job boards (LinkedIn etc.) | Capture fails for key sources | Text/image/PDF fallback always available; graceful "fetch failed → paste text" state; no scraping promises |
| AI hallucinated/fabricated claims | Reputational harm | Source-of-truth profile only, claim validation (NFR-03), user approval, audit snapshot |
| Gmail scopes/verification friction | OAuth blocked/delayed | Desktop-app client + loopback (confirmed §Decision Log); least scopes (`gmail.compose`+`gmail.send` — note: send needs its own scope, `.../auth/gmail.send`); separate future decision for read scope |
| Cost runaway | $$ | Budget caps, usage log, vision only on image inputs, cached profile context |
| Local data loss / credential theft | Privacy | Encrypted tokens (OS keychain or env-held key file, 0600), export/backup, localhost-only binding |
| **Value risk:** most applications are portal-based, not email | Core flow unused | FR-18 copy-ready pack; validate via OQ-2 |

**Dependencies:** At least one configured AI provider key (OpenAI and/or Gemini — dynamic, D-7) + budget; Google Cloud project w/ Gmail API enabled; user-supplied profile/CVs.

## 10. Open Questions & Decision Log

| ID | Question / Decision | Owner | Status |
|---|---|---|---|
| OQ-1 | Discovery evidence & baseline timings (§2/§6) | User | 🔵 Open — attach notes |
| OQ-2 | What % of target postings accept email vs portal-only? | User | ✅ Instrumented 2026-12-23: Copy-pack now logs a `copy_pack` application (idempotent per draft); `/applications` shows channel share (Gmail sent / drafts / portal). Answer emerges from first ~20 logged applications |
| OQ-3 | Cover-letter default: only when instructed, or always? | User | 🔶 Working rule: instructed-or-requested |
| OQ-4 | Regeneration vs preserving manual edits (full replace / patch?) | User+Eng | ✅ Resolved 2026-12-23: "Regenerate all" + per-section regen (subject/body/coverLetter) — untouched sections keep manual edits verbatim (merged server-side, then re-validated) |
| OQ-5 | Duplicate threshold & fuzzy-match behavior | Eng | 🔵 Open — spike (§11) |
| D-1 | **Stack: Next.js + SQLite, local single-process** | User | ✅ Confirmed 2026-12-22 |
| D-2 | ~~AI: OpenAI only~~ **SUPERSEDED by D-7** | User | Superseded 2026-12-22 |
| D-7 | **AI integrations are dynamic/multi-provider:** provider resolved at runtime per capability (extract/vision/fit/generate/validate) via settings→env→default→fallback chain; OpenAI + Gemini implemented in spike, interface in `lib/ai/`; adding/swapping a provider = config + one adapter class, no caller changes. *(Overrides brief §7 "one provider/no multi-provider" — user-changed plan.)* | User | ✅ 2026-12-22 |
| D-8 | **Effort pipelines, capped at medium:** reasoning effort is smart-mapped per goal (see table in architecture §4.1), bumped only by input complexity, and **hard-capped at `medium` — `high`/`xhigh`/`max` are clamped, never allowed**, for token efficiency. Effort is chosen by goal, never by caller/model defaults. | User | ✅ 2026-12-22 |
| D-9 | **Local efficiency layer:** user's tuned Ollama model `job-assistant-e4b:latest` (Gemma 4 E4B Q4_K_M) is the default **sub-agent** for low-effort structured goals (`extract`, `validate`); cloud providers stay **main agent** for `generate`/`fit`/`vision`. Routing is env-flippable per capability (`AI_<CAP>_PROVIDER`), fallback chain recommended `openai,gemini,ollama`. Live S2 retest: schema-constrained `format` ✅ passes (all fields correct, tuned and base models identical) but ~80s on CPU — extraction must run as async background job (architecture §3.1), latency A/B deferred to Slice 1. See spike.md S2 retest. | User | ✅ 2026-12-22 |
| D-3 | **Gmail: Desktop OAuth client, loopback `http://127.0.0.1:<port>/oauth/callback`, tokens encrypted at rest; no read scope in MVP** | User | ✅ Confirmed |
| D-4 | No auto-send; explicit approval per send | Brief | ✅ Confirmed |
| D-5 | Duplicate merge requires confirmation; originals preserved | Brief | ✅ Confirmed |
| D-6 | Slice 0 spike scaffolded (`docs/spike.md`); OQ-3/OQ-4/OQ-5 proceed as working assumptions above until spike results land | User | ✅ 2026-12-22 |

### Ambiguities/conflicts found in brief (not silently resolved)
1. §4F lists interview tracking/analytics/reply classification vs MVP Should/Future — resolved by §6 MoSCoW (history Must; rest Should/Future). Brief §4 is a capability catalogue, not MVP scope.
2. "Hybrid AI" (§7) vs "one primary provider / no multi-provider" — **plan changed by user (D-7/D-8):** dynamic multi-provider routing per capability + goal-based effort pipelines capped at medium. Brief §7 constraint is overridden explicitly, recorded in Decision Log; effort cap preserves its cost intent.
3. Gmail "minimum scopes" vs send+draft: `gmail.compose` covers drafts, `gmail.send` needed to send — both requested at connect time; read scope deferred (separate consent later).
4. Localhost binding: must bind `127.0.0.1` only — default Next.js dev binding must be pinned, else credentials exposed on LAN.

## 11. MVP Roadmap & Implementation Backlog (MoSCoW, estimates = ideal days, 1 dev 🔶)

| Slice | Scope | Est. | Depends on |
|---|---|---|---|
| 0 Spike | URL-fetch reality check on 5 real boards; vision extraction on 3 screenshots; duplicate-match threshold | 2–3d | — |
| 1 Foundations | Next.js app skeleton, SQLite+Prisma schema, local file storage, profile CRUD | 3–5d | 0 | ✅ **DONE 2026-12-22** (Prisma 6 pinned — v7/v8 CLI breaking changes avoided; schema: User/Profile+6 child tables/Cv/Job/Duplicate/Fit/Draft/Attachment/Application/Gmail×2/FollowUp/Note/Settings/AiUsageLog; `/api/profile` GET+PUT full-replace for skills/experience; `/profile` page; `deadline` added to extraction+Job per S3 finding). ⚠️ DB currently contains a "Test User" smoke-test profile — overwrite via UI. Education/projects/certs/orgs CRUD UI deferred to Slice 2 polish (tables exist) |
| 2 CV repository | Upload, tag, store, list | 2d | 1 | ✅ **DONE 2026-12-22** — `POST/GET /api/cvs` (pdf/doc/docx ≤10MB validation, randomized stored names under `data/files/cvs/`), `PATCH` (category/tags/single-default invariant), `DELETE` (record+file), `GET /api/cvs/[id]/file` download; `/cvs` page (upload form, list, set-default, edit tags, delete). Verified live against running server incl. .exe rejection + cleanup |
| 3 Capture+Extract | Text/URL/image/PDF → structured job via dynamic AI registry (provider/model per capability, effort pipelines capped at medium — `lib/ai/`) | 5–7d (+1–2d vs single-provider: registry/fallback testing) | 1 | ✅ **DONE 2026-12-22** — `POST /api/jobs` (text/url JSON with blocked/js-shell guidance, multipart image/pdf ≤15MB, sharp downscale ≤1024px, unpdf text layer w/ vision fallback for scanned), async `processJob` (extract → AiUsageLog → dedupe flagging), `GET /api/jobs`+`/[id]` (poll, duplicates, retry), `/jobs` + `/jobs/[id]` pages. Verified live: text→extracted (deadline captured), Indeed URL→422 guidance, Esa Sampoerna image→extracted via local vision. Routing fix: vision is now **local-first** (S3-proven), Gemini fallback; `.env AI_FALLBACK_PROVIDERS=gemini,ollama,openai` |
| 4 Intelligence | Duplicate detection+confirm UI, fit analysis, CV recommendation | 3–4d | 3 | ✅ **DONE 2026-12-23** — `POST /api/jobs/[id]/analyze` (async: fit via capability `fit` cloud→local fallback at medium effort, CV recommendation via local `validate` routing; tolerant normalizer for local-model output variance: 0–1 scores, capitalized priority, `job_fit_analysis` wrapper/`requirements_coverage` mapping; fallback chain merged with defaults so stale `.env` can't strand calls), `POST /api/duplicates/[id]` (merged=archive older only, separate=restore status; never overwrites), job-detail UI (score/priority/matched-with-evidence/gaps/CV rationale, duplicate merge/separate buttons). Verified live: Acme job → score 40/low, matched TS+PostgreSQL verbatim, gaps Node/Redis/REST, CV rationale correct; duplicate capture → `duplicate_review` → separate → restored. Dev-server webpack cache corruption encountered → restarted clean (log: `/tmp/opencode/dev-server.log` for agent-started instance) |
| 5 Generation | Subject/body/cover letter, claim validation, editor, regenerate | 4–6d | 4 | ✅ **DONE 2026-12-23** — `POST /api/jobs/[id]/generate` (async; main-agent generation at medium effort w/ fallback, recruiter-instruction priority + no-fabrication rules, language/tone overrides, cover letter only when required/requested, versioned drafts, recipient prefilled), claim validator (local, low effort) storing per-draft `validation` JSON shown as warnings in UI, `PATCH` editor autosave-on-blur, job-detail *Application draft* panel. Verified live: Acme draft v1 — REF-format subject, truthful body, validator flagged 2 borderline claims conservatively |
| 6 Gmail | OAuth desktop flow, encrypted tokens, draft create, explicit send, attachments | 3–5d | 5 (can parallel 4–5) | ✅ **DONE 2026-12-23** — `lib/gmail.ts` (MIME builder w/ attachments, draft/send/revoke), real callback storing encrypted token in DB (`GET/POST/DELETE /api/gmail`, `/settings` page; spike token file honored as fallback source), `POST /api/jobs/[id]/send` guards (recipient/subject/body required, claim-validation blocks send unless explicit override, per-action only — no auto-send path exists), default-CV attachment + cover-letter attachment, Application+GmailMessage+snapshot audit records, editor UI (Create Gmail Draft / Send via Gmail w/ confirm + unsupported-claims override checkbox). Verified live: status=spike-token-file connected, draft without override→409, with override→draft created (`r-6408296857918572195`, CV attached), job→`draft_created`. Send path implemented but deliberately not exercised in tests (user-only action) |
| 7 Tracking | History snapshots, pipeline statuses, notes | 2d | 6 | ✅ Review center added 2026-12-23: `/review` (tabs: To review / Gmail drafts created / Applied-sent; bulk-select ready drafts → bulk Gmail draft creation via `POST /api/review` with per-job results, claim-validation guard skips flagged drafts; per-item Send with confirm+override; bulk-send intentionally absent per no-mass-apply D-4) + Applications tracking (statuses, follow-ups, notes, analytics) | ✅ **CORE DONE 2026-12-23** — `GET /api/applications` + `PATCH /api/applications/[id]` (status pipeline: draft_created→sent→replied→interview→rejected→archived), `/applications` page (counts by status, filter, per-row status select, Gmail IDs, job links), job-detail *Sent mail & drafts* panel with per-application status selects, home *Applications* card, **Copy application pack** button (FR-18: clipboard-ready subject/body/cover for portal-only jobs). Deferred (Should): follow-up reminder UI/API, notes UI, analytics charts — DB tables (`FollowUp`, `Note`) exist | ✅ **SHOULD ITEMS DONE 2026-12-23** — follow-ups (`POST /api/applications/[id]/followups`, `PATCH/DELETE /api/followups/[id]`: create, complete-toggle, overdue highlighting + count), notes (`POST /api/applications/[id]/notes`), analytics header on `/applications` (total/sent/response-rate %, overdue count, pipeline distribution bar). Verified live incl. cleanup |
| Should (post-MVP) | FR-15–20, reminders, analytics, quality check, FR-18 | 5–8d | 7 |

Critical path: 1→3→5→6. Gmail spike (scope/consent screen behavior for unverified personal app) should run in Slice 0 — unverified apps get refresh tokens fine for own-account use but token expiry/7-day refresh-token revocation for "published=testing" mode must be handled (reconnect UX).

## 12. Information Architecture & Domain Model

**Screens:** Dashboard (recent jobs, pipeline counts) · Jobs (list→detail workspace) · Job Detail (source, extracted facts, fit, draft editor, attachments, Gmail actions, history) · Profile (master profile sections) · CVs · Settings (AI model/budget, Gmail connect, backup/export, data deletion).

**Entities:** `User`(singleton MVP, seam for SaaS) · `CandidateProfile` (1–1 user; sections education/experience/skills/projects/certs/orgs as child rows or JSON — recommend child rows for citable facts) · `CvDocument` (file ref, tags, isDefault) · `Job` (rawSource, sourceType, extracted fields, language, status, capturedAt) · `JobDuplicateLink` (pair, similarityScore, resolution: merged/separate, decidedAt) · `FitAnalysis` (score, matched[], gaps[], priority, rationale, modelRunId) · `ApplicationDraft` (subject, body, coverLetter, recipient, language, tone, version) · `Attachment` (cvDocumentId|file, kind) · `GmailAccount` (email, encrypted refreshToken, scopes, connectedAt) · `GmailMessage` (draftId/sentId, action, snapshot) · `Application` (job+draft lineage, status, sentAt, channel) · `FollowUp` · `AiUsageLog` (provider, model, tokens, cost, jobId, operation) · `Note`.

ER sketch: User 1—1 Profile · User 1—* CvDocument · Job *—1 FitAnalysis · Job 1—* Draft · Draft *—* Attachment · Job 1—* Application 1—* GmailMessage · DuplicateLink connects Job↔Job.

## 13. Self-Assessment

- **Strongest:** §5/§7 scope discipline — MVP vs Should/Future is explicit, guardrails (no auto-send, no fabrication) are testable.
- **Weakest:** §2/§6 evidence — no discovery artifacts or baselines in brief; targets are 🔶.
- **Top assumptions to validate:** A1 email-channel share (OQ-2); per-application effort baseline; URL-fetch success rate per board (Slice 0 spike).
- **Next step:** Resolve OQ-1/OQ-2 with a 1-week manual log, and run Slice 0 spike before committing Slice 3 estimates.

---
*Architecture, AI/Gmail/security design: see `architecture-proposal.md`.*
