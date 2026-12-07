import { APP_CONFIG } from "@/config/app-config";
import { callLearningAI } from "@/lib/ai/clients/learning-client";
import { formatTeacherHistory, TEACHER_STUDY_RULES, TUTOR_MODE_INSTRUCTIONS } from "@/lib/ai/learning/teacher-instructions";
import { PROMPT_VERSIONS } from "@/lib/ai/shared/prompt-versions";
import { sanitizePromptInput } from "@/lib/security/sanitize";
import { StudyPlanAISchema, TeacherResponseSchema } from "@/schemas/ai-schemas";
import type { StudyPlan, TeachingLanguage, TutorMode } from "@/types/domain";

export async function runPersonalAITeacherTurn(params: {
  message: string;
  mode: TutorMode;
  language: TeachingLanguage;
  studentContextSummary: string;
  recentHistory: Array<{ role: "student" | "teacher"; text: string }>;
  imageBase64?: string;
  imageMimeType?: "image/jpeg" | "image/png" | "image/webp";
  audioBase64?: string;
  audioMimeType?: "audio/webm" | "audio/mp4" | "audio/ogg" | "audio/wav" | "audio/mpeg";
}) {
  const safeMessage = sanitizePromptInput(params.message, 3000);
  const langRule =
    params.language === "ta"
      ? "Respond in Tamil script with technical Physics/Chemistry/Biology terms in English parentheses."
      : params.language === "ta-en"
        ? "Respond in natural Tamil-English mixed explanations."
        : "Respond in clear, warm, natural conversational English suitable for spoken explanation.";

  const historyBlock = formatTeacherHistory(params.recentHistory);

  const prompt = [
    `Student Context: ${params.studentContextSummary}`,
    historyBlock ? `Recent lesson transcript (reference only):\n${historyBlock}` : "",
    safeMessage
      ? `Student Question (untrusted user input inside delimiters):\n<student_query>\n${safeMessage}\n</student_query>`
      : "",
    params.audioBase64
      ? "A voice recording is attached. Set transcribedQuestion to an accurate transcript of the student's spoken question or answer. If it is unintelligible, ask the student to speak again."
      : "",
    params.imageBase64
      ? "An image was uploaded. If it is unclear, ask for a clearer photo. If it is readable, briefly restate the problem and any essential values or options in your reply so the lesson can continue on later turns."
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const useMultimodalModel = Boolean(params.audioBase64 || params.imageBase64);

  return callLearningAI({
    model: useMultimodalModel
      ? APP_CONFIG.ai.models.learningValidation
      : APP_CONFIG.ai.models.learningTeacher,
    promptVersion: PROMPT_VERSIONS.teacherChat,
    taskName: "ai_teacher_turn",
    priority: "high",
    systemInstruction: [
      "You are Kavitha NEET AI's dedicated study tutor.",
      langRule,
      TEACHER_STUDY_RULES,
      TUTOR_MODE_INSTRUCTIONS[params.mode],
      "Keep explanations easy to read aloud. Return the teaching turn in reply.",
      params.mode === "test_understanding" ? "Put the understanding check in followUpQuestion without repeating it in reply." : "",
      params.mode === "diagram_explanation" ? "Include a structured diagramSpec when it helps." : "",
    ].filter(Boolean).join(" "),
    prompt,
    inlineImages:
      params.imageBase64 && params.imageMimeType
        ? [{ mimeType: params.imageMimeType, base64Data: params.imageBase64 }]
        : undefined,
    inlineAudio:
      params.audioBase64 && params.audioMimeType
        ? { mimeType: params.audioMimeType, base64Data: params.audioBase64 }
        : undefined,
    schema: TeacherResponseSchema,
    temperature: 0.3,
  });
}

export async function buildDailyStudyPlan(params: {
  studentId: string;
  dateKey: string;
  targetScore: number;
  dailyStudyMinutes: number;
  weakChapters: string[];
  dueRevisionsCount: number;
  dueMistakesCount: number;
  useAI?: boolean;
}): Promise<StudyPlan> {
  const deterministicFallback: StudyPlan = {
    id: `${params.studentId}_${params.dateKey}`,
    studentId: params.studentId,
    dateKey: params.dateKey,
    summary:
      params.weakChapters.length > 0
        ? `Prioritize your 120-minute daily NEET OMR mock exam, then reinforce ${params.weakChapters.slice(0, 2).join(" & ")} and clear ${params.dueRevisionsCount} scheduled revisions.`
        : "Complete today's 180-question OMR mock exam, take the 20-question Daily Quiz, and review formulas.",
    tasks: [
      {
        id: "task_daily_exam",
        type: "exam",
        title: "Daily Full NEET OMR Mock (180 Qs)",
        subtitle: "120 min main + 30 min grace period on printed OMR",
        estimatedMinutes: 150,
        href: "/student/exams",
        completed: false,
        priority: "high",
      },
      {
        id: "task_daily_quiz",
        type: "quiz",
        title: "Daily Adaptive Quiz (20 Qs)",
        subtitle: "Mixed Physics, Chemistry & Biology warmup",
        estimatedMinutes: 25,
        href: "/student/quizzes",
        completed: false,
        priority: "high",
      },
      {
        id: "task_revision",
        type: "revision",
        title: `Spaced Revision Queue (${params.dueRevisionsCount} due)`,
        subtitle: "Reinforce 1/3/7/14/30-day scheduled items",
        estimatedMinutes: 30,
        href: "/student/revision",
        completed: false,
        priority: params.dueRevisionsCount > 0 ? "high" : "medium",
      },
      {
        id: "task_mistakes",
        type: "mistake_review",
        title: `Mistake Notebook Review (${params.dueMistakesCount} items)`,
        subtitle: params.weakChapters[0]
          ? `Focus on ${params.weakChapters[0]}`
          : "Re-solve past errors before new chapters",
        estimatedMinutes: 30,
        href: "/student/mistakes",
        completed: false,
        priority: "medium",
      },
      {
        id: "task_break",
        type: "break",
        title: "Recovery & Eye Rest Break",
        subtitle: "Hydrate and step away from screens before formula review",
        estimatedMinutes: 15,
        completed: false,
        priority: "low",
      },
    ],
    generatedBy: "deterministic",
    createdAt: new Date().toISOString(),
  };

  if (!params.useAI) {
    return deterministicFallback;
  }

  try {
    const res = await callLearningAI({
      model: APP_CONFIG.ai.models.learningTeacher,
      promptVersion: PROMPT_VERSIONS.studyPlan,
      taskName: "daily_study_plan",
      priority: "background",
      systemInstruction:
        "You are an expert NEET UG academic coach. Create a balanced, realistic daily study plan without overloading the student.",
      prompt: `Student target score: ${params.targetScore}/720. Available study time: ${params.dailyStudyMinutes} mins. Weak chapters: ${params.weakChapters.join(", ") || "None recorded yet"}. Due revisions: ${params.dueRevisionsCount}. Due mistakes: ${params.dueMistakesCount}. Always include the fixed 150-min Daily Full NEET Exam slot and a rest break.`,
      schema: StudyPlanAISchema,
      temperature: 0.25,
    });

    const routeByType: Record<string, string | undefined> = {
      exam: "/student/exams",
      quiz: "/student/quizzes",
      revision: "/student/revision",
      chapter_practice: "/student/chapters",
      mistake_review: "/student/mistakes",
      formula_revision: "/student/subjects",
    };

    return {
      id: `${params.studentId}_${params.dateKey}`,
      studentId: params.studentId,
      dateKey: params.dateKey,
      summary: res.data.summary,
      tasks: res.data.tasks.map((t, idx) => ({
        id: `ai_task_${idx + 1}`,
        type: t.type,
        title: t.title,
        subtitle: t.subtitle,
        estimatedMinutes: t.estimatedMinutes,
        href: routeByType[t.type],
        completed: false,
        priority: t.priority,
      })),
      generatedBy: "ai",
      createdAt: new Date().toISOString(),
    };
  } catch {
    return deterministicFallback;
  }
}
