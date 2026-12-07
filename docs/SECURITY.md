# Kavitha NEET AI — Security & Privacy Architecture

## 1. Authentication & Role Authorization
- Firebase Authentication (Email/Password & Google Sign-In) issues ID tokens verified server-side on every protected API call using `firebase-admin` (`adminAuth.verifyIdToken`).
- Roles (`student` | `guardian`) are stored in Firestore `users/{uid}` and custom claims; client-supplied role parameters are never trusted.
- Guardian endpoints verify an active `guardianLinks` document linking the authenticated guardian UID to the target `studentId`.

## 2. Answer Key & Examination Isolation
- `questionAnswerKeys` and `examAnswerKeys` have `allow read, write: if false;` in `firestore.rules`.
- During active examinations (`in_progress`, `grace_period`), `/api/exams/[examId]` returns only sanitized question payloads.
- Correct answers and explanations become accessible only after the attempt reaches `completed` (or `review_required` does not leak correct answers until scoring finalizes).

## 3. Input Validation, Sanitization & AI Safety
- All API request bodies are validated with Zod schemas.
- Uploaded OMR and doubt images are checked for magic bytes/MIME type, size limits, and processed with Sharp before storage/AI inspection.
- All rendered question text, KaTeX math, and SVG diagrams are rendered declaratively from typed structured JSON—no `dangerouslySetInnerHTML` on untrusted AI HTML/SVG strings.
- Prompt injection mitigation wraps user/document inputs in delimited blocks and enforces strict JSON Schema responses.
- Both `GEMINI_EXAM_API_KEY` and `GEMINI_LEARNING_API_KEY` are strictly server-side environment variables (never `NEXT_PUBLIC_*`).
