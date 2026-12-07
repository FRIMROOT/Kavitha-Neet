# Kavitha NEET AI — System Architecture

## 1. High-Level Architecture

Kavitha NEET AI is built on **Next.js (App Router, TypeScript strict mode)** paired with **Firebase** (Authentication, Cloud Firestore, Cloud Storage, Cloud Functions, Cloud Scheduler) and **two isolated server-side Google Gemini AI engines** via `@google/genai`.

```
+-------------------------------------------------------------------+
|                        Next.js App Router                         |
|  Student Portal (/student/*)   |   Guardian Portal (/guardian/*)  |
|  PWA + KaTeX + SVG Diagrams + Recharts + Voice Orb + Print OMR    |
+---------------------------------+---------------------------------+
                                  | HTTPS + Firebase ID Token
+---------------------------------v---------------------------------+
|                 Next.js Server API Routes (/api/*)                |
|  Role Verification (Admin SDK) | Zod Validation | Rate Limiting   |
|  Exam State Machine | Scoring Engine | Skip Transactions | Sharp  |
+----------------+--------------------------------+-----------------+
                 |                                |
      +----------v----------+          +----------v----------+
      |  Core Exam AI       |          |  Learning AI        |
      |  GEMINI_EXAM_API_KEY|          |  GEMINI_LEARNING_KEY|
      |  Budget: 100/day    |          |  Budget: 150/day    |
      +----------+----------+          +----------+----------+
                 |                                |
+----------------v--------------------------------v-----------------+
|                     Firebase Platform Layer                       |
|  Firestore (Protected Keys vs Public Content) | Cloud Storage     |
|  Firebase Cloud Functions (Asia/Kolkata Cron & Event Triggers)    |
+-------------------------------------------------------------------+
```

## 2. Security & Data Separation Boundaries

1. **Answer Key Isolation:** `questionAnswerKeys` and `examAnswerKeys` collections are denied to all client reads in `firestore.rules`. Only Firebase Admin SDK (Next.js API routes and Cloud Functions) can access them.
2. **Active Exam Protection:** When `examAttempts.status` is `in_progress` or `grace_period`, API endpoints only return sanitized question paper snapshots (never `correctOption` or `explanation`).
3. **Server-Authoritative Timing & Scoring:** All exam deadlines (`mainDeadline`, `finalDeadline`), weekly skip counters, XP ledger entries (`xpEvents`), and exam scores are computed and persisted strictly on the server.
4. **Dual AI Isolation:** `src/lib/ai/clients/exam-client.ts` and `src/lib/ai/clients/learning-client.ts` manage separate API keys, separate daily budget counters in `aiUsage`, separate job queues in `aiJobs`, and priority rules (exam evaluation always takes precedence over routine generation).

## 3. Shared Domain Modules (`src/lib/`)

- `src/lib/firebase/`: Client SDK (`client.ts`), Admin SDK (`admin.ts`), Auth/Role guards (`auth-guard.ts`).
- `src/lib/ai/`: Shared retry/backoff, Zod schema converter, budget guard, caching, Core Exam AI services, Learning AI services.
- `src/lib/scoring/`: Pure deterministic NEET scoring engine (`+4 / -1 / 0`).
- `src/lib/scheduling/`: `Asia/Kolkata` timezone calendar, Monday skip reset, Sunday lock, daily exam state transitions.
- `src/lib/diagrams/`: Deterministic SVG renderer templates for Physics, Chemistry, and Biology structured specs.
- `src/lib/omr/`: A4 PDF/print OMR sheet generator, Sharp preprocessor, and Gemini Vision recognition orchestrator.
- `src/lib/xp/` & `src/lib/revision/`: Deterministic XP ledger calculator, level curve, achievement evaluator, and spaced repetition scheduler (1, 3, 7, 14, 30 days).
