# Kavitha NEET AI — Product Requirements Document

**Tagline:** Learn. Practice. Improve. Achieve.

## 1. Product Overview

Kavitha NEET AI is a production-oriented, AI-powered NEET UG preparation web application designed initially for a single student preparing for NEET UG, paired with a separate guardian monitoring account.

### Core Philosophy
- **The student studies.**
- **The AI manages the preparation system.**
- **The guardian monitors progress.**
- Zero routine manual question uploads, zero daily manual question approvals, zero manual daily exam creation, and zero manual revision planning.

## 2. User Roles

### Student Role
- Personal Bento Grid dashboard with real-time Firestore telemetry.
- Daily full-syllabus NEET mock examination (180 questions, 720 marks, 120m main + 30m grace, printed OMR workflow).
- Weekly skip management (max 3 skips Monday–Saturday IST, Sunday mandatory).
- OMR sheet printing (multi-page A4) and Gemini Vision OMR evaluation with confidence review.
- Automatic wrong-answer and unanswered-question teaching engine with concept verification.
- Daily quiz (20 questions), quick tests (5–30 questions), subject-wise and chapter-wise practice, and PYQ practice.
- Personal AI Teacher supporting text, voice (animated lavender orb), and image doubts in English, Tamil, and Tamil-English.
- Persistent Mistake Notebook & adaptive spaced-repetition Revision Centre.
- AI Study Planner, XP/Levels/Achievements, Daily Scoreboard, Goals, and Analytics.

### Guardian Role
- Student performance overview, examination results, attendance, and weekly skip history.
- Weak-topic & chapter mastery analytics with AI-generated improvement summaries.
- Dual AI Engine monitor (Core Exam AI & Learning AI request budgets, tokens, estimated cost, failures).
- Question bank inventory monitor & automation schedule health monitor.
- Emergency controls (e.g., excused absence status) without routine manual content approval.

## 3. Non-Negotiable System Rules
1. Daily exam structure: 45 Physics, 45 Chemistry, 90 Biology (Botany + Zoology) = 180 questions, +4 / -1 / 0 scoring, 720 max marks.
2. Fixed timer: 120 minutes main + 30 minutes grace = 150 minutes total; server timestamps (`startedAt`, `mainDeadline`, `finalDeadline`) are authoritative.
3. Continuous digital question booklet (2-column desktop, 1-column mobile), non-clickable options during active exam, no answer keys sent to client during exam.
4. Physical OMR workflow: Printable A4 OMR + Sharp preprocessing + Gemini Vision recognition + deterministic server-side scoring.
5. Weekly skip allowance: 3 skips/week Mon–Sat (`Asia/Kolkata`), resets Monday 00:00 IST, Sunday strictly disabled, atomic Firestore transactions.
6. Dual Gemini AI Engine architecture (`GEMINI_EXAM_API_KEY` and `GEMINI_LEARNING_API_KEY`) strictly server-side.
