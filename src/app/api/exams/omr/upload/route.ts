import crypto from "crypto";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { recognizeOMRPages } from "@/lib/omr/omr-processor";
import type { ExamAttemptRecord } from "@/types/domain";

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

  if (pages.length === 0) {
    return NextResponse.json({ error: "Upload at least 1 OMR page image." }, { status: 400 });
  }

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

      const finalDeadlineMs = data.finalDeadline ? new Date(data.finalDeadline).getTime() : now.getTime();
      const submittedWithinWindow = now.getTime() <= finalDeadlineMs + 30 * 60 * 1000;

      tx.update(attRef, {
        status: "recognizing",
        omrUploadedAt: nowIso,
        submittedWithinWindow,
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

    const recognition = await recognizeOMRPages({
      examId: attempt.examId,
      pages: pages.map((p) => ({ pageNumber: p.pageNumber, buffer: p.buffer })),
    });

    if (recognition.rejectedPages.length > 0) {
      await attRef.update({
        status: "awaiting_omr",
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json(
        {
          error: "One or more OMR images could not be read reliably.",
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
      answers: storedAnswers,
      reviewRequiredCount: recognition.reviewRequiredCount,
      recognizedAt: new Date().toISOString(),
    });

    batch.update(attRef, {
      status: "review_required",
      omrUploadIds: uploadIds,
      responses: storedAnswers,
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();

    return NextResponse.json({
      attemptId,
      status: "review_required",
      reviewRequiredCount: recognition.reviewRequiredCount,
      answers: storedAnswers,
    });
  } catch {
    await attRef.update({
      status: "awaiting_omr",
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ error: "OMR recognition could not finish. Try the upload again." }, { status: 500 });
  }
}
