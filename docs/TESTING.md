# Kavitha NEET AI — Testing Strategy & Benchmarks

The 2.0 suite covers official unit and topic mappings, original template calculations, private keys, evidence-based difficulty, strict paper quotas and inventory gaps, scoped adaptive progression, missing keys, scoped generation and shared Pacific-time quota windows. On 7 December 2026, 51 Vitest tests and five Chrome checks passed. The browser run covered the public responsive routes and a mobile student fixture for syllabus search, empty-topic practice, L4 and adaptive requests. Next.js production and Functions builds passed. ESLint reported three existing image-element warnings. One optional live-schema Vitest test was skipped. See the [educational benchmark](EDUCATIONAL_BENCHMARK.md) for the separate Gemini pilot and its limits.

## 1. Unit Tests (`tests/unit/`)
Run with Vitest (`npm run test:unit`):
- Scoring engine (`+4 / -1 / 0`, multiple-marked penalty, subject/chapter/difficulty rollups).
- Exam timer & state machine (`120m` main, `30m` grace, `150m` expiry, midnight crossing, invalid transitions).
- Weekly skip rules (`Asia/Kolkata`, Monday 00:00 IST reset, max 3 skips, Sunday strictly blocked, duplicate prevention).
- XP & Level engine (ledger idempotency, level thresholds, achievement triggers).
- Spaced repetition intervals (1, 3, 7, 14, 30 days adjustment) & duplicate fingerprinting.
- Zod schemas for AI question generation, validation, and OMR output.

## 2. Integration Tests (`tests/integration/`)
Run with Vitest (`npm run test:integration`):
- Dual Gemini AI budget guard, retry/backoff, and fallback behavior when API fails.
- OMR Sharp image preprocessor + JSON validation + review flagging for uncertain/multiple bubbles.
- End-to-end mocked exam lifecycle (start → refresh persistence → grace → awaiting_omr → OMR parse → score → teaching → mistake notebook → XP).
- Firestore security rules (requires Java + Firebase Emulator Suite when running local emulator tests).

## 3. End-to-End Tests (`tests/e2e/`)
- Playwright suite (`tests/e2e/`) testing authenticated navigation, theme switching, question paper layout, timer transitions, OMR upload review, and guardian monitor views.

## 4. OMR & Question Accuracy Benchmarks
- OMR fixtures in `tests/fixtures/omr/` (full, partial, blank, multiple-marked, rotated, low-light) and programmatic test runner to measure recognition accuracy before live use.
- Question validation benchmark suite verifying deterministic arithmetic checks and independent solver agreement.
