import crypto from "crypto";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { isGeminiCapacityError, isGeminiMinuteLimit } from "@/lib/ai/shared/gemini-runner";
import { recognizeOMRPages } from "@/lib/omr/omr-processor";
import type { ExamAttemptRecord, OMRSheetLayout } from "@/types/domain";

export const maxDuration = 180;

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_SHARP_FORMATS = new Set(["jpeg", "png", "webp"]);
const ALLOWED_UPLOAD_STATUSES = new Set([
  "in_progress",
  "grace_period",
  "awaiting_omr",
  "omr_uploaded",
  "review_required",
]);
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25_000_000;

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Expected multipart/form-data OMR upload." }, { status: 400 });
  }

  const attemptId = String(formData.get("attemptId") || "");
  if (!/^(?!__.*__$)[\w-]{1,150}$/.test(attemptId)) {
    return NextResponse.json({ error: "Invalid attemptId." }, { status: 400 });
  }
  const manual = formData.get("entryMode") === "manual";
  const requestedLayout = formData.get("layout");

  const pages: Array<{ pageNumber: number; buffer: Buffer; mimeType: string; ext: string }> = [];
  for (let p = 1; p <= 3; p++) {
    const file = formData.get(`page${p}`) ?? formData.getAll("pages")[p - 1];
    if (file && file instanceof File) {
      if (!ALLOWED_MIME.has(file.type)) {
        return NextResponse.json(
          { error: `Page ${p} has unsupported file type ${file.type}. Use JPEG, PNG, or WEBP.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `Page ${p} exceeds 12MB upload limit.` },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      // Verify actual image header via Sharp (never trust client MIME alone)
      const meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS })
        .metadata()
        .catch(() => null);
      if (!meta?.format || !ALLOWED_SHARP_FORMATS.has(meta.format) || meta.width * meta.height > MAX_IMAGE_PIXELS || (meta.pages ?? 1) !== 1) {
        return NextResponse.json(
          { error: `Page ${p} is not a valid JPEG, PNG, or WEBP image.` },
          { status: 400 }
        );
      }
      const ext = meta.format === "jpeg" ? "jpg" : meta.format;
      pages.push({ pageNumber: p, buffer, mimeType: `image/${meta.format}`, ext });
    }
  }

  if ((requestedLayout === "single" || requestedLayout === "red-ab") && (pages.length !== 1 || pages[0].pageNumber !== 1)) {
    return NextResponse.json({ error: "Upload one full-page photo of the selected OMR sheet." }, { status: 400 });
  }
  if (pages.length === 0) {
    return NextResponse.json({ error: "Upload a photo of your OMR sheet." }, { status: 400 });
  }
  if (!manual && (requestedLayout === "legacy" || pages.length > 1) && pages.length !== 3) {
    return NextResponse.json({ error: "Upload all three pages of the Kavitha legacy OMR sheet, or choose Enter answers manually." }, { status: 400 });
  }
  const layout: OMRSheetLayout = requestedLayout === "red-ab" ? "red-ab"
    : requestedLayout === "legacy" || pages.length > 1 ? "legacy" : "single";

  const db = getAdminDb();
  const attRef = db.collection("examAttempts").doc(attemptId);
  const now = new Date();
  const nowIso = now.toISOString();

  // Atomically claim "recognizing" lock to prevent concurrent upload races or post-completion uploads
  let attempt: ExamAttemptRecord;
  try {
    attempt = await db.runTransaction(async (tx) => {
      const attSnap = await tx.get(attRef);
      if (!attSnap.exists) {
        throw new Error("NOT_FOUND:Exam attempt not found.");
      }
      const data = attSnap.data() as ExamAttemptRecord;
      if (data.studentId !== auth.user.uid) {
        throw new Error("FORBIDDEN:Forbidden");
      }
      if (data.status === "recognizing") {
        throw new Error("CONFLICT:OMR recognition is already in progress for this attempt.");
      }
      if (!ALLOWED_UPLOAD_STATUSES.has(data.status)) {
        throw new Error(`BAD_STATUS:Cannot upload OMR for attempt in '${data.status}' state.`);
      }

      tx.update(attRef, {
        status: "recognizing",
        updatedAt: nowIso,
      });
      return data;
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    if (msg.startsWith("NOT_FOUND:")) return NextResponse.json({ error: msg.slice(10) }, { status: 404 });
    if (msg.startsWith("FORBIDDEN:")) return NextResponse.json({ error: msg.slice(10) }, { status: 403 });
    if (msg.startsWith("CONFLICT:")) return NextResponse.json({ error: msg.slice(9) }, { status: 409 });
    return NextResponse.json({ error: msg.replace(/^[A-Z_]+:/, "") }, { status: 400 });
  }

  try {
    const uploadIds: string[] = [];
    for (const p of pages) {
      const uploadId = `omr_${crypto.randomUUID().slice(0, 12)}`;
      const hash = crypto.createHash("sha256").update(p.buffer).digest("hex");
      let storagePath: string | null = null;
      if (process.env.OMR_ARCHIVE_PHOTOS === "true") {
        const path = `omr-uploads/${auth.user.uid}/${attemptId}/page_${p.pageNumber}_${uploadId}.${p.ext}`;
        try {
          await getAdminStorage().bucket().file(path).save(p.buffer, { contentType: p.mimeType, resumable: false });
          storagePath = path;
        } catch {
          console.warn("OMR photo archive unavailable.");
        }
      }

      await db.collection("omrUploads").doc(uploadId).set({
        id: uploadId,
        studentId: auth.user.uid,
        attemptId,
        examId: attempt.examId,
        pageNumber: p.pageNumber,
        storagePath,
        sha256: hash,
        uploadedAt: nowIso,
      });
      uploadIds.push(uploadId);
    }

    const recognition = manual ? {
      answers: Array.from({ length: 180 }, (_, index) => ({
        questionNumber: index + 1, selectedOptions: [], status: "unanswered" as const, confidence: 0, needsReview: true,
      })),
      reviewRequiredCount: 180,
      rejectedPages: [],
    } : await recognizeOMRPages({
      examId: attempt.examId,
      pages: pages.map((p) => ({ pageNumber: p.pageNumber, buffer: p.buffer })),
      layout,
    });

    if (recognition.rejectedPages.length > 0) {
      await attRef.update({
        status: attempt.status === "review_required" ? "review_required" : "awaiting_omr",
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json(
        {
          error: recognition.rejectedPages.map(({ reason }) => reason).join(" "),
          rejectedPages: recognition.rejectedPages,
        },
        { status: 422 }
      );
    }

    const storedAnswers = recognition.answers.map((row) => ({
      questionNumber: row.questionNumber, selectedOptions: row.selectedOptions, status: row.status,
      confidence: row.confidence, needsReview: Boolean(row.needsReview),
    }));
    const batch = db.batch();
    batch.set(db.collection("omrRecognitionResults").doc(attemptId), {
      attemptId,
      studentId: auth.user.uid,
      examId: attempt.examId,
      templateVersion: "v1",
      entryMode: manual ? "manual" : "scan",
      sheetLayout: layout,
      answers: storedAnswers,
      reviewRequiredCount: recognition.reviewRequiredCount,
      recognizedAt: new Date().toISOString(),
    });

    const finalDeadlineMs = attempt.finalDeadline ? new Date(attempt.finalDeadline).getTime() : now.getTime();
    const uploadedAt = attempt.omrUploadedAt ?? nowIso;
    batch.update(attRef, {
      status: "review_required",
      omrUploadIds: uploadIds,
      omrEntryMode: manual ? "manual" : "scan",
      omrSheetLayout: layout,
      omrUploadedAt: uploadedAt,
      submittedWithinWindow: attempt.submittedWithinWindow ?? new Date(uploadedAt).getTime() <= finalDeadlineMs + 30 * 60 * 1000,
      responses: storedAnswers,
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();

    return NextResponse.json({
      attemptId,
      status: "review_required",
      uploadIds,
      reviewRequiredCount: recognition.reviewRequiredCount,
      answers: storedAnswers,
    });
  } catch (error) {
    await attRef.update({
      status: attempt.status === "review_required" ? "review_required" : "awaiting_omr",
      updatedAt: new Date().toISOString(),
    });
    if (isGeminiMinuteLimit(error)) {
      return NextResponse.json({ error: "The scanner is busy. Try again in a minute, or enter your answers manually." },
        { status: 429, headers: { "Retry-After": "60" } });
    }
    if (isGeminiCapacityError(error)) {
      return NextResponse.json({ error: "The scanner has reached its usage limit. Enter your answers manually to finish this mock." }, { status: 429 });
    }
    if (error instanceof Error && /\bUNAVAILABLE\b|high demand|timed out/i.test(error.message)) {
      return NextResponse.json(
        { error: "The scanning service could not respond. Try again later or enter your answers manually." },
        { status: 503, headers: { "Retry-After": "60" } }
      );
    }
    console.warn("OMR scan failed", { errorType: error instanceof Error ? error.name : typeof error });
    return NextResponse.json({ error: "The scanner could not finish. Use a clear photo of the Kavitha Q001–Q180 sheet, or enter your answers manually." }, { status: 503 });
  }
}
