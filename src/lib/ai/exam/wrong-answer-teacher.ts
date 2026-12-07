import { APP_CONFIG } from "@/config/app-config";
import { getAdminDb } from "@/lib/firebase/admin";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { callLearningAI } from "@/lib/ai/clients/learning-client";
import { PROMPT_VERSIONS } from "@/lib/ai/shared/prompt-versions";
import { WrongAnswerTeachingBatchSchema } from "@/schemas/ai-schemas";
import type {
  AIEngineType,
  ProtectedAnswerKey,
  SanitizedQuestion,
  TeachingLanguage,
  WrongAnswerTeaching,
} from "@/types/domain";

export function buildExplanationCacheKey(
  questionId: string,
  version: number,
  selectedOption: number | null,
  language: TeachingLanguage
): string {
  return `${questionId}_v${version}_opt${selectedOption ?? 0}_${language}`;
}

export async function generateWrongAnswerTeachings(params: {
  engine: AIEngineType;
  language: TeachingLanguage;
  bounded?: boolean;
  items: Array<{
    question: SanitizedQuestion;
    answerKey: ProtectedAnswerKey;
    selectedOption: number | null;
  }>;
}): Promise<WrongAnswerTeaching[]> {
  if (params.items.length === 0) return [];
  const db = getAdminDb();
  const results: WrongAnswerTeaching[] = [];
  const toGenerate: typeof params.items = [];

  // Batch cache lookup via db.getAll
  if (APP_CONFIG.ai.cacheEnabled) {
    const keyEntries = params.items.map((item) => ({
      item,
      cacheKey: buildExplanationCacheKey(
        item.question.id,
        item.question.version,
        item.selectedOption,
        params.language
      ),
    }));
    const cachedMap = new Map<string, WrongAnswerTeaching>();
    for (let i = 0; i < keyEntries.length; i += 30) {
      const slice = keyEntries.slice(i, i + 30);
      const snaps = await db.getAll(...slice.map((e) => db.collection("aiExplanations").doc(e.cacheKey)));
      for (const s of snaps) {
        if (s.exists) cachedMap.set(s.id, s.data() as WrongAnswerTeaching);
      }
    }
    for (const entry of keyEntries) {
      const hit = cachedMap.get(entry.cacheKey);
      if (hit) {
        results.push(hit);
      } else {
        toGenerate.push(entry.item);
      }
    }
  } else {
    toGenerate.push(...params.items);
  }

  const batchSize = APP_CONFIG.ai.teachingBatchSize;
  const caller = params.engine === "exam" ? callCoreExamAI : callLearningAI;
  const model =
    params.engine === "exam"
      ? APP_CONFIG.ai.models.examTeacher
      : APP_CONFIG.ai.models.learningTeacher;

  let hadBatchFailure = false;

  for (let i = 0; i < toGenerate.length; i += batchSize) {
    const slice = toGenerate.slice(i, i + batchSize);
    const payload = slice.map((s) => ({
      questionId: s.question.id,
      subject: s.question.subject,
      chapterName: s.question.chapterName,
      topic: s.question.topic,
      stem: s.question.stem,
      options: s.question.options,
      selectedOption: s.selectedOption,
      correctOption: s.answerKey.correctOption,
      baseExplanation: s.answerKey.explanation,
    }));

    const langInstruction =
      params.language === "ta"
        ? "Write conceptExplanation and whySelectedIncorrect in clear Tamil with scientific terms kept in English."
        : params.language === "ta-en"
          ? "Write in a supportive Tamil-English bilingual mix suitable for a NEET student in Tamil Nadu."
          : "Write in clear, encouraging English.";

    try {
      const aiRes = await caller({
        model,
        promptVersion: PROMPT_VERSIONS.teaching,
        taskName: `wrong_answer_teaching_${params.engine}`,
        priority: params.engine === "exam" ? "high" : "normal",
        systemInstruction: [
          "You are an empathetic, rigorous NEET UG tutor.",
          langInstruction,
          "IMPORTANT: Never claim to know the student's unobserved mental reasoning solely from an OMR bubble. Use tentative phrasing such as 'You may have confused...' or 'If the question was left unanswered...'.",
          "Include a fresh followUpQuestion testing the same core concept from a slightly different angle.",
        ].join(" "),
        prompt: `Generate personalized teaching for these incorrect/unanswered NEET questions:\n${JSON.stringify(payload)}`,
        schema: WrongAnswerTeachingBatchSchema,
        temperature: 0.25,
        ...(params.bounded ? { timeoutMs: 35_000, maxRetries: 0 } : {}),
      });

      const now = new Date().toISOString();
      const batch = db.batch();

      for (const t of aiRes.data.teachings) {
        const matched = slice.find((s) => s.question.id === t.questionId);
        if (!matched) continue;

        const record: WrongAnswerTeaching = {
          questionId: t.questionId,
          questionVersion: matched.question.version,
          selectedOption: matched.selectedOption,
          correctOption: matched.answerKey.correctOption,
          whySelectedIncorrect: t.whySelectedIncorrect,
          conceptExplanation: t.conceptExplanation,
          stepByStepSolution: t.stepByStepSolution,
          formulas: t.formulas,
          shortcuts: t.shortcuts,
          commonMisconceptions: t.commonMisconceptions,
          ncertReference: t.ncertReference ?? matched.answerKey.ncertReference,
          followUpQuestion: t.followUpQuestion,
          language: params.language,
          generatedAt: now,
        };

        const cacheKey = buildExplanationCacheKey(
          matched.question.id,
          matched.question.version,
          matched.selectedOption,
          params.language
        );
        batch.set(db.collection("aiExplanations").doc(cacheKey), record);
        results.push(record);
      }

      await batch.commit();
    } catch {
      // Preserve cached & already-generated teachings; stop further batches on quota/API failure
      hadBatchFailure = true;
      break;
    }
  }

  if (hadBatchFailure && results.length === 0) {
    throw new Error("Wrong-answer teaching failed due to AI unavailability.");
  }

  return results;
}
