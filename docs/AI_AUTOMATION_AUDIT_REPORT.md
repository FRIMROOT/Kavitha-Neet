# Kavitha NEET AI — AI Automation System Audit Report

**Audit Date:** 2026-12-06 IST  
**Scope:** Autonomous question generation & blind validation, daily exam assembly, daily quizzes, chapter/weak-topic/mistake tests, wrong-answer teaching & caching, spaced revision, reserve exam maintenance, dual Gemini client isolation, Cloud Functions scheduling, and fault resilience.

---

## 1. Verified Dual Gemini Client Configuration
- **Core Exam AI (`GEMINI_EXAM_API_KEY`):** Isolated in [exam-client.ts](file:///d:/gurudev/src/lib/ai/clients/exam-client.ts). Used for full NEET question generation (`GEMINI_EXAM_GENERATION_MODEL`), blind independent validation (`GEMINI_EXAM_VALIDATION_MODEL`), OMR vision bubble parsing (`GEMINI_OMR_MODEL`), and full-exam wrong-answer teaching (`GEMINI_EXAM_TEACHER_MODEL`). Daily internal limit: `100` requests/day.
- **Learning AI (`GEMINI_LEARNING_API_KEY`):** Isolated in [learning-client.ts](file:///d:/gurudev/src/lib/ai/clients/learning-client.ts). Used for daily/chapter/weak-topic test replenishment (`GEMINI_LEARNING_GENERATION_MODEL`), AI Teacher text/voice/image tutoring, study planning (`GEMINI_LEARNING_TEACHER_MODEL`), and quiz wrong-answer teaching. Daily internal limit: `150` requests/day.
- Verified in [ai-automation-resilience.test.ts](file:///d:/gurudev/tests/integration/ai-automation-resilience.test.ts) that `callCoreExamAI` and `callLearningAI` instantiate `@google/genai` strictly with their respective keys and never merge or leak keys client-side.

---

## 2. Automation Workflows Audited & Gaps Fixed
1. **Zero-Guardian Autonomous Question Factory ([question-factory.ts](file:///d:/gurudev/src/lib/ai/exam/question-factory.ts), [daily-jobs.ts](file:///d:/gurudev/functions/src/scheduled/daily-jobs.ts)):**
   - **Fixed:** `questionFactoryRun` Cloud Function (01:00 AM IST) previously only executed a health ping; replaced with real low-inventory chapter lookup, batched generation, blind independent solver validation (generator's `correctOption` withheld), fingerprint deduplication, and `aiUsage` accounting.
   - **Added:** `hasAnswerLeakage(stem)` and strict `[1, 2, 3, 4]` option index validation before burning validator tokens.
2. **Daily 180-Q Exam & Reserve Paper Assembly ([exam-assembler.ts](file:///d:/gurudev/src/lib/scheduling/exam-assembler.ts), [cron/daily/route.ts](file:///d:/gurudev/src/app/api/cron/daily/route.ts)):**
   - **Fixed:** Enhanced `pickSubjectQuestions` with round-robin chapter diversity, source-type distribution targeting (`40% pyq`, `30% ncert_aligned`, `20% ai_generated`, `10% personalized_reinforcement` with automatic fallback to validated originals), and difficulty targeting (`30/50/20`).
   - **Fixed:** Enforced `Object.keys(keyMap).length === 180` completeness verification before publishing `exams/{examId}` + `examAnswerKeys/{examId}`, and added automated 7-day reserve exam maintenance in `/api/cron/daily`.
3. **Daily Quizzes, Weak-Topic Drills & Study Prep ([quizzes/route.ts](file:///d:/gurudev/src/app/api/quizzes/route.ts), [daily-jobs.ts](file:///d:/gurudev/functions/src/scheduled/daily-jobs.ts)):**
   - **Fixed:** Added `dailyQuizzes/{dateKey}` pre-assembly in `dailyLearningPrep` (04:00 AM IST) and cache reuse in `POST /api/quizzes` (`mode: "daily_quiz"`).
   - **Fixed:** Implemented real `weak_topics` (`masteryStats < 65%`) and `mistakes` (`mistakeRecords`) question selection in `POST /api/quizzes` before invoking Learning AI fallback generation.
4. **Wrong-Answer Teaching Caching & Partial Survival ([wrong-answer-teacher.ts](file:///d:/gurudev/src/lib/ai/exam/wrong-answer-teacher.ts)):**
   - **Fixed:** Batched Firestore cache lookups (`db.getAll`) keyed by `questionId_v{version}_opt{selected}_{language}` and preserved cached + completed batch results if a subsequent batch encounters API quota exhaustion or transient outages.
5. **Guardian Telemetry for Queued/Failed Jobs ([guardian/overview/route.ts](file:///d:/gurudev/src/app/api/guardian/overview/route.ts), [ai-monitor/page.tsx](file:///d:/gurudev/src/app/guardian/ai-monitor/page.tsx)):**
   - **Fixed:** Surfaced `queuedExamJobs` and `queuedLearningJobs` from `aiJobs` in the Guardian AI Monitor.

---

## 3. Fault-Injection & Resilience Test Results
Verified in [ai-automation-resilience.test.ts](file:///d:/gurudev/tests/integration/ai-automation-resilience.test.ts) using mocked `@google/genai` and Firestore interfaces:
- **Malformed JSON Recovery:** Transient malformed output triggers bounded exponential backoff + jitter retry and succeeds on valid retry; persistent malformed JSON exhausts retries cleanly and writes `aiJobs` (`failed_pending_retry`).
- **API Timeouts:** Hung Gemini calls abort cleanly at `AI_REQUEST_TIMEOUT_MS` and record failure metrics.
- **Quota Exhaustion & Priority Reservation:** At `80/100` Exam AI usage, `background`/`normal` generation defers (`reserved remaining 20% capacity`) while `critical` OMR tasks remain permitted until `100/100`, where all calls stop safely.
- **Duplicate Jobs:** Scheduled functions and `/api/cron/daily` acquire transactional `automationRuns/{jobType}_{dateKey}` locks, preventing duplicate execution.
- **Unavailable Sources & Cached Fallback:** Unreachable PYQ origins fall back cleanly without errors; unreachable Learning AI study-plan calls fall back to deterministic `buildDailyStudyPlan`; cached `aiExplanations` remain served even when Gemini fails for uncached items.

---

## 4. Measured Usage, Question Validation Limitations & OMR Reliability

### API Usage & Cost Model (Configured Planning Budgets vs Live Measurement)
- **Configured Budgets:** Core Exam AI `100 req/day`, Learning AI `150 req/day` (`250 req/day` combined). Token pricing defaults in [app-config.ts](file:///d:/gurudev/src/config/app-config.ts) (`gemini-2.5-flash`: `$0.15/1M` input, `$0.60/1M` output; `gemini-2.5-pro`: `$1.25/1M` input, `$10.00/1M` output).
- **Live Measurement Status:** Because live Gemini API keys are not yet populated in `.env.local`, **actual live token consumption and cost per 180-question cycle have not been measured against production Gemini traffic yet** (only token-accounting logic has been verified in unit/integration tests).

### Question Validation Limitations
- **AI Agreement Is Not Mathematical Proof:** Blind solver verification (`gemini-2.5-pro`) catches many generation errors, and deterministic checks reject duplicate options, unsupported diagram specs, and answer leakage—however, subtle conceptual ambiguity or complex multi-step calculus/organic stereochemistry errors can still pass if both models share a misconception.
- **Mitigation:** Automatically accepted questions are never labeled "human-verified"; student fault reports immediately quarantine items (`validationStatus: "quarantined"`), and [score-adjuster.ts](file:///d:/gurudev/src/lib/scoring/score-adjuster.ts) provides transparent post-resolution score adjustments.

### OMR Recognition Reliability Status
- **Verified Locally:** 3-page A4 OMR PDF generation (`pdf-lib`) and Sharp preprocessing (resolution/exposure/contrast rejection + 3-column 20-question strip slicing) are verified in [omr-and-pdf.test.ts](file:///d:/gurudev/tests/integration/omr-and-pdf.test.ts).
- **Pending Live Benchmark:** Live `GEMINI_OMR_MODEL` recognition accuracy across real mobile photos (pencil vs pen marks, skew, low lighting, rotated pages) **has not been benchmarked with live Gemini Vision calls yet**. Confidence scores `< 0.85` or `multiple_marked` bubbles route to mandatory student confirmation (`review_required`) with cropped OMR strips before backend scoring.
