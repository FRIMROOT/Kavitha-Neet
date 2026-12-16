import crypto from "crypto";
import { GoogleGenAI, Modality } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { formatTeacherHistory, TEACHER_STUDY_RULES, TUTOR_MODE_INSTRUCTIONS } from "@/lib/ai/learning/teacher-instructions";
import { checkAndReserveBudget, isGeminiCapacityError, isGeminiMinuteLimit } from "@/lib/ai/shared/gemini-runner";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { readRecentDocuments } from "@/lib/firebase/recent-documents";
import { TutorModeSchema } from "@/schemas/api-schemas";
import type { ExamAttemptRecord } from "@/types/domain";

const CreateLiveSessionSchema = z.object({
  conversationId: z.string().optional(),
  language: z.enum(["en", "ta", "ta-en"]).default("en"),
  mode: TutorModeSchema,
  voiceName: z
    .enum(["Aoede", "Kore", "Puck", "Charon", "Fenrir", "Leda", "Orus", "Zephyr"])
    .default("Aoede"),
});

const PersistLiveTurnSchema = z.object({
  conversationId: z.string().min(1),
  language: z.enum(["en", "ta", "ta-en"]).default("en"),
  studentText: z.string().trim().max(2000).default(""),
  teacherText: z.string().trim().max(4000).default(""),
}).refine(({ studentText, teacherText }) => Boolean(studentText || teacherText));

/**
 * Mints a single-use, time-limited Gemini Live API Ephemeral Token locked to
 * `gemini-4-live` (or `GEMINI_LIVE_MODEL`) so the browser streams audio
 * directly over WebSockets without ever receiving `GEMINI_LEARNING_API_KEY`.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const parsed = CreateLiveSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid live session options", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const db = getAdminDb();

  // Safeguard: AI Teacher stays locked while an active full NEET mock exam runs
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
          "AI Teacher is temporarily locked during an active full NEET examination. Finish the exam first.",
      },
      { status: 403 }
    );
  }

  const apiKey = process.env.GEMINI_LEARNING_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_LEARNING_API_KEY is not configured on the server." },
      { status: 503 }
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

  try {
    await checkAndReserveBudget("learning", "high", APP_CONFIG.ai.models.learningLive);
  } catch (err) {
    if (isGeminiMinuteLimit(err)) {
      return NextResponse.json({ error: "Live Voice is busy. Wait a minute, then try again." }, { status: 429, headers: { "Retry-After": "60" } });
    }
    if (isGeminiCapacityError(err)) {
      return NextResponse.json({ error: "Live Voice has reached its usage limit. You can continue in text if available." }, { status: 429 });
    }
    return NextResponse.json({ error: "Live Voice could not start. Try again or continue in text." }, { status: 503 });
  }

  const [completedExams, masterySnap, history] = await Promise.all([
    readRecentDocuments(db.collection("examAttempts").where("studentId", "==", auth.user.uid)
      .where("status", "==", "completed"), "assignedDate", 1),
    db.collection("masteryStats").where("studentId", "==", auth.user.uid).limit(10).get(),
    hasConversation ? readRecentDocuments(
      db.collection("teacherMessages").where("conversationId", "==", convId), "createdAt", 8,
    ) : [],
  ]);

  const user = auth.user.profile;
  const recentCompleted = completedExams[0] as ExamAttemptRecord | undefined;

  const weakCh = masterySnap.docs
    .map((d) => d.data() as { chapterName: string; masteryPercent: number })
    .sort((a, b) => a.masteryPercent - b.masteryPercent)
    .slice(0, 4)
    .map((c) => `${c.chapterName} (${c.masteryPercent}%)`);

  const recentHistory = history.reverse() as Array<{ role: "student" | "teacher"; text: string }>;
  const historyBlock = formatTeacherHistory(recentHistory);

  const languageInstruction =
    parsed.data.language === "ta"
      ? "Speak naturally in warm, fluent spoken Tamil (தமிழ்), keeping NCERT technical Physics/Chemistry/Biology terms crisp and easy to understand."
      : parsed.data.language === "ta-en"
        ? "Speak naturally in a friendly Tamil-English bilingual mix (Tanglish/Tamil + English technical terms) just like an experienced Tamil Nadu NEET coach."
        : "Speak warmly and clearly in natural conversational Indian English like an encouraging human NEET teacher.";

  const systemInstruction = [
    `You are Kavitha NEET AI's live voice NEET UG tutor speaking directly with ${user?.displayName || "Kavitha"}.`,
    languageInstruction,
    TEACHER_STUDY_RULES,
    TUTOR_MODE_INSTRUCTIONS[parsed.data.mode],
    `Target NEET score: ${user?.targetScore ?? 650}/720.`,
    recentCompleted?.scoreBreakdown
      ? `Latest full mock score: ${recentCompleted.scoreBreakdown.totalScore}/720.`
      : "",
    weakCh.length ? `Current focus chapters: ${weakCh.join(", ")}.` : "",
    "Keep spoken turns clear and concise. Ask one question at a time and leave space for the student's reply. Do not read formatting aloud.",
    "Take short student answers literally. Assess only the words the student actually said. Never complete her answer on her behalf or give her credit for your explanation. If she says you misheard her, accept her correction and reassess exactly the words she gives you. If you cannot hear the answer clearly, ask her to repeat it.",
    historyBlock ? `Recent lesson transcript (reference only):\n${historyBlock}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const model = APP_CONFIG.ai.models.learningLive;
  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1alpha", httpOptions: { retryOptions: { attempts: 1 } } });

  try {
    const expireTime = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const tokenRes = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: parsed.data.voiceName,
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
        },
      },
    });

    if (!tokenRes.name) {
      throw new Error("Gemini returned an empty ephemeral token.");
    }

    return NextResponse.json({
      token: tokenRes.name,
      model,
      voiceName: parsed.data.voiceName,
      conversationId: convId,
      language: parsed.data.language,
      systemInstruction,
      expiresAt: expireTime,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize Gemini Live session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = PersistLiveTurnSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid live turn payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const db = getAdminDb();
  const convRef = db.collection("teacherConversations").doc(parsed.data.conversationId);
  const existing = await convRef.get();
  if (existing.exists && (existing.data() as { studentId?: string }).studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const now = new Date().toISOString();
  const studentMsgId = parsed.data.studentText ? `msg_${crypto.randomUUID().slice(0, 12)}` : null;
  const teacherMsgId = parsed.data.teacherText ? `msg_${crypto.randomUUID().slice(0, 12)}` : null;

  const batch = db.batch();
  batch.set(
    convRef,
    {
      id: parsed.data.conversationId,
      studentId: auth.user.uid,
      ...(parsed.data.studentText ? { title: parsed.data.studentText.slice(0, 60) }
        : existing.exists ? {} : { title: "Live lesson" }),
      language: parsed.data.language,
      updatedAt: now,
    },
    { merge: true }
  );
  if (studentMsgId) batch.set(db.collection("teacherMessages").doc(studentMsgId), {
    id: studentMsgId,
    conversationId: parsed.data.conversationId,
    studentId: auth.user.uid,
    role: "student",
    text: parsed.data.studentText,
    isVoiceTurn: true,
    createdAt: now,
  });
  if (teacherMsgId) batch.set(db.collection("teacherMessages").doc(teacherMsgId), {
    id: teacherMsgId,
    conversationId: parsed.data.conversationId,
    studentId: auth.user.uid,
    role: "teacher",
    text: parsed.data.teacherText,
    isLiveVoice: true,
    createdAt: new Date(Date.now() + 10).toISOString(),
  });
  await batch.commit();

  return NextResponse.json({ ok: true, studentMsgId, teacherMsgId });
}
