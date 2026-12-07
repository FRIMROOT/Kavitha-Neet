# Kavitha NEET AI — Firestore Database Schema

All timestamps use Firestore server timestamps (`FieldValue.serverTimestamp()`) or ISO UTC strings paired with `Asia/Kolkata` assigned date keys (`YYYY-MM-DD`).

## Core Collections

| Collection | Access | Purpose |
|---|---|---|
| `users/{uid}` | Owner read, Admin write | User profile (`role`: `student` \| `guardian`, displayName, targetScore, targetExamDate, linkedStudentId) |
| `guardianLinks/{linkId}` | Linked users read, Admin write | Associates guardian UID to student UID |
| `userSettings/{uid}` | Owner read/write (safe fields) | Theme (`light`/`dark`/`system`), preferred teaching language (`en`/`ta`/`ta-en`), study hours |
| `syllabusVersions/{versionId}` | Authenticated read | Official NEET UG syllabus versions |
| `subjects/{subjectId}` | Authenticated read | Physics, Chemistry, Botany, Zoology metadata |
| `chapters/{chapterId}` | Authenticated read | Class 11 & 12 chapters, syllabus weights, formula summaries |
| `topics/{topicId}` | Authenticated read | Granular topics per chapter |
| `questions/{questionId}` | Authenticated read (sanitized) | Public question stem, 4 options, diagram spec, metadata, status |
| `questionAnswerKeys/{questionId}` | **Server-only (Admin SDK)** | `correctOption` (1-4), explanation, optionExplanations, validator evidence |
| `questionVersions/{id}` | Server-only | Immutable audit trail of question edits/quarantines |
| `diagramAssets/{assetId}` | Authenticated read | Verified diagram templates & permitted static asset metadata |
| `sourceDocuments/{docId}` | Server-only | PYQ provenance, source URLs, booklet codes, hashes |
| `questionValidationRuns/{runId}` | Server-only | Independent solver verification logs |
| `exams/{examId}` | Authenticated read (after release) | Daily full 180-question paper snapshots (without answer keys) |
| `examAnswerKeys/{examId}` | **Server-only (Admin SDK)** | Immutable answer key snapshot per exam |
| `examAttempts/{attemptId}` | Student/Guardian read, **Server write** | Authoritative timer (`startedAt`, `mainDeadline`, `finalDeadline`), state, responses, score |
| `dailyAssignments/{dateKey}_{uid}` | Student/Guardian read, Server write | Daily exam ID, daily quiz ID, study plan ID, status |
| `omrUploads/{uploadId}` | Owner/Guardian read, Server write | Storage paths, SHA-256 hashes, page numbers, quality scores |
| `omrRecognitionResults/{attemptId}` | Owner/Guardian read, Server write | Extracted bubbles, heuristic confidences, manual corrections |
| `evaluationJobs/{jobId}` | Server/Guardian read | Background grading & wrong-answer teaching job progress |
| `quizAttempts/{attemptId}` | Student/Guardian read, Server write | Daily quiz, quick test, subject/chapter test attempts & scores |
| `practiceAttempts/{attemptId}` | Student/Guardian read, Server write | Individual concept-verification & PYQ attempts |
| `mistakeRecords/{recordId}` | Student/Guardian read, Server write | Persistent mistake log, repeat count, mastery state, nextReviewAt |
| `revisionTasks/{taskId}` | Student/Guardian read, Server write | Spaced repetition items (1, 3, 7, 14, 30 day intervals) |
| `masteryStats/{uid_chapterId}` | Student/Guardian read, Server write | Per-chapter attempts, accuracy, mastery percentage |
| `dailyStats/{uid_dateKey}` | Student/Guardian read, Server write | Observed study seconds, XP earned, questions solved, exam score |
| `weeklyStats/{uid_weekKey}` | Student/Guardian read, Server write | Weekly rollups, skips used, attendance |
| `monthlyStats/{uid_monthKey}` | Student/Guardian read, Server write | Monthly performance aggregates |
| `goals/{goalId}` | Student/Guardian read, Server write | Target score, daily questions, study minutes, accuracy goals |
| `xpEvents/{eventId}` | Student/Guardian read, **Server write (append-only)** | Immutable XP ledger with idempotency keys |
| `achievements/{badgeId}` | Authenticated read | Achievement definitions |
| `userAchievements/{uid_badgeId}` | Student/Guardian read, Server write | Unlocked badges & timestamps |
| `streaks/{uid}` | Student/Guardian read, Server write | Current streak, longest streak, lastActiveDateKey |
| `skipRecords/{uid_weekKey}` | Student/Guardian read, Server write | Atomic weekly skip counter (`skipsUsed` <= 3, `skippedDates`) |
| `studyPlans/{uid_dateKey}` | Student/Guardian read, Server write | AI-generated daily & weekly study plan tasks |
| `teacherConversations/{convId}` | Student read, Server write | AI Teacher session metadata & context summary |
| `teacherMessages/{msgId}` | Student read, Server write | Turn-based text/voice/image conversation messages |
| `aiExplanations/{cacheKey}` | Authenticated read (only post-attempt) | Cached wrong-answer explanations keyed by `qId_version_selected_lang` |
| `aiUsage/{dateKey}_{engine}` | Guardian/Server read, Server write | Daily request count, input/output tokens, estimated USD cost, failures |
| `aiJobs/{jobId}` | Server/Guardian read | Durable priority queue for AI tasks |
| `automationRuns/{runId}` | Guardian/Server read, Server write | Scheduled cron run logs with idempotency locks |
| `systemAlerts/{alertId}` | Guardian/Server read, Server write | Critical errors, quota warnings, faulty question alerts |
| `questionReports/{reportId}` | Student create, Server/Guardian read | Student-reported question faults |
| `scoreAdjustments/{adjId}` | Student/Guardian read, Server write | Transparent audit log for retired/corrected question score updates |
