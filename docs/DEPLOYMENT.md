# Kavitha NEET AI — Deployment & Operations Guide

## 1. Prerequisites
- **Node.js 20+** (verified on Node `24.22.1`)
- **Firebase CLI:** `firebase-tools` (`15.x`), bound to project `gurudev-f047e` in [.firebaserc](file:///d:/gurudev/.firebaserc)
- **Firebase Blaze Plan:** Required for Cloud Functions v2, Cloud Scheduler (`Asia/Kolkata` crons), and Secret Manager.
- **Google Gemini API Keys:** Separate server-side keys for `GEMINI_EXAM_API_KEY` and `GEMINI_LEARNING_API_KEY`.
- **JDK 17+ (optional):** Only required locally if running the Firebase Local Emulator Suite.

---

## 2. Firebase Project Provisioning (`gurudev-f047e`)
1. Open the [Firebase Console for gurudev-f047e](https://console.firebase.google.com/project/gurudev-f047e/overview):
   - Register a **Web App** (`firebase.cmd apps:create WEB "Kavitha NEET AI Web" --project gurudev-f047e`) and copy its config via `firebase.cmd apps:sdkconfig WEB --project gurudev-f047e`.
   - Enable **Authentication** → **Email/Password** and **Google** providers.
   - Create **Cloud Firestore** `(default)` database (recommended region: `asia-south1`).
   - Enable **Cloud Storage** (default bucket).
   - Enable **App Check** (reCAPTCHA Enterprise/v3) before production launch.
2. Generate a **Firebase Admin Service Account key**:
   - Project Settings → **Service accounts** → **Generate new private key**.
3. Copy [.env.example](file:///d:/gurudev/.env.example) to `.env.local` and populate:
   - `NEXT_PUBLIC_FIREBASE_*` (Web SDK config)
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   - `GEMINI_EXAM_API_KEY`, `GEMINI_LEARNING_API_KEY`
   - Strong random secrets for `BOOTSTRAP_ADMIN_SECRET` and `CRON_SECRET`.

---

## 3. Deploy Security Rules, Indexes & Cloud Functions
```cmd
cd /d d:\gurudev
firebase.cmd use gurudev-f047e
firebase.cmd deploy --only firestore:rules,firestore:indexes,storage
```

Configure production Function secrets and deploy scheduled + trigger functions:
```cmd
firebase.cmd functions:secrets:set GEMINI_EXAM_API_KEY
firebase.cmd functions:secrets:set GEMINI_LEARNING_API_KEY
cd functions
npm.cmd install
npm.cmd run build
cd ..
firebase.cmd deploy --only functions
```

---

## 4. Provision Student & Guardian Accounts + Seed Syllabus
1. Create the student user and guardian user in **Firebase Authentication** and note their UIDs.
2. Call `POST /api/admin/bootstrap` with header `x-bootstrap-secret: <BOOTSTRAP_ADMIN_SECRET>`:
   - First for the student (`role: "student"`), which assigns custom claims, creates `users/{uid}` + `userSettings/{uid}`, and seeds all `chapters`, `subjects`, `syllabusVersions`, and `achievements`.
   - Then for the guardian (`role: "guardian"`, `linkedStudentId: "<studentUid>"`), creating `guardianLinks/{guardianUid}_{studentUid}`.

---

## 5. Verification & Operational Commands
```cmd
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run test:e2e
npm.cmd run build
```

### Operational Monitoring
- Serve the Next.js app with a server runtime so Firebase sign-in and the protected API routes work on phones. Daily Exam requests preparation from that same server. The mobile exam workflow uses Firestore leases and the configured Exam AI budget for on-demand preparation.
- Monitor **Core Exam AI** (`100 req/day`), **Learning AI** (`150 req/day`), queued/failed `aiJobs`, question bank counts, and `automationRuns` (`00:00`, `00:15`, `01:00`, `03:00`, `04:00`, `05:00`, `23:59 IST`) in `/guardian/ai-monitor`, `/guardian/question-bank`, and `/guardian/system-health`.
- Trigger an immediate maintenance run if needed via `POST /api/cron/daily` with `Authorization: Bearer <CRON_SECRET>`.
- Run `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd --prefix functions run build`, `npm.cmd run test:e2e`, and `npm.cmd run build` before deploying.
- Deploy updated `firestore.rules` and `firestore.indexes.json` together before enabling live traffic so composite queries (including quizzes, AI Teacher threads, daily stats, `/student/flashcards`, and `/api/guardian/performance-report`) succeed without index errors.
