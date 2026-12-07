# Kavitha NEET AI — Automated Maintenance & Scheduling

## Active private beta

One authenticated Cloud Scheduler job, `kavitha-neet-maintenance`, calls the existing Firebase App Hosting backend at five minutes past every even hour IST. The job uses OIDC. Firestore leases prevent overlapping work and preserve completed steps across retries. Both former Windows tasks are disabled.

- Each tick prioritizes queued exam teaching, then one batch of up to eight authored drafts or one targeted generation batch. A draft enters the eligible bank only after it passes a separate blind review. Capacity failures leave drafts queued for a later tick.
- The worker prepares today's and tomorrow's papers from validated inventory. When a fresh benchmark falls short, a labelled revision mock may use previously validated questions. It retains the same subject and difficulty quotas and checks for duplicate questions inside the paper. It preserves future ready benchmarks and existing paper snapshots.
- Background generation and validation use the shared project and model limits. The hosted configuration reserves 20% of Core Exam capacity for priority work such as OMR and exam teaching. Review `automationRuns`, `examDraftReviewQueue` and the usage reservation documents before changing the schedule or budget.
- The OMR scan remains a draft until the student acknowledges flagged rows and confirms the current upload. A replacement upload invalidates its predecessor's confirmation.

## Post-launch backlog

- Grow the independently validated bank toward 2,000, 5,000 and 50,000 questions while staying within the existing limits. Start with empty chapters, missing topics and advanced conceptual gaps.
- Review read volume before the larger milestones and move repeated full-bank counts to incremental or indexed queries as needed.
- Compare physical OMR photos against the benchmark ground truth across lighting, rotation and erasures. Keep review required until recognition has been verified.
- Continue advanced difficulty calibration and import past papers only when reuse rights and official answer-key mappings are established.

## Legacy Functions schedule

The following schedule remains in `functions/src/scheduled/`. The active beta uses the App Hosting job above.

## Daily Schedule (Asia/Kolkata)
- **00:00 IST (`midnightReset`):** Resets daily activity tracking, creates daily assignments, and on Mondays resets `skipRecords` (`weeklyAllowance = 3`, `skipsUsed = 0`).
- **00:15 IST (`inventoryAudit`):** Audits eligible question counts per subject/chapter, reserve exam count (target: 7 days), and pending `aiJobs`.
- **01:00 IST (`questionFactoryRun`):** Runs batched Core Exam AI generation + independent validation for under-stocked chapters.
- **03:00 IST (`dailyExamAssembler`):** Assembles today's/tomorrow's 180-question paper (45 Physics, 45 Chemistry, 90 Biology) with answer key isolation and reserve fallback.
- **04:00 IST (`dailyLearningPrep`):** Generates today's 20-question Daily Quiz, due spaced-repetition `revisionTasks`, and personalized `studyPlans`.
- **05:00 IST (`publishDailyBrief`):** Marks daily assignments `available` and updates guardian automation status.
- **23:59 IST (`endOfDayFinalize`):** Records daily attendance, marks unstarted eligible exams as `missed` (preserving active late-night exams crossing midnight under their original `assignedDate`), and compiles daily stats.

## Event-Triggered Workflows
- **OMR Upload Trigger:** Historical Functions workflow. The active App Hosting flow keeps recognition and confirmed scoring as separate steps.
- **Quiz/Practice Completion:** Deterministic scoring → mistake notebook upsert → spaced-repetition scheduling → XP ledger append.
- **Question Report Trigger:** Quarantines reported question → queues independent verification → if defective, creates corrected/retired version and logs `scoreAdjustments`.
