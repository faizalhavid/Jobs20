# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A single job seeker managing their own job search from capture to application and follow-up, deployed personally on Vercel and protected by a workspace passcode/env secret.

## Product Purpose

**Job20** turns scattered job postings (pasted text, URLs, screenshots, PDFs) into structured opportunities, evaluates fit against the user's real profile, drafts truthful tailored application emails/cover letters, and tracks applications and follow-ups in one calm, focused workspace.

## Positioning

Truthful, evidence-backed job applications without fabrication: every skill and experience claim in a generated draft is grounded in the user's verified profile and checked before sending, and nothing is ever auto-sent without explicit user confirmation.

## Operating Context

- **Core workflow (4 primary areas):**
  1. **Jobs** — capture postings (text, URL, image, PDF), view extracted details, fit analysis, and draft/send actions.
  2. **Pipeline** — unified view combining draft review, sent/drafted Gmail applications, follow-up reminders, notes, and search insights.
  3. **Profile & CVs** — candidate profile (source of truth for AI) + CV document management and default selection.
  4. **Settings** — Gmail OAuth connection, cloud AI provider configuration, workspace backup export, and access to secondary tools (such as HR Warmup practice).
- **Deployment target:** Vercel serverless (cloud AI primary for fast extraction/drafting, cloud-compatible DB such as Postgres/Turso, and cloud blob storage for CV/job uploads, replacing local SQLite + local disk + slow local Ollama defaults).

## Capabilities and Constraints

- **Cloud-first fast AI:** Extraction and drafting run fast via cloud AI providers (Gemini / OpenAI) suitable for Vercel serverless execution, with bounded effort/token usage.
- **Database optimization:** Prisma queries are indexed, batched, and projected (`select` / `include` discipline) to avoid over-fetching and polling overhead.
- **Gmail safety:** Least-privilege OAuth (`gmail.compose`, `gmail.send`, `gmail.readonly`), AES-256-GCM encrypted refresh tokens, and explicit user confirmation for every send.
- **Single-user protection:** Protected by a simple passcode/environment secret when deployed on Vercel.
- **Undecided / open:** Exact cloud DB provider choice (Neon/Vercel Postgres vs. Turso/LibSQL) and blob store (Vercel Blob vs. S3-compatible) to be confirmed before implementation.

## Brand Commitments

- **Name:** `Job20` (migrating from `Job Application Assistant` / `job-application-assistant`).
- **Tone:** Calm, direct, truthful, zero-clutter operational workspace.

## Product Principles

1. **Clarity over feature sprawl:** Consolidate overlapping screens into a tight 4-tab core workflow; secondary tools never compete with primary job actions.
2. **Fast by default:** Cloud AI and optimized DB queries keep capture-to-draft responsive within serverless constraints.
3. **Truthful by design:** Never invent candidate facts; validate claims against the profile before sending.
4. **Human-in-the-loop:** Every email send and duplicate merge requires explicit user confirmation.
