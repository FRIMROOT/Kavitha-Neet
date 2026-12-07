# Kavitha NEET AI — Backend & Security Audit Report

**Audit Date:** 2026-12-06 IST  
**Scope:** Firebase Auth, Firestore/Storage security rules, server-side authorization, dual Gemini AI clients, answer-key isolation, exam timers, weekly skip transactions, OMR upload/recognition, deterministic scoring, XP ledger integrity, AI queues/caching, and Cloud Functions.

---

## 1. Passed Security & Architecture Checks
- **Server-Side Token & Role Verification:** All protected API endpoints call `authenticateRequest()` ([auth-guard.ts](file:///d:/gurudev/src/lib/firebase/auth-guard.ts)) which verifies Firebase ID tokens with revocation checking (`verifyIdToken(token, true)`), reads authoritative `users/{uid}.role` from Firestore (never trusting client-supplied role parameters), and verifies `guardianLinks/{guardianId}_{studentId}` for guardian queries.
- **Dual Gemini Client Isolation:** `GEMINI_EXAM_API_KEY` ([exam-client.ts](file:///d:/gurudev/src/lib/ai/clients/exam-client.ts)) and `GEMINI_LEARNING_API_KEY` ([learning-client.ts](file:///d:/gurudev/src/lib/ai/clients/learning-client.ts)) remain strictly server-only (`NEXT_PUBLIC_` never used), enforce Zod-backed JSON schemas, timeouts, exponential backoff + jitter, and separate internal daily budget reservations (`100/day` Exam, `150/day` Learning) with 20% capacity reserved for critical exam evaluation ([gemini-runner.ts](file:///d:/gurudev/src/lib/ai/shared/gemini-runner.ts)).
- **Answer-Key Isolation:** `questionAnswerKeys` and `examAnswerKeys` have `allow read, write: if false;` in [firestore.rules](file:///d:/gurudev/firestore.rules). OMR recognition ([omr-processor.ts](file:///d:/gurudev/src/lib/omr/omr-processor.ts)) never receives answer keys, and blind question validation ([question-factory.ts](file:///d:/gurudev/src/lib/ai/exam/question-factory.ts)) withholds the generator's `correctOption`.
- **Fixed Examination Timer & Weekly Skip Rules:** Server-computed `startedAt`, `mainDeadline` (`+120m`), and `finalDeadline` (`+150m`) enforce `in_progress` → `grace_period` → `awaiting_omr` transitions even across refreshes or inactive tabs ([ist-clock.ts](file:///d:/gurudev/src/lib/scheduling/ist-clock.ts), [exam-lifecycle.ts](file:///d:/gurudev/src/lib/scheduling/exam-lifecycle.ts)). Weekly 3-skip allowance resets Monday 00:00 IST, blocks Sunday skips, and executes inside Firestore transactions (`skipRecords/{uid}_{weekKey}`).
- **Deterministic Scoring & Caching:** Scoring uses pure backend `+4 / -1 / 0` logic ([scoring-engine.ts](file:///d:/gurudev/src/lib/scoring/scoring-engine.ts)) with zero Gemini calls; wrong-answer explanations cache cleanly by `questionId_v{ver}_opt{sel}_{lang}`.

---

## 2. Issues Identified & Fixed During Audit

| # | Severity | Component | Issue Found | Fix Implemented |
|---|---|---|---|---|
| 1 | **High** | [firestore.rules](file:///d:/gurudev/firestore.rules) & [exams/pdf/route.ts](file:///d:/gurudev/src/app/api/exams/pdf/route.ts) | Students could read future/reserve `exams` docs directly in Firestore or download `?examId=` PDFs before starting today's exam; Greek/math symbols could crash WinAnsi PDF encoding. | Restricted `exams` client reads to guardians only; `/api/exams/pdf` now verifies an active/completed `examAttempts` record for students and transliterates non-WinAnsi symbols safely. |
| 2 | **High** | [teacher/route.ts](file:///d:/gurudev/src/app/api/teacher/route.ts) | `GET`/`POST /api/teacher` did not verify ownership of `conversationId` against `auth.user.uid` (IDOR). | Enforced `teacherConversations/{convId}.studentId === auth.user.uid` on both `GET` and `POST`, and filtered `teacherMessages` by `studentId`. |
| 3 | **High** | [functions/src/scheduled/daily-jobs.ts](file:///d:/gurudev/functions/src/scheduled/daily-jobs.ts) | `dailyExamAssembler` Cloud Function wrote `exams/{examId}` without writing `examAnswerKeys/{examId}`, which would break scoring for Cloud-Function-assembled papers. | Updated `dailyExamAssembler` to fetch `questionAnswerKeys` for all 180 selected questions and atomically commit `examAnswerKeys/{examId}` in a batch. |
| 4 | **High** | [exams/omr/upload/route.ts](file:///d:/gurudev/src/app/api/exams/omr/upload/route.ts) & [exam-lifecycle.ts](file:///d:/gurudev/src/lib/scheduling/exam-lifecycle.ts) | Concurrent OMR uploads could race; `finalizeAndScoreExamAttempt` allowed scoring without prior OMR upload (`omrUploadIds`); upload trusted client MIME without verifying decoded bytes. | Added atomic Firestore transaction lock (`recognizing`), Sharp decoded image format validation, `review_required`/`omr_uploaded` + `omrUploadIds.length > 0` enforcement, and transactional XP updates. |
| 5 | **High** | [quizzes/route.ts](file:///d:/gurudev/src/app/api/quizzes/route.ts) | `PUT /api/quizzes` checked completion outside a transaction (XP double-add race), did not validate submitted `questionId`s against `quizData.questionIds`, and overwrote multi-question mastery increments for the same chapter. | Added strict `questionIds` membership/uniqueness check, wrapped completion + XP update in `db.runTransaction`, and aggregated chapter mastery counts in a `Map` before writing. |
| 6 | **Medium** | [firestore.rules](file:///d:/gurudev/firestore.rules) | `aiExplanations` allowed any signed-in read directly; `questionReports` allowed direct client `create` bypassing Zod/quarantine logic. | Restricted `aiExplanations` client reads to guardians (students read via gated post-attempt APIs) and locked `questionReports` client writes to server API only. |
| 7 | **Medium** | [exam-lifecycle.ts](file:///d:/gurudev/src/lib/scheduling/exam-lifecycle.ts) | Consumed reserve exam papers kept `isReserve: true`, risking duplicate assignment on future days, and client-supplied `examId` wasn't validated for today/reserve eligibility. | Validated `requestedExamId` eligibility and atomically cleared `isReserve: false` when assigned in `startExamTransaction`. |
| 8 | **Medium** | [bootstrap/route.ts](file:///d:/gurudev/src/app/api/admin/bootstrap/route.ts) & [cron/daily/route.ts](file:///d:/gurudev/src/app/api/cron/daily/route.ts) | Secret comparisons used `!==` instead of constant-time comparison; re-running bootstrap overwrote existing user `totalXp`/`level`. | Implemented SHA-256 + `crypto.timingSafeEqual` in [sanitize.ts](file:///d:/gurudev/src/lib/security/sanitize.ts) and preserved existing `totalXp`/`level`/`createdAt` on bootstrap re-runs. |
| 9 | **Low** | [gemini-runner.ts](file:///d:/gurudev/src/lib/ai/shared/gemini-runner.ts) | Failed/deferred Gemini calls updated `aiUsage` but did not persist durable records in `aiJobs`. | Added `aiJobs` persistence on retry exhaustion / budget deferral. |

---

## 3. Unresolved Risks & External Configuration Requirements
1. **In-Memory API Rate Limiter ([auth-guard.ts](file:///d:/gurudev/src/lib/firebase/auth-guard.ts)):** Uses a per-instance `Map` (`checkRateLimit`). In horizontally scaled serverless deployments, per-instance memory is not shared across instances; production deployments should pair this with Cloud Armor, Upstash Redis, or Firebase App Check enforcement.
2. **Firebase Project `gurudev-f047e` Provisioning:** Cloud Firestore (`firestore.googleapis.com`), Web App SDK registration, Authentication providers (Email/Password + Google), Cloud Storage, and Service Account credentials are not yet enabled in `gurudev-f047e`. Once enabled, deploy rules/indexes via `firebase.cmd deploy --only firestore:rules,firestore:indexes,storage`.
3. **Firebase Local Emulator Rules Testing:** JDK 17+ is not installed on this workstation, so Firestore/Storage rules unit tests against the local Firebase Emulator Suite could not execute locally.
4. **Live Gemini Accuracy Benchmarks:** Question validator precision and physical camera OMR recognition benchmarks require live `GEMINI_EXAM_API_KEY` and `GEMINI_LEARNING_API_KEY` keys in `.env.local`.

---

## 4. Verification Summary (Post-Fix)
- `npm.cmd run lint`: **Passed** (`0` errors).
- `npm.cmd run typecheck`: **Passed** (`0` TypeScript errors).
- `npm.cmd run test`: **Passed** (`7` Vitest suites, `20/20` tests passing including new [security.test.ts](file:///d:/gurudev/tests/unit/security.test.ts)).
- `npm.cmd --prefix functions run build`: **Passed** (`tsc` exit code `0`).
- `npm.cmd run test:e2e`: **Passed** (`1/1` Playwright Chromium test passing).
- `npm.cmd run build`: **Passed** (Next.js 16 production build compiled all `47` routes).
