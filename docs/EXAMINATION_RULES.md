# Kavitha NEET AI — Examination Rules & State Machine

## 1. Examination Structure (Blueprint v1)
- **Physics:** 45 questions (Q1–Q45)
- **Chemistry:** 45 questions (Q46–Q90)
- **Biology:** 90 questions (Q91–Q180: Botany Q91–Q135, Zoology Q136–Q180)
- **Total:** 180 questions, 4 options (`1`, `2`, `3`, `4`), single defensible correct answer.
- **Scoring:** `+4` correct, `-1` incorrect (including multiple marked bubbles), `0` unanswered. Maximum marks: `720`.

## 2. Fixed Non-Negotiable Timer
- **Main Examination:** Exactly `120` minutes (`7200` seconds).
- **Automatic Grace Period:** Exactly `30` minutes (`1800` seconds) immediately after main deadline.
- **Total Maximum Duration:** Exactly `150` minutes (`9000` seconds).
- **Authoritative Clock:** Server computes `startedAt`, `mainDeadline = startedAt + 120m`, and `finalDeadline = startedAt + 150m`. Refreshing, closing browser, changing devices, or signing out never resets the timer.
- **Unopened booklet:** The timer begins when the student taps Start. Browsing the lobby leaves the timer stopped, and an unused earlier booklet can carry forward. Starting an exam records all question IDs against the attempt before the booklet is served.
- **Auto-Transitions:**
  - At `now >= mainDeadline` and `< finalDeadline`: State becomes `grace_period`, high-visibility grace warning appears, paper remains readable.
  - At `now >= finalDeadline`: State locks to `awaiting_omr`, question paper access is locked, browser redirects immediately to OMR upload.

## 3. Physical OMR Exam Rules
- During `in_progress` and `grace_period`, all 180 questions render as a continuous booklet (2-column desktop, 1-column mobile).
- Answer options are **non-clickable**; no hints, no explanations, no AI Teacher access to the active paper, and no answer keys are transmitted to the browser.
- The physical paper cannot be remotely locked; the system records exact upload timestamp and flags whether OMR submission occurred within the expected post-expiry window.

## 4. Weekly Skip Rules (`Asia/Kolkata`)
- **Allowance:** Maximum `3` skips per week (Monday to Sunday).
- **Reset:** Every Monday at `00:00 IST`. Unused skips never carry over.
- **Sunday restriction.** Sunday cannot be skipped. The weekly target is two completed Monday–Saturday mocks plus the Sunday mock, counted after OMR scoring. Unfinished requirements carry forward. Extra weekday completions can clear carried mocks. The policy starts in the IST week of December 14, 2026.
- **Start Lock:** Cannot skip an examination once `startedAt` is set.
- **Atomic Enforcement:** Consumed via Firestore transaction on `skipRecords/{uid_weekKey}` with idempotency.
- **Excused Status:** Guardian may mark genuine illness/emergency as `excused` without mutating normal skip allowance rules.

## 5. Examination State Machine
`scheduled` → `available` → `in_progress` → `grace_period` → `awaiting_omr` → `omr_uploaded` → `recognizing` → `review_required` → `evaluating` → `completed`

Terminal alternative states: `skipped`, `missed`, `failed`, `excused`.
