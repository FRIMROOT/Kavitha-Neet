# Kavitha NEET AI — API Usage & Cost Optimization

## Internal Request Budgets
| Engine | Env Var | Default Daily Limit | 30-Day Planning Target |
|---|---|---|---|
| Core Exam AI | `EXAM_AI_DAILY_REQUEST_LIMIT` | 100 req/day | ~3,000 req/month |
| Learning AI | `LEARNING_AI_DAILY_REQUEST_LIMIT` | 150 req/day | ~4,500 req/month |

> Note: Budgets are internal application controls tracked in `aiUsage/{dateKey}_{engine}`. When budget remaining is low (`< 20%`), Core Exam AI reserves remaining requests exclusively for OMR evaluation and exam teaching, deferring routine question generation.

## Optimization Controls
- Batched generation (`AI_QUESTION_BATCH_SIZE=15`) & batched validation (`AI_VALIDATION_BATCH_SIZE=15`).
- Batched wrong-answer teaching (`AI_TEACHING_BATCH_SIZE=8`).
- Deterministic backend computation for scoring, XP, streaks, timers, skips, scoreboard, and spaced repetition intervals (zero Gemini calls).
- Persistent caching in `aiExplanations`, `studyPlans`, and `questions`.
- Structured calls track input, candidate output and thinking tokens reported by Gemini, including returned responses that fail validation and trigger a retry.

The workspace supports shared per-project and per-model request and estimated input-token reservations. `GEMINI_MODEL_LIMITS` accepts `rpm`, `rpd`, `tpm` and `dailyInputTokens`. The environment example contains the corresponding project settings. The monthly cap uses a configured conservative reservation per API request. It measures reserved application spend. Set the reservations from the verified tier and model pricing before enabling these limits. Live voice still needs usage verification beyond session token issuance. [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
