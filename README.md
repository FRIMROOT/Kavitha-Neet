# Kavitha NEET AI

The 2.0 upgrade adds official syllabus browsing with topic-level practice, five training levels and optional adaptive practice. See the [implementation progress](docs/IMPLEMENTATION_PROGRESS.md), [content audit](docs/EDUCATIONAL_CONTENT_AUDIT.md) and [migration instructions](docs/DATABASE_MIGRATION.md) for local and production status.

**Tagline:** Learn. Practice. Improve. Achieve.

A production-oriented, AI-powered NEET UG preparation platform built with **Next.js (App Router, TypeScript)**, **Tailwind CSS v4**, **Firebase** (Auth, Firestore, Storage, Cloud Functions, Cloud Scheduler), and **Dual Google Gemini AI Engines** (`@google/genai`).

## Key Capabilities

- **Daily Full NEET Mock Examination (180 Questions / 720 Marks):**
  - 45 Physics + 45 Chemistry + 90 Biology (Botany & Zoology) rendered as a continuous 2-column digital question booklet.
  - Non-negotiable server-authoritative timing: **120 minutes main** + **30 minutes grace period** → automatic lock & redirect to OMR upload at 150 minutes.
  - **Physical Printed OMR Workflow:** Standardized 3-page A4 OMR PDF generator + Sharp server-side preprocessing + Gemini Vision OMR recognition with ambiguous-bubble review + deterministic backend scoring (`+4 / -1 / 0`).
  - **Weekly Skip Rules (`Asia/Kolkata`):** Max 3 skips Mon–Sat, resets Monday 00:00 IST, Sunday strictly mandatory, atomic Firestore transactions.
- **Dual Gemini AI Engines (Server-Only):**
  - **Core Exam AI (`GEMINI_EXAM_API_KEY`):** Question factory + independent verification solver, OMR vision parsing, full-exam wrong-answer teaching.
  - **Learning AI (`GEMINI_LEARNING_API_KEY`):** Daily 20-Q quiz, quick/subject/chapter tests, Personal AI Teacher (text, animated voice orb, image doubts in English/Tamil/Tamil-English), AI Study Planner.
- **Self-Running Automation & Guardian Monitor:**
  - Automated question bank maintenance, reserve paper assembly, daily quiz/revision prep, and PYQ source discovery on `Asia/Kolkata` cron schedules.
  - Guardian dashboard displaying real student mastery, attendance, skip history, dual AI token/cost/budget telemetry, question bank health, and automation status.

## Quick Start

1. Copy `.env.example` to `.env.local`, configure Firebase and Gemini, and set `ALLOWED_LOGIN_EMAILS` to the authorized student sign-in address. Keep `.env.local` private.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run development server:
   ```bash
   npm run dev
   ```
4. Run tests:
   ```bash
   npm run test:unit
   npm run test:integration
   ```

## Documentation

Comprehensive architecture, schema, AI prompt, OMR, security, testing, and deployment guides live in [`docs/`](./docs/):
- [`docs/PRODUCT_REQUIREMENTS.md`](./docs/PRODUCT_REQUIREMENTS.md)
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- [`docs/DATABASE_SCHEMA.md`](./docs/DATABASE_SCHEMA.md)
- [`docs/AI_ARCHITECTURE.md`](./docs/AI_ARCHITECTURE.md)
- [`docs/AI_PROMPTS.md`](./docs/AI_PROMPTS.md)
- [`docs/EXAMINATION_RULES.md`](./docs/EXAMINATION_RULES.md)
- [`docs/OMR_SYSTEM.md`](./docs/OMR_SYSTEM.md)
- [`docs/UI_DESIGN_SYSTEM.md`](./docs/UI_DESIGN_SYSTEM.md)
- [`docs/AUTOMATION.md`](./docs/AUTOMATION.md)
- [`docs/SECURITY.md`](./docs/SECURITY.md)
- [`docs/API_USAGE.md`](./docs/API_USAGE.md)
- [`docs/TESTING.md`](./docs/TESTING.md)
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- [`docs/IMPLEMENTATION_PROGRESS.md`](./docs/IMPLEMENTATION_PROGRESS.md)
