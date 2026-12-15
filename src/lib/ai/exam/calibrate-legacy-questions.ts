import { APP_CONFIG } from "@/config/app-config";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SCOPE_NOTES } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { hasAnswerLeakage, hasConsistentExplanationAndKey, verifyFourDistinctOptions } from "@/lib/ai/exam/question-factory";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { estimateTrainingLevel } from "@/lib/scoring/difficulty-calibration";
import { LegacyQuestionCalibrationSchema } from "@/schemas/ai-schemas";
import type { ProtectedAnswerKey, SanitizedQuestion } from "@/types/domain";

const CALIBRATION_VERSION = "legacy_training_v1";

export async function calibrateLegacyQuestions(chapterId: string, limit: number) {
  const chapter = getChapterById(chapterId);
  if (!chapter?.officialTopics?.length) throw new Error("Choose a chapter with an official topic map.");
  const db = getAdminDb();
  const topics = new Map(chapter.officialTopics.map((topic) => [topic.id, topic]));
  const scope = chapter.officialTopics.map((topic) => `${topic.id} | ${topic.name}: ${topic.subtopics.map((part) => part.name).join("; ")}`).join("\n");
  const unitIds = chapter.officialUnitIds ?? [];
  const scopeNotes = unitIds.map((unit) => OFFICIAL_SCOPE_NOTES[unit]).filter(Boolean).join(" ");
  const questions = await db.collection("questions").where("chapterId", "==", chapterId).where("validationStatus", "==", "auto_accepted").get();
  const candidates = questions.docs.filter((doc) => {
    const q = doc.data() as SanitizedQuestion;
    return !q.estimatedTrainingLevel && q.subject === chapter.subject && q.classLevel === chapter.classLevel &&
      Array.isArray(q.options) && verifyFourDistinctOptions(q.options) && typeof q.stem === "string" && !hasAnswerLeakage(q.stem) &&
      validateDiagramSpec(q.diagramSpec).valid &&
      !findScopeExclusion(unitIds, [q.stem, q.topic, q.assertionText, q.reasonText].filter(Boolean).join(" "));
  });
  if (!candidates.length) return { reviewed: 0, calibrated: 0, skipped: 0 };

  const reviewRef = (id: string) => db.collection("questionValidationRuns").doc(`${id}_${CALIBRATION_VERSION}`);
  const previous = await db.getAll(...candidates.map((doc) => reviewRef(doc.id)));
  const pending = candidates.filter((_, index) => !previous[index].exists).slice(0, Math.max(1, Math.min(limit, 8)));
  if (!pending.length) return { reviewed: 0, calibrated: 0, skipped: candidates.length };

  const payload = pending.map((doc) => {
    const q = doc.data() as SanitizedQuestion;
    return { questionId: doc.id, stem: q.stem, assertionText: q.assertionText, reasonText: q.reasonText, options: q.options, diagramSpec: q.diagramSpec };
  });
  const result = await callCoreExamAI({
    model: APP_CONFIG.ai.models.examValidation,
    promptVersion: CALIBRATION_VERSION,
    taskName: `calibrate_legacy_${chapterId}`,
    priority: "background",
    systemInstruction: "You independently solve NEET UG questions without seeing the original answer. Use only the given information. Flag ambiguity, incorrect options, excluded concepts and unsupported scope. Do not pick a nearest option when none is correct.",
    prompt: [
      `Subject: ${chapter.subject}. Chapter: ${chapter.name}. Use topicId from this official scope, or null if none fits.\n${scope}\n${scopeNotes}`,
      "For each question give your derived option and a brief worked reason. Supply difficultyEvidence with substantive reasoning steps, distinct concepts, whether multi-step calculation and genuine data interpretation are required, and whether the distractors are plausible. A recalled fact or a direct substitution in one familiar formula is one step and one concept. Arithmetic, unit conversion, reading a given number, and restatements do not increase the rating.",
      JSON.stringify(payload),
    ].join("\n\n"),
    schema: LegacyQuestionCalibrationSchema,
    temperature: 0.1,
    timeoutMs: 55000,
    maxRetries: 0,
  });
  const reviews = new Map(result.data.results.map((review) => [review.questionId, review]));
  const checkedAt = new Date().toISOString();
  let calibrated = 0;

  for (const doc of pending) {
    const review = reviews.get(doc.id);
    if (!review) continue;
    const changed = await db.runTransaction(async (tx) => {
      const validationRef = reviewRef(doc.id);
      const [question, keySnap, existing] = await Promise.all([
        tx.get(doc.ref),
        tx.get(db.collection("questionAnswerKeys").doc(doc.id)),
        tx.get(validationRef),
      ]);
      const original = doc.data() as SanitizedQuestion;
      const current = question.data() as SanitizedQuestion | undefined;
      const key = keySnap.data() as ProtectedAnswerKey | undefined;
      if (existing.exists || !current || current.version !== original.version || current.fingerprint !== original.fingerprint ||
          current.validationStatus !== "auto_accepted" || current.estimatedTrainingLevel) return false;

      const topic = review.topicId ? topics.get(review.topicId) : undefined;
      const validKey = key?.questionId === doc.id && key.questionVersion === original.version && key.correctOption === review.derivedOption;
      const explanation = validKey && hasConsistentExplanationAndKey({
        explanation: key.explanation ?? "", correctOption: review.derivedOption, reasoningSummary: review.reasoningSummary,
      }).consistent;
      const passed = Boolean(topic && validKey && key.explanation?.trim() && explanation && review.isScientificallyValid &&
        review.hasUniqueCorrectOption && review.unitCheckPassed && review.diagramConsistent && review.syllabusAligned &&
        review.difficultyEvidence && review.confidence >= 0.85);
      const estimated = passed && review.difficultyEvidence ? estimateTrainingLevel(review.difficultyEvidence) : null;
      tx.set(validationRef, {
        questionId: doc.id, questionVersion: original.version, passed, topicId: topic?.id ?? null,
        storedOption: key?.correctOption ?? null, solverOption: review.derivedOption, evidence: review.difficultyEvidence ?? null,
        issues: review.issues, confidence: review.confidence, solverModel: result.model, estimatedTrainingLevel: estimated, checkedAt,
      });
      if (!estimated || !topic) return false;
      tx.update(doc.ref, { topicId: topic.id, estimatedTrainingLevel: estimated, updatedAt: checkedAt });
      recordQuestionInventoryChanges(db, tx, [[current, { ...current, topicId: topic.id, estimatedTrainingLevel: estimated }]]);
      return true;
    });
    if (changed) calibrated += 1;
  }
  return { reviewed: pending.length, calibrated, skipped: candidates.length - pending.length };
}
