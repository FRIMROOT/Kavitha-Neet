import crypto from "crypto";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { isGeminiCapacityError, isGeminiMinuteLimit } from "@/lib/ai/shared/gemini-runner";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { readRecentDocuments } from "@/lib/firebase/recent-documents";
import { runPersonalAITeacherTurn } from "@/lib/ai/learning/quiz-and-teacher";
import { TeacherChatRequestSchema } from "@/schemas/api-schemas";
import type { ExamAttemptRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const convId = req.nextUrl.searchParams.get("conversationId");

  const conversations = await readRecentDocuments(
    db.collection("teacherConversations").where("studentId", "==", auth.user.uid), "updatedAt", 15,
  ) as { id: string; updatedAt?: string }[];

  let messages: unknown[] = [];
  const activeConvId = convId || conversations[0]?.id;
  if (activeConvId) {
    if (!conversations.some((conversation) => conversation.id === activeConvId)) {
      const convSnap = await db.collection("teacherConversations").doc(activeConvId).get();
      if (convSnap.data()?.studentId !== auth.user.uid) {
        return NextResponse.json({ error: "Conversation not found or forbidden." }, { status: 403 });
      }
    }
    messages = (await readRecentDocuments(
      db.collection("teacherMessages").where("conversationId", "==", activeConvId), "createdAt", 50,
    )).reverse();
  }

  return NextResponse.json({
    conversations,
    activeConversationId: activeConvId ?? null,
    messages,
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = TeacherChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid teacher request", issues: parsed.error.issues }, { status: 400 });
  }

  const cleanImageBase64 = parsed.data.imageBase64?.replace(/^data:image\/\w+;base64,/, "");
  const cleanAudioBase64 = parsed.data.audioBase64?.replace(/^data:audio\/[\w-]+;base64,/, "");
  if (parsed.data.imageBase64 !== undefined) {
    const image = cleanImageBase64 && /^[A-Za-z0-9+/]+={0,2}$/.test(cleanImageBase64)
      ? await sharp(Buffer.from(cleanImageBase64, "base64"), { limitInputPixels: 25_000_000 }).metadata().catch(() => null)
      : null;
    if (!image?.format || `image/${image.format}` !== parsed.data.imageMimeType ||
        !image.width || !image.height || image.width * image.height > 25_000_000) {
      return NextResponse.json({ error: "Upload a valid JPEG, PNG or WebP image." }, { status: 400 });
    }
  }
  if (parsed.data.audioBase64 !== undefined && (!parsed.data.audioMimeType || !cleanAudioBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanAudioBase64))) {
    return NextResponse.json({ error: "Upload an audio recording in a supported format." }, { status: 400 });
  }

  const db = getAdminDb();

  // Safeguard: AI Teacher must not be available while an active full examination paper is running
  const activeExamSnap = await db
    .collection("examAttempts")
    .where("studentId", "==", auth.user.uid)
    .where("status", "in", ["in_progress", "grace_period"])
    .limit(1)
    .get();
  if (!activeExamSnap.empty) {
    return NextResponse.json(
      {
        error:
          "AI Teacher is temporarily locked during an active full NEET examination. Complete or finish the exam first.",
      },
      { status: 403 }
    );
  }

  const convId = parsed.data.conversationId || `conv_${crypto.randomUUID().slice(0, 12)}`;
  let hasConversation = false;
  if (parsed.data.conversationId) {
    const existingConv = await db.collection("teacherConversations").doc(convId).get();
    hasConversation = existingConv.exists;
    if (
      existingConv.exists &&
      (existingConv.data() as { studentId?: string }).studentId !== auth.user.uid
    ) {
      return NextResponse.json({ error: "Forbidden conversationId." }, { status: 403 });
    }
  }
  const [completedExams, masterySnap, history] = await Promise.all([
    readRecentDocuments(db.collection("examAttempts").where("studentId", "==", auth.user.uid)
      .where("status", "==", "completed"), "assignedDate", 1),
    db.collection("masteryStats").where("studentId", "==", auth.user.uid).limit(10).get(),
    hasConversation ? readRecentDocuments(
      db.collection("teacherMessages").where("conversationId", "==", convId), "createdAt", 8,
    ) : [],
  ]);

  const latestExam = completedExams[0] as ExamAttemptRecord | undefined;
  const weakCh = masterySnap.docs
    .map((d) => d.data() as { chapterName: string; masteryPercent: number })
    .sort((a, b) => a.masteryPercent - b.masteryPercent)
    .slice(0, 4)
    .map((c) => `${c.chapterName} (${c.masteryPercent}%)`);

  const contextSummary = [
    `Target NEET score: ${auth.user.profile.targetScore}/720.`,
    latestExam?.scoreBreakdown
      ? `Latest exam score: ${latestExam.scoreBreakdown.totalScore}/720.`
      : "No full mock exam scored yet.",
    weakCh.length ? `Current focus chapters: ${weakCh.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const recentHistory = history.reverse() as Array<{ role: "student" | "teacher"; text: string }>;

  try {
    const aiRes = await runPersonalAITeacherTurn({
      message: parsed.data.message,
      mode: parsed.data.mode,
      language: parsed.data.language,
      studentContextSummary: contextSummary,
      recentHistory,
      imageBase64: cleanImageBase64,
      imageMimeType: parsed.data.imageMimeType,
      audioBase64: cleanAudioBase64,
      audioMimeType: parsed.data.audioMimeType,
    });

    const resolvedStudentText =
      aiRes.data.transcribedQuestion?.trim() ||
      parsed.data.message.trim() ||
      (cleanImageBase64 ? "Explain the uploaded question image." : "Voice doubt");

    const now = new Date().toISOString();
    const studentMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    const teacherMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;

    const batch = db.batch();
    batch.set(
      db.collection("teacherConversations").doc(convId),
      {
        id: convId,
        studentId: auth.user.uid,
        title: resolvedStudentText.slice(0, 60),
        language: parsed.data.language,
        updatedAt: now,
      },
      { merge: true }
    );
    batch.set(db.collection("teacherMessages").doc(studentMsgId), {
      id: studentMsgId,
      conversationId: convId,
      studentId: auth.user.uid,
      role: "student",
      text: resolvedStudentText,
      isVoiceTurn: Boolean(parsed.data.isVoiceTurn || cleanAudioBase64),
      hasImage: Boolean(cleanImageBase64),
      createdAt: now,
    });
    batch.set(db.collection("teacherMessages").doc(teacherMsgId), {
      id: teacherMsgId,
      conversationId: convId,
      studentId: auth.user.uid,
      role: "teacher",
      text: aiRes.data.reply,
      formulas: aiRes.data.formulas ?? [],
      diagramSpec: aiRes.data.diagramSpec ?? null,
      followUpQuestion: aiRes.data.followUpQuestion ?? null,
      recommendedChapters: aiRes.data.recommendedChapters ?? [],
      createdAt: new Date(Date.now() + 10).toISOString(),
    });
    await batch.commit();

    return NextResponse.json({
      conversationId: convId,
      transcribedQuestion: resolvedStudentText,
      reply: aiRes.data,
    });
  } catch (err) {
    if (isGeminiMinuteLimit(err)) {
      return NextResponse.json({ error: "AI Teacher is busy. Your question is still in the box. Wait a minute, then send it again." },
        { status: 429, headers: { "Retry-After": "60" } });
    }
    if (isGeminiCapacityError(err)) {
      return NextResponse.json({ error: "AI Teacher has reached its usage limit. Your question is still in the box. Try again later." }, { status: 429 });
    }
    return NextResponse.json({ error: "AI Teacher could not reply. Your question is still in the box. Try again." }, { status: 503 });
  }
}
