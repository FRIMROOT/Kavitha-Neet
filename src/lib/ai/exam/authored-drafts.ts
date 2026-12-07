import { createHash } from "node:crypto";
import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SCOPE_NOTES, OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import { hasAnswerLeakage, hasConsistentExplanationAndKey, verifyFourDistinctOptions } from "@/lib/ai/exam/question-factory";
import { estimateTrainingLevel } from "@/lib/scoring/difficulty-calibration";
import { computeQuestionFingerprint } from "@/lib/validation/duplicate-detector";
import { DiagramSpecSchema, QuestionSolutionBatchSchema } from "@/schemas/ai-schemas";
import type { SanitizedQuestion, TrainingLevel } from "@/types/domain";

export const REVIEW_VERSION = "fresh_mock_blind_v1";
const topics = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic]));
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export type Candidate = { question: SanitizedQuestion; key: 1 | 2 | 3 | 4; intendedLevel: TrainingLevel };

export const DraftSchema = z.object({ questions: z.array(z.object({
  topicId: z.string(), level: z.number().int().min(1).max(5), stem: z.string().min(20),
  answer: z.string().min(1), distractors: z.array(z.string().min(1)).length(3),
})).min(1).max(12) });
const DraftMetadata = z.object({
  type: z.enum(["conceptual", "statement_based", "multiple_statement", "multi_concept", "graph_based", "diagram_based"]),
  diagram: DiagramSpecSchema.optional(),
}).refine(({ type, diagram }) => Boolean(diagram) === (type === "diagram_based" || type === "graph_based") && validateDiagramSpec(diagram).valid);

export function makeCandidate(input: z.infer<typeof DraftSchema>["questions"][number], now: string, aiDraft = false, metadata?: z.infer<typeof DraftMetadata>): Candidate | null {
  const { topicId, level } = input;
  const stem = input.stem.trim();
  const answer = input.answer.trim();
  const topic = topics.get(topicId);
  const chapter = topic && getChapterById(topic.chapterId);
  const choices = [answer, ...input.distractors.map((choice) => choice.trim())];
  if (!topic || !chapter || !Number.isInteger(level) || level < 1 || level > 5 || !stem || choices.length !== 4 || choices.some((value) => !value)) return null;
  const fingerprint = computeQuestionFingerprint(stem, [...choices].sort());
  const options = choices.sort((a, b) => digest(stem + a).localeCompare(digest(stem + b)))
    .map((text, index) => ({ index: index + 1, text })) as SanitizedQuestion["options"];
  const key = options.find(({ text }) => text === answer)!.index;
  if (!verifyFourDistinctOptions(options) || hasAnswerLeakage(stem) || findScopeExclusion([topic.unitId], [stem, ...choices].join(" "))) return null;
  return {
    intendedLevel: level as TrainingLevel, key,
    question: {
      id: "q_fresh_" + fingerprint, version: 1, subject: chapter.subject, classLevel: chapter.classLevel,
      chapterId: chapter.id, chapterName: chapter.name, topic: topic.name, topicId, questionType: metadata?.type ?? "mcq",
      ...(metadata?.diagram ? { diagramSpec: metadata.diagram } : {}),
      difficulty: "medium", stem, options, sourceType: aiDraft ? "ai_generated" : "ncert_aligned", authoredBy: aiDraft ? "gemini" : "authored",
      sourceReference: aiDraft ? "Original Core Exam AI draft · independent blind verification" : "Original authored NEET practice · independent blind verification",
      syllabusVersion: APP_CONFIG.syllabusVersion, validationStatus: "auto_accepted", fingerprint, createdAt: now, updatedAt: now,
    },
  };
}

export function readCandidates(input: string, now: string): Candidate[] {
  return input.trim().split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("#")).map((line, row) => {
    const [topicId, level, stem, answer, first, second, third, extra] = line.split("|").map((part) => part.trim());
    const metadata = extra ? DraftMetadata.parse(JSON.parse(extra)) : undefined;
    const distractors = [first, second, third];
    if (distractors.some((choice) => !choice)) throw new Error("Incomplete source at row " + (row + 1));
    const candidate = makeCandidate({ topicId, level: Number(level), stem, answer, distractors }, now, false, metadata);
    if (!candidate) throw new Error("Unpublishable source at row " + (row + 1));
    return candidate;
  });
}

export async function reviewAuthoredCandidates(slice: Candidate[]) {
  const blindItems = slice.map(({ question }) => ({
    questionId: question.id, subject: question.subject, topicId: question.topicId,
    syllabus: topics.get(question.topicId!)?.subtopics.map(({ name }) => name),
    scopeException: OFFICIAL_SCOPE_NOTES[topics.get(question.topicId!)?.unitId ?? ""],
    stem: question.stem, options: question.options, diagramSpec: question.diagramSpec,
  }));
  return callCoreExamAI({
    model: APP_CONFIG.ai.models.examValidation,
    taskName: "fresh_mock_independent_review",
    promptVersion: REVIEW_VERSION,
    priority: "normal",
    temperature: 0.1,
    timeoutMs: 70_000,
    maxRetries: 0,
    systemInstruction: "Independently solve and validate original NEET UG single-correct questions against the supplied official topic scope. Reject ambiguous, scientifically false, or out-of-scope items. Derive the option before answering. Use a brief worked solution and four short distinct option explanations.",
    prompt: [
      "Calibrate the minimum reasoning a prepared student actually needs. Give 1 step and 1 concept for direct recall or direct substitution in one relationship. Give 2 steps and 1 concept for a causal application of one principle or interpretation of a familiar sign/trend, with interpretsData false if no inference from supplied data is needed. Give 2 steps and 2 concepts for two linked independent principles. Give 3 or more steps only when that many nontrivial scientific inferences are independently necessary. List those inferences in the worked solution for genuinely difficult questions. Inserting numbers, rewriting a formula, converting units and arithmetic do not add steps. MultiStepCalculation means at least two different scientific calculations. InterpretsData means drawing a scientific inference from observations or comparison data. Realistic common mistakes are plausible distractors. Do not exaggerate difficulty.",
      JSON.stringify(blindItems),
    ].join("\n\n"),
    schema: QuestionSolutionBatchSchema,
  });
}

export type AuthoredVerdict = z.infer<typeof QuestionSolutionBatchSchema>["results"][number];

export function assessAuthoredVerdict({ key }: Candidate, verdict?: AuthoredVerdict) {
  const evidence = verdict?.difficultyEvidence;
  const level = evidence && estimateTrainingLevel(evidence);
  const consistent = verdict && hasConsistentExplanationAndKey({
    correctOption: key, explanation: verdict.reasoningSummary, optionExplanations: verdict.optionExplanations,
  }).consistent;
  const validated = Boolean(verdict && evidence && verdict.derivedOption === key &&
    verdict.isScientificallyValid && verdict.hasUniqueCorrectOption && verdict.unitCheckPassed &&
    verdict.diagramConsistent && verdict.syllabusAligned && verdict.confidence >= 0.85 && consistent);
  return { evidence, level, consistent: Boolean(consistent), validated };
}
