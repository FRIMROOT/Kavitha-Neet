import { z } from "zod";
import { TUTOR_MODE_IDS } from "@/types/domain";

export const StartExamRequestSchema = z.object({
  examId: z.string().min(1).optional(),
});

export const SkipExamRequestSchema = z.object({
  examId: z.string().min(1).optional(),
  reason: z.string().max(300).optional(),
});

export const FinishExamEarlySchema = z.object({
  attemptId: z.string().min(1),
});

export const ConfirmOMRRequestSchema = z.object({
  attemptId: z.string().regex(/^(?!__.*__$)[\w-]{1,150}$/),
  reviewedUploadId: z.string().regex(/^(?!__.*__$)[\w-]{1,150}$/),
  reviewAccepted: z.literal(true),
  answers: z
    .array(
      z.object({
        questionNumber: z.number().int().min(1).max(180),
        selectedOptions: z.array(z.number().int().min(1).max(4)).max(4),
        status: z.enum(["answered", "unanswered", "multiple_marked"]),
        manuallyReviewed: z.boolean().optional(),
      })
    )
    .length(180)
    .refine((answers) => new Set(answers.map(({ questionNumber }) => questionNumber)).size === 180,
      "Confirm each of the 180 question rows exactly once.")
    .refine((answers) => answers.every(({ selectedOptions, status }) => {
      const count = selectedOptions.length;
      return new Set(selectedOptions).size === count && status === (count === 0 ? "unanswered" : count === 1 ? "answered" : "multiple_marked");
    }), "Each row's status must match its distinct marked bubbles."),
});

export const StartQuizRequestSchema = z.object({
  mode: z.enum(["daily_quiz", "quick_test", "subject_test", "chapter_test", "pyq_practice", "weak_topics", "mistakes"]),
  questionCount: z.number().int().min(5).max(45).default(20),
  subject: z.enum(["Physics", "Chemistry", "Botany", "Zoology", "Mixed"]).optional(),
  chapterId: z.string().optional(),
  topicId: z.string().min(3).max(100).optional(),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]).optional(),
  trainingLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  adaptive: z.boolean().optional(),
  timed: z.boolean().optional(),
  freshGenerate: z.boolean().optional(),
});

export const SubmitQuizRequestSchema = z.object({
  quizId: z.string().min(1),
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedOption: z.number().int().min(1).max(4).nullable(),
    })
  ),
  durationSecondsObserved: z.number().int().min(0).max(14400).default(0),
});

export const TutorModeSchema = z.enum(TUTOR_MODE_IDS).default("explain_simply");

export const TeacherChatRequestSchema = z
  .object({
    conversationId: z.string().optional(),
    message: z.string().max(3000).default(""),
    mode: TutorModeSchema,
    language: z.enum(["en", "ta", "ta-en"]).default("en"),
    isVoiceTurn: z.boolean().optional(),
    imageBase64: z.string().max(12_000_000).optional(),
    imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
    audioBase64: z.string().max(15_000_000).optional(),
    audioMimeType: z
      .enum(["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/mpeg"])
      .optional(),
  })
  .refine(
    (d) =>
      d.message.trim().length > 0 ||
      Boolean(d.imageBase64) ||
      Boolean(d.audioBase64),
    { message: "Provide a text message, voice recording, or image." }
  );

export const UpdateSettingsSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  teachingLanguage: z.enum(["en", "ta", "ta-en"]).optional(),
  dailyStudyMinutes: z.number().int().min(30).max(900).optional(),
  targetScore: z.number().int().min(180).max(720).optional(),
  targetExamDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reducedMotion: z.boolean().optional(),
});

export const GoalUpsertSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(2).max(120),
  metric: z.enum([
    "target_score",
    "daily_questions",
    "daily_study_minutes",
    "weekly_revisions",
    "accuracy_percent",
    "exam_completion",
  ]),
  targetValue: z.number().min(1).max(10000),
  unit: z.string().min(1).max(24),
  period: z.enum(["daily", "weekly", "monthly", "overall"]),
});

export const ReportQuestionSchema = z.object({
  questionId: z.string().min(1),
  attemptId: z.string().optional(),
  reason: z.enum([
    "wrong_answer_key",
    "ambiguous_wording",
    "broken_diagram",
    "duplicate_options",
    "out_of_syllabus",
    "calculation_error",
  ]),
  details: z.string().min(5).max(1000),
});

export const GuardianExcuseExamSchema = z.object({
  studentId: z.string().min(1),
  assignedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(5).max(400),
});

export const BootstrapUserSchema = z.object({
  uid: z.string().min(1),
  email: z.string().email(),
  displayName: z.string().min(2).max(80),
  role: z.enum(["student", "guardian"]),
  linkedStudentId: z.string().optional(),
});
