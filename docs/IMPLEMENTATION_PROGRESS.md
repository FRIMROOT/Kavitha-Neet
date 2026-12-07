# Kavitha NEET AI — Implementation Progress Log

Last Updated: 2026-12-07 IST

## Current release status

See the [maintenance guide](AUTOMATION.md) for the current private beta workflow and backlog.

## Earlier 2.0 workspace checkpoint

**Live question-bank rollout, 7 December 2026:** Eligible inventory grew from 197 to 534. The first quota-complete harder mock was published for 8 December IST and verified against all 180 keys. See [live inventory and rollout verification](QUESTION_INVENTORY.md). The table below records the earlier local implementation checkpoint.

| Area | Status | Verification or remaining work |
| --- | --- | --- |
| Baseline audit and project instructions | Implemented | Read-only live inventory and published-paper overlap documented in the [content audit](EDUCATIONAL_CONTENT_AUDIT.md). |
| Official syllabus and chapter practice | Implemented locally | 50 units, 42 app chapter groups, 135 topics and 511 subtopics. Read-only Firestore inspection confirmed all 34 previous chapter IDs will be merged and eight IDs added. |
| Question generation and scientific checks | Initial implementation | Topic-scoped prompts, five evidence-based levels, separate solver explanations, code-level exclusions and validation evidence. One in-scope L4 question passed the latest three-question live preview in memory. |
| Additional inventory and dataset imports | Partial | Four deterministic template families and 24 tested variants. Reuse evidence for external datasets and broader live replenishment remain pending. |
| Harder examination | Implemented behind a flag | Exact 180-question level quotas and topic/level gaps verified in tests. Requires calibrated live inventory and a single production assembly owner. |
| Adaptive learning | Initial implementation | Optional same-scope practice with minimum evidence and per-set difficulty selection. Broader concept mastery and benchmark-driven progression remain pending. |
| Automation and budgets | Initial implementation | Bounded scope-first generation, expiring maintenance lease, scheduler ownership switch and transactional shared request accounting. Production configuration and model-specific limits have not been applied. |
| Controlled release | Pending | Production writes, deployment, licensed imports and the higher-difficulty paper remain gated. |

The pre-2.0 history below records earlier milestones and is kept for reference.

## Milestone Status

| Phase | Scope | Status | Verification Evidence & Remaining Boundaries |
|---|---|---|---|
| Phase 1 | Project foundation, Firebase auth/roles, Lavender design system, themes, navigation, dashboard shell | **Completed (Build/Lint Verified)** | `next build`, `tsc --noEmit`, `eslint` (0 errors) passed. Live Firebase Auth sign-in requires Web App & Firestore setup in `gurudev-f047e`. |
| Phase 2 | Dual Gemini AI clients, Zod schemas, usage budgets, caching, queues, question factory & independent validator | **Completed (Code & Unit Verified; Live Gemini Untested)** | Schema, duplicate/Jaccard detection, diagram validation & option uniqueness unit tested (`tests/unit/xp-revision-validation.test.ts`). Live Gemini calls require `GEMINI_EXAM_API_KEY` & `GEMINI_LEARNING_API_KEY`. |
| Phase 3 | Daily 180-Q exam generator, continuous paper, KaTeX/SVG diagrams, fixed 120+30m timer, skip rules, printable A4 OMR & Paper PDFs, Sharp + Gemini OMR recognition, scoring, results & score adjustments | **Completed (Unit/Integration Verified; Live OMR Camera Benchmark Pending)** | Scoring (`+4/-1/0`), IST Monday reset/Sunday skip lock, `120+30m` transitions, 3-page A4 OMR PDF, Sharp column slicing & Zod OMR parsing tested (`18/18` Vitest passing). Live camera OMR recognition accuracy requires `GEMINI_OMR_MODEL` + physical sheet photos. |
| Phase 4 | Daily quiz, quick/subject/chapter/PYQ tests, AI Teacher (text, voice orb, image), progressive wrong-answer teaching resume, follow-up concept verification, mistake notebook | **Completed (Compiled; Live AI/Firestore E2E Pending)** | All routes & UI pages compiled cleanly in `next build`. Progressive exam teaching resume + follow-up `+10 XP` verification implemented in `/api/exams/[attemptId]/teaching`. |
| Phase 5 | Spaced revision, AI study planner, automatic goal sync, live chapter mastery, Recharts analytics, XP/levels/achievements evaluator, streaks, scoreboard | **Completed (Unit Verified; Live Firestore E2E Pending)** | Streaks, all 14 achievement evaluators, quadratic XP levels, and spaced repetition intervals (`1/3/7/14/30d`) verified in Vitest (`tests/unit/progress-sync.test.ts`, `tests/unit/xp-revision-validation.test.ts`). |
| Phase 6 | Firebase scheduled functions (`Asia/Kolkata`), PYQ source discovery, reserve exams (`AI_RESERVE_EXAM_DAYS`), fault resolution & score adjustments, guardian monitor | **Completed (Compiled; Blaze Deployment Pending)** | Cloud Functions (`functions/`) compiled with `tsc`. Reserve exam assembly & guardian report resolution (`/api/guardian/reports`, `score-adjuster.ts`) implemented. Requires Firebase Blaze plan + secrets to deploy. |
| Phase 7 | Unit/integration/E2E tests, safe PWA service worker (`public/sw.js`), docs, production build | **Partially Verified (Local Checks Passing; Live Cloud/AI Pending)** | `eslint` (0 errors), `tsc --noEmit`, `18/18` Vitest unit/integration tests, Playwright E2E (`1/1` passing in Chromium), and `next build` (47 routes) verified. Live Firebase Emulator rules tests (requires JDK 17+), live Firebase deployment (`gurudev-f047e` Firestore/Auth/Storage setup), and live Gemini accuracy benchmarks remain unexecuted until credentials/services are provisioned. |

## Historical follow-ups recorded before Firebase verification
1. **Firebase Project `gurudev-f047e` Provisioning:** Register a Web App, enable Authentication (Email/Password + Google), create `(default)` Cloud Firestore database, enable Cloud Storage, and generate Service Account credentials for `.env.local`.
2. **Deploy Security Rules & Indexes:** Run `firebase.cmd deploy --only firestore:rules,firestore:indexes,storage` once Firestore & Storage are enabled.
3. **Live Cloud & AI Benchmarks:** Run authenticated Playwright flows and execute Gemini question & OMR accuracy benchmarks once Firebase services and `GEMINI_EXAM_API_KEY` / `GEMINI_LEARNING_API_KEY` are configured in `.env.local`.
