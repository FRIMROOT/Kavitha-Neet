# Kavitha NEET AI — Dual Gemini AI Engine Architecture

## 1. Dual Engine Isolation
Two dedicated `@google/genai` server-side clients share the same Firestore knowledge base while keeping quotas, budgets, and priorities strictly isolated:

| Engine | Env Key | Daily Internal Budget | Primary Responsibilities |
|---|---|---|---|
| **Core Exam AI** | `GEMINI_EXAM_API_KEY` | `100` req/day | Full NEET question generation, independent verification, diagram specs, OMR Vision recognition, full-exam wrong-answer & unanswered teaching |
| **Learning AI** | `GEMINI_LEARNING_API_KEY` | `150` req/day | Daily quizzes, quick/subject/chapter tests, AI Teacher (text/voice/image), study planner, flashcards, quiz explanations |

> Note: Google Cloud project rate limits are project-scoped; internal daily request budgets are application-level guardrails stored in `aiUsage/{dateKey}_{engine}` that reserve capacity for critical exam evaluation over background generation.

## 2. Reliability, Caching & Verification
- **Structured Outputs:** All generation, validation, and OMR calls enforce `responseMimeType: "application/json"` with JSON Schema derived from Zod schemas and validated on receipt.
- **Retries & Backoff:** Exponential backoff with jitter (up to `AI_MAX_RETRIES`, default 2) on transient 429/503 errors, plus configurable request timeouts.
- **Independent Question Validation:** The validator prompt solves each question **without seeing** the generator's `correctOption`, performs deterministic numerical/option uniqueness checks, validates diagram specs against supported templates, and rejects uncertain items.
- **Explanation Caching:** Cached in `aiExplanations/{questionId}_v{version}_opt{selected}_{lang}` so identical wrong answers never trigger duplicate API calls.
