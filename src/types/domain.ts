export type UserRole = "student" | "guardian";

export type SubjectName = "Physics" | "Chemistry" | "Botany" | "Zoology";

export type ExamSubjectGroup = "Physics" | "Chemistry" | "Biology";

export type DifficultyLevel = "easy" | "medium" | "hard";

export type TrainingLevel = 1 | 2 | 3 | 4 | 5;

export type QuestionType =
  | "mcq"
  | "numerical"
  | "conceptual"
  | "assertion_reason"
  | "statement_based"
  | "match_following"
  | "diagram_based"
  | "graph_based"
  | "chemical_reaction"
  | "molecular_structure"
  | "multiple_statement"
  | "multi_concept";

export type QuestionSourceType =
  | "pyq"
  | "ncert_aligned"
  | "ai_generated"
  | "personalized_reinforcement";

export type QuestionValidationStatus =
  | "generated"
  | "validating"
  | "auto_accepted"
  | "rejected"
  | "quarantined"
  | "retired";

export type ExamAttemptStatus =
  | "scheduled"
  | "available"
  | "in_progress"
  | "grace_period"
  | "awaiting_omr"
  | "omr_uploaded"
  | "recognizing"
  | "review_required"
  | "evaluating"
  | "completed"
  | "skipped"
  | "missed"
  | "failed"
  | "excused";

export type MistakeStatus =
  | "new_mistake"
  | "needs_revision"
  | "improving"
  | "mastered"
  | "due_for_review";

export type TeachingLanguage = "en" | "ta" | "ta-en";

export const TUTOR_MODE_IDS = [
  "strict",
  "teach",
  "relax",
  "explain_simply",
  "detailed_explanation",
  "step_by_step",
  "hint",
  "test_understanding",
  "diagram_explanation",
  "basics",
  "quick_revision",
] as const;

export type TutorMode = (typeof TUTOR_MODE_IDS)[number];

export type AIEngineType = "exam" | "learning";

export type DiagramTemplateType =
  | "parallel_resistor"
  | "series_resistor"
  | "capacitor_circuit"
  | "ray_optics"
  | "force_diagram"
  | "vector_diagram"
  | "pulley_system"
  | "motion_graph"
  | "thermodynamic_graph"
  | "wave_diagram"
  | "projectile_motion"
  | "molecular_structure"
  | "energy_diagram"
  | "kinetics_graph"
  | "cell_structure"
  | "genetics_cross"
  | "biological_cycle"
  | "population_graph"
  | "experimental_setup"
  | "reaction_pathway";

export interface DiagramSpec {
  type: DiagramTemplateType;
  title?: string;
  caption?: string;
  components?: Array<{
    label?: string;
    value?: number | string;
    unit?: string;
    resistance?: number;
    capacitance?: number;
    angleDeg?: number;
    magnitude?: number;
  }>;
  terminals?: string[];
  points?: Array<{ x: number; y: number; label?: string }>;
  links?: Array<{ from: number; to: number; style: "line" | "arrow" | "double" | "triple"; label?: string }>;
  axes?: { xLabel: string; yLabel: string };
  annotations?: string[];
  params?: Record<string, string | number | boolean>;
}

export interface SyllabusChapter {
  id: string;
  subject: SubjectName;
  classLevel: 11 | 12;
  name: string;
  weightagePercent: number;
  topics: string[];
  officialUnitIds?: string[];
  officialTopics?: Array<{ id: string; unitId: string; name: string; subtopics: Array<{ id: string; name: string }> }>;
  keyFormulas?: string[];
  summary?: string;
}

export interface QuestionOption {
  index: 1 | 2 | 3 | 4;
  text: string;
  diagramSpec?: DiagramSpec;
}

export interface SanitizedQuestion {
  id: string;
  version: number;
  subject: SubjectName;
  classLevel: 11 | 12;
  chapterId: string;
  chapterName: string;
  topic: string;
  topicId?: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  estimatedTrainingLevel?: TrainingLevel;
  stem: string;
  assertionText?: string;
  reasonText?: string;
  matchPairs?: { left: string[]; right: string[] };
  tableData?: { headers: string[]; rows: string[][] };
  options: [QuestionOption, QuestionOption, QuestionOption, QuestionOption];
  diagramSpec?: DiagramSpec;
  sourceType: QuestionSourceType;
  authoredBy?: "gemini" | "deterministic" | "import" | "authored";
  templateFamily?: string;
  sourceReference?: string;
  pyqYear?: number;
  syllabusVersion: string;
  validationStatus: QuestionValidationStatus;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProtectedAnswerKey {
  questionId: string;
  questionVersion: number;
  correctOption: 1 | 2 | 3 | 4;
  explanation: string;
  optionExplanations: Record<"1" | "2" | "3" | "4", string>;
  formulas?: string[];
  shortcuts?: string[];
  ncertReference?: string;
  validatorModel: string;
  validatorVersion: string;
  validatedAt: string;
  deterministicCheckPassed: boolean;
}

export interface ExamPaperQuestion extends SanitizedQuestion {
  questionNumber: number;
}

export type ExamPaperMode = "fresh_benchmark" | "revision";

export interface ExamRecord {
  id: string;
  assignedDate: string; // YYYY-MM-DD Asia/Kolkata
  timezone: "Asia/Kolkata";
  blueprintVersion: string;
  paperMode?: ExamPaperMode;
  reusedQuestionCount?: number;
  bookletCode: string;
  omrTemplateVersion: string;
  supersedesExamId?: string;
  totalQuestions: 180;
  totalMarks: 720;
  mainDurationMinutes: 120;
  graceDurationMinutes: 30;
  isReserve?: boolean;
  status: "draft" | "published" | "archived";
  questions: ExamPaperQuestion[];
  createdAt: string;
}

export interface OMRBubbleAnswer {
  questionNumber: number;
  selectedOptions: number[];
  status: "answered" | "unanswered" | "multiple_marked";
  confidence: number;
  needsReview?: boolean;
  cropUrl?: string;
  manuallyReviewed?: boolean;
}

export interface SubjectScoreSummary {
  subject: SubjectName;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  multipleMarked: number;
  marks: number;
  maxMarks: number;
  accuracyPercent: number;
}

export interface DifficultyScoreSummary {
  difficulty: DifficultyLevel;
  total: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracyPercent: number;
}

export interface ScoreBreakdown {
  totalScore: number;
  maxScore: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  multipleMarkedCount: number;
  marksLostToNegative: number;
  attemptPercentage: number;
  accuracyAmongAttempted: number;
  overallCorrectnessPercent: number;
  bySubject: Record<SubjectName, SubjectScoreSummary>;
  byDifficulty: Record<DifficultyLevel, DifficultyScoreSummary>;
  weakChapters: Array<{
    chapterId: string;
    chapterName: string;
    subject: SubjectName;
    correct: number;
    total: number;
    accuracyPercent: number;
  }>;
  gradedAt: string;
  scoringVersion: string;
}

export type OMRSheetLayout = "single" | "red-ab" | "legacy";

export interface ExamAttemptRecord {
  id: string;
  studentId: string;
  examId: string;
  paperMode?: ExamPaperMode;
  assignedDate: string;
  status: ExamAttemptStatus;
  startedAt: string | null;
  mainDeadline: string | null;
  finalDeadline: string | null;
  endedAt: string | null;
  omrUploadedAt: string | null;
  submittedWithinWindow?: boolean;
  graceUsed: boolean;
  graceSecondsUsed: number;
  durationSecondsObserved: number;
  omrUploadIds: string[];
  omrEntryMode?: "scan" | "manual";
  omrSheetLayout?: OMRSheetLayout;
  assignedQuestionIds?: string[];
  responses: OMRBubbleAnswer[];
  scoreBreakdown?: ScoreBreakdown;
  questionScores?: Record<number, { outcome: "correct" | "incorrect" | "unanswered" | "multiple_marked"; marks: number }>;
  xpAwarded?: number;
  personalBest?: boolean;
  teachingStatus?: "pending" | "processing" | "completed" | "partial";
  excuseReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  linkedStudentId?: string;
  targetScore: number;
  targetExamDate: string;
  totalXp: number;
  level: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  uid: string;
  theme: "light" | "dark" | "system";
  teachingLanguage: TeachingLanguage;
  dailyStudyMinutes: number;
  targetScore: number;
  targetExamDate: string;
  reducedMotion: boolean;
  updatedAt: string;
}

export interface SkipRecord {
  id: string;
  studentId: string;
  weekKey: string; // YYYY-Www in Asia/Kolkata
  weeklyAllowance: number;
  skipsUsed: number;
  skippedDates: string[];
  updatedAt: string;
}

export interface MistakeRecord {
  id: string;
  studentId: string;
  questionId: string;
  questionVersion: number;
  subject: SubjectName;
  chapterId: string;
  chapterName: string;
  topic: string;
  selectedOption: number | null;
  correctOption: number;
  explanation: string;
  repeatCount: number;
  status: MistakeStatus;
  intervalDays: number;
  lastAttemptedAt: string;
  nextRevisionAt: string;
  attemptHistory: Array<{
    attemptedAt: string;
    selectedOption: number | null;
    isCorrect: boolean;
    source: "exam" | "quiz" | "practice" | "revision";
  }>;
}

export interface RevisionTask {
  id: string;
  studentId: string;
  questionId: string;
  chapterId: string;
  chapterName: string;
  subject: SubjectName;
  topic: string;
  intervalDays: number;
  dueAt: string;
  status: "pending" | "completed" | "overdue";
  completedAt?: string;
}

export interface StudyPlanTask {
  id: string;
  type: "exam" | "quiz" | "revision" | "chapter_practice" | "mistake_review" | "formula_revision" | "break";
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  href?: string;
  completed: boolean;
  priority: "high" | "medium" | "low";
}

export interface StudyPlan {
  id: string;
  studentId: string;
  dateKey: string;
  summary: string;
  tasks: StudyPlanTask[];
  generatedBy: "ai" | "deterministic";
  createdAt: string;
}

export interface GoalRecord {
  id: string;
  studentId: string;
  title: string;
  metric: "target_score" | "daily_questions" | "daily_study_minutes" | "weekly_revisions" | "accuracy_percent" | "exam_completion";
  targetValue: number;
  currentValue: number;
  unit: string;
  period: "daily" | "weekly" | "monthly" | "overall";
  aiRecommended: boolean;
  updatedAt: string;
}

export interface XPEvent {
  id: string;
  studentId: string;
  action: string;
  xp: number;
  idempotencyKey: string;
  metadata?: Record<string, string | number>;
  createdAt: string;
}

export interface AIUsageStats {
  id: string;
  dateKey: string;
  engine: AIEngineType;
  dailyLimit: number;
  requestsUsed: number;
  failedRequests: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens?: number;
  estimatedCostUsd: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage?: string;
}

export interface WrongAnswerTeaching {
  questionId: string;
  questionVersion: number;
  selectedOption: number | null;
  correctOption: number;
  whySelectedIncorrect: string;
  conceptExplanation: string;
  stepByStepSolution: string[];
  formulas: string[];
  shortcuts: string[];
  commonMisconceptions: string[];
  ncertReference?: string;
  followUpQuestion?: {
    stem: string;
    options: [string, string, string, string];
    correctOption: 1 | 2 | 3 | 4;
    explanation: string;
  };
  language: TeachingLanguage;
  generatedAt: string;
}
