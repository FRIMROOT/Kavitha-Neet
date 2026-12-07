import crypto from "crypto";
import { APP_CONFIG } from "@/config/app-config";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { OFFICIAL_SCOPE_NOTES, OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { getAdminDb } from "@/lib/firebase/admin";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { callLearningAI } from "@/lib/ai/clients/learning-client";
import { PROMPT_VERSIONS } from "@/lib/ai/shared/prompt-versions";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import { estimateTrainingLevel, toLegacyDifficulty, TRAINING_LEVEL_NAMES } from "@/lib/scoring/difficulty-calibration";
import {
  computeQuestionFingerprint,
  isNearDuplicate,
} from "@/lib/validation/duplicate-detector";
import {
  QuestionCandidateBatchSchema,
  QuestionSolutionBatchSchema,
} from "@/schemas/ai-schemas";
import type {
  AIEngineType,
  DifficultyLevel,
  ProtectedAnswerKey,
  QuestionSourceType,
  SanitizedQuestion,
  SubjectName,
  SyllabusChapter,
  TrainingLevel,
} from "@/types/domain";

const SUBJECT_QUESTION_GUIDANCE: Record<SubjectName, string> = {
  Physics: "Use combinations of physical principles, sign conventions, graphs or experiments. Include numerical questions with explicit units and independently computable options. Distractors should reflect an incorrect assumption, unit conversion or sign.",
  Chemistry: "Use physical chemistry calculations, inorganic comparisons and organic selectivity where appropriate to the topic. Supply the conditions, units and balanced equations needed to decide the answer. Choose distractors from plausible reagent, trend or stoichiometric errors.",
  Botany: "Use comparisons, sequence reasoning, experiment interpretation and short groups of NCERT-aligned statements. Avoid rare names, obscure trivia or copying textbook sentences. Wrong options should test realistic plant science misconceptions.",
  Zoology: "Use linked mechanism questions, comparisons, figure interpretation and short groups of statements. Keep health and biotechnology at the published NEET concept level. Make incorrect options reflect adjacent physiological or biological mechanisms.",
};

const LEVEL_REQUIREMENTS: Record<TrainingLevel, string> = {
  1: "Use one fact, relationship, or calculation with one operation.",
  2: "Use a concept or comparison that needs reasoning beyond recall.",
  3: "Use at least two substantive reasoning steps with connected concepts, multi-step calculation, or genuine data interpretation.",
  4: "Every item must require at least three substantive reasoning steps and a combination of connected concepts, calculation steps or data interpretation. Avoid asking for a single formula, slope, definition or routine substitution. Build a chain of decisions, then design all four options as plausible outcomes of that reasoning.",
  5: "Every item must require at least four substantive reasoning steps and three connected syllabus concepts, with multi-step calculation or data interpretation. Preserve fair wording and explicitly state necessary conditions.",
};

export interface QuestionFactoryResult {
  generated: number;
  accepted: number;
  rejected: number;
  duplicatesSkipped: number;
  acceptedIds: string[];
  rejectionCounts: { scope: number; structure: number; diagram: number; validation: number };
  validationFailures: Record<string, number>;
  acceptedLevels: Partial<Record<TrainingLevel, number>>;
  usage: { requests: number; inputTokens: number; outputTokens: number; thinkingTokens: number };
}

export function verifyFourDistinctOptions(options: Array<{ index?: number; text: string }>): boolean {
  if (options.length !== 4) return false;
  const indices = new Set(options.map((o) => o.index));
  if (indices.size !== 4 || ![1, 2, 3, 4].every((i) => indices.has(i))) return false;
  const normalized = options.map((o) => o.text.normalize("NFKC").replace(/−/g, "-")
    .replace(/\\(?:left|right)\b/g, "").replace(/\$/g, "").replace(/\s+/g, " ").trim().toLowerCase());
  if (normalized.some((t) => t.length === 0)) return false;
  return new Set(normalized).size === 4;
}

export function hasAnswerLeakage(stem: string): boolean {
  return /\b(correct\s+(answer|option)\s+(is|:)|ans\s*[:=]\s*\(?[1-4]\)?)/i.test(stem);
}

/**
 * Rejects questions where the explanation or reasoning contains drafting corrections
 * ("Wait!", "Let's re-verify") or names an option number conflicting with correctOption.
 */
export function hasConsistentExplanationAndKey(params: {
  explanation: string;
  correctOption: 1 | 2 | 3 | 4;
  optionExplanations?: Record<"1" | "2" | "3" | "4", string>;
  reasoningSummary?: string;
}): { consistent: boolean; reason?: string } {
  const selfCorrectionPattern =
    /\b(?:wait[!,]|let'?s\s+re-?verify\b|let'?s\s+double[- ]?check\b|let'?s\s+stick\s+to\b|correction:|oops\b|my\s+mistake\b|actually,)/i;

  if (selfCorrectionPattern.test(params.explanation)) {
    return { consistent: false, reason: "Explanation contains self-contradiction or drafting correction." };
  }
  if (params.reasoningSummary && selfCorrectionPattern.test(params.reasoningSummary)) {
    return { consistent: false, reason: "Validator reasoning contains drafting uncertainty." };
  }

  const checkExplicitOptionConflict = (text: string, sourceLabel: string): string | null => {
    const patterns = [
      /\b(?:answer|correct\s+choice)(?:\s+(?:is|:)|:)\s*option\s*\(?([1-4])\)?\b/gi,
      /\bcorrect\s+option(?:\s+(?:is|:)|:)\s*(?:option\s*)?\(?([1-4])\)?\b/gi,
      /\boption\s*\(?([1-4])\)?\s+is\s+(?:correct|right|the\s+(?:correct\s+)?answer|the\s+fraction)\b/gi,
      /\boption\s*\(?([1-4])\)?\s+(?:matches|gives)\s+the\s+correct\b/gi,
    ];
    for (const pat of patterns) {
      let match: RegExpExecArray | null;
      while ((match = pat.exec(text)) !== null) {
        const mentioned = Number(match[1]);
        if (mentioned !== params.correctOption) {
          return `${sourceLabel} states option ${mentioned}, conflicting with key ${params.correctOption}.`;
        }
      }
    }
    return null;
  };

  const expConflict = checkExplicitOptionConflict(params.explanation, "Explanation");
  if (expConflict) return { consistent: false, reason: expConflict };

  if (params.reasoningSummary) {
    const valConflict = checkExplicitOptionConflict(params.reasoningSummary, "Validator reasoning");
    if (valConflict) return { consistent: false, reason: valConflict };
  }

  if (params.optionExplanations) {
    const correctOptExp = params.optionExplanations[String(params.correctOption) as "1" | "2" | "3" | "4"] || "";
    if (/^\s*(?:\*\*|\()?\s*(?:(?:this|the)\s+(?:option|answer|choice)\s+is\s+)?(?:incorrect|wrong|invalid)\b/i.test(correctOptExp)) {
      return { consistent: false, reason: "Marked correct option explanation states it is incorrect." };
    }
  }

  return { consistent: true };
}

export async function generateAndValidateQuestionBatch(params: {
  engine?: AIEngineType;
  chapter: SyllabusChapter;
  count?: number;
  difficultyMix?: DifficultyLevel;
  trainingLevel?: TrainingLevel;
  topicId?: string;
  sourceType?: Exclude<QuestionSourceType, "pyq">;
  weakTopics?: string[];
  interactive?: boolean;
  preview?: boolean;
  publishAcceptedOnly?: boolean;
  preferConceptual?: boolean;
}): Promise<QuestionFactoryResult> {
  const engine = params.engine ?? "exam";
  const maxInteractive = params.interactive ? 12 : 20;
  const count = Math.min(maxInteractive, Math.max(1, params.count ?? APP_CONFIG.ai.questionBatchSize));
  const sourceType = params.sourceType ?? "ncert_aligned";
  const callTimeoutMs = params.interactive ? 40000 : 75000;
  const callMaxRetries = 1;
  const allowedTopics = (params.chapter.officialTopics ?? []).filter((topic) => !params.topicId || topic.id === params.topicId);
  if (params.topicId && allowedTopics.length === 0) {
    throw new Error("The requested topic does not belong to this chapter.");
  }
  const topicNames = new Map(allowedTopics.map(({ id, name }) => [id, name]));
  const allowedUnitIds = [...new Set(allowedTopics.map(({ unitId }) => unitId))];
  const scope = allowedTopics.map(({ id, name, subtopics }) => `${id} | ${name}: ${subtopics.map((part) => part.name).join("; ")}`).join("\n");
  const scopeNotes = [...new Set(allowedTopics.map((topic) => OFFICIAL_SCOPE_NOTES[topic.unitId]).filter(Boolean))].join(" ");

  const db = getAdminDb();
  const existingSnap = await db
    .collection("questions")
    .where("chapterId", "==", params.chapter.id)
    .limit(200)
    .get();
  const existingFingerprints = new Set<string>();
  const existingStems: string[] = [];
  for (const doc of existingSnap.docs) {
    const d = doc.data() as SanitizedQuestion;
    existingFingerprints.add(d.fingerprint);
    existingStems.push(d.stem);
  }

  const avoidStemsSample = existingStems.slice(-18).map((s, i) => `${i + 1}. ${s.slice(0, 140)}`);

  const prompt = [
    `Generate ${count} original NEET UG single-best-answer MCQ questions for:`,
    `Subject: ${params.chapter.subject} | Class: ${params.chapter.classLevel}`,
    `Chapter ID: ${params.chapter.id} | Chapter Name: ${params.chapter.name}`,
    "Copy the requested subject, classLevel and chapterId exactly into every item. A topic ID never replaces a chapter ID.",
    scope ? `Official topic scope. Set topicId to an exact ID from this list:\n${scope}` : `Topics: ${params.chapter.topics.join(", ")}`,
    scopeNotes,
    params.trainingLevel
      ? `Target level ${params.trainingLevel}: ${TRAINING_LEVEL_NAMES[params.trainingLevel]}. ${LEVEL_REQUIREMENTS[params.trainingLevel]}`
      : params.difficultyMix ? `Target legacy difficulty: ${params.difficultyMix}.` : "Prefer NEET-standard and advanced application; include some conceptual and challenge items.",
    "Training levels: 1 uses direct recall or one operation; 2 uses concept application; 3 combines familiar concepts or data in at least two steps; 4 adds multi-step calculation, linked concepts or interpretation; 5 uses at least four substantive steps and three linked syllabus concepts with rich data or calculation.",
    SUBJECT_QUESTION_GUIDANCE[params.chapter.subject],
    params.preferConceptual ? "Prefer original conceptual, data or diagram interpretation and mixed-concept problems. Avoid numerical reskins of the same scenario." : "",
    "Vary the patterns across a batch. Use assertionText and reasonText for assertion_reason, matchPairs.left and matchPairs.right for match_following, and tableData for a data table. Include numbered statements in the stem. Keep each question self-contained.",
    params.weakTopics?.length ? `Reinforce concepts around: ${params.weakTopics.join(", ")}` : "",
    avoidStemsSample.length > 0
      ? `Avoid repeating or closely paraphrasing these already-used scenarios:\n${avoidStemsSample.join("\n")}`
      : "",
    `Rules:`,
    `1. Never reproduce copyrighted textbook passages verbatim or claim these are previous-year questions.`,
    `2. Every question must have exactly 4 distinct options indexed 1, 2, 3, 4 and exactly one scientifically unambiguous correct answer.`,
    `3. Solve each item before composing distractors. Choose numbers for which the answer is exact and included in the four choices. Return the proposed correct option without a derivation. Discard and replace a draft if the answer does not match an option.`,
    `4. Use KaTeX LaTeX ($...$) for mathematical and chemical equations.`,
    "5. Use structured diagramSpec on questions or options where the rendered figure aids clarity. Graphs need labeled axes and plotted points in real units. Force and vector diagrams need a label, positive magnitude and counterclockwise angleDeg for each vector. The capacitor template depicts two parallel capacitors. The lens template illustrates an object between F and 2F of a converging lens. Use the fixed wave, optics and projectile templates for qualitative questions only.",
    "6. For molecular_structure, reaction_pathway, experimental_setup, cell_structure and biological_cycle, supply labeled points with x/y from 0 to 100 and links with zero-based from/to point indices. Use line, double or triple for bonds and arrows with short labels for reaction steps. Choose short labels and space them clearly.",
  ]
    .filter(Boolean)
    .join("\n");

  const caller = engine === "exam" ? callCoreExamAI : callLearningAI;
  const modelGen =
    engine === "exam"
      ? APP_CONFIG.ai.models.examGeneration
      : APP_CONFIG.ai.models.learningGeneration;
  const modelVal =
    engine === "exam"
      ? APP_CONFIG.ai.models.examValidation
      : APP_CONFIG.ai.models.learningValidation;

  const genRes = await caller({
    model: modelGen,
    promptVersion:
      engine === "exam" ? PROMPT_VERSIONS.examGeneration : PROMPT_VERSIONS.learningGeneration,
    taskName: `generate_${params.chapter.id}`,
    priority: "background",
    systemInstruction:
      "You are a senior NEET UG paper setter creating scientifically rigorous, original single-correct MCQs aligned strictly to NCERT Class 11 and 12. Always derive numerical values completely before finalizing the answer option.",
    prompt,
    schema: params.publishAcceptedOnly
      ? QuestionCandidateBatchSchema.extend({ questions: QuestionCandidateBatchSchema.shape.questions.max(count) })
      : QuestionCandidateBatchSchema,
    temperature: 0.4,
    timeoutMs: callTimeoutMs,
    maxRetries: params.publishAcceptedOnly ? 0 : callMaxRetries,
  });
  const usage = {
    requests: genRes.requests,
    inputTokens: genRes.inputTokens,
    outputTokens: genRes.outputTokens,
    thinkingTokens: genRes.thinkingTokens,
  };
  const acceptedLevels: QuestionFactoryResult["acceptedLevels"] = {};
  const validationFailures: Record<string, number> = {};

  // Pre-filter structural, consistency & duplicate checks before burning validator tokens
  const candidates: Array<{
    tempId: string;
    item: (typeof genRes.data.questions)[number];
    fingerprint: string;
  }> = [];
  let duplicatesSkipped = 0;
  const rejectionCounts = { scope: 0, structure: 0, diagram: 0, validation: 0 };

  for (const q of genRes.data.questions) {
    const publicText = [
      q.stem, q.topic, q.assertionText, q.reasonText,
      ...(q.matchPairs?.left ?? []), ...(q.matchPairs?.right ?? []),
      ...(q.tableData?.headers ?? []), ...(q.tableData?.rows.flat() ?? []),
      ...q.options.map(({ text }) => text),
    ].filter((value): value is string => typeof value === "string");
    const diagrams = [q.diagramSpec, ...q.options.map((option) => option.diagramSpec)];
    if (findScopeExclusion(allowedUnitIds, publicText.join(" ")) ||
        q.chapterId !== params.chapter.id || q.subject !== params.chapter.subject || q.classLevel !== params.chapter.classLevel ||
        (topicNames.size > 0 && (!q.topicId || !topicNames.has(q.topicId)))) {
      rejectionCounts.scope += 1;
      continue;
    }
    if (
      !verifyFourDistinctOptions(q.options) ||
      publicText.some(hasAnswerLeakage) ||
      (q.questionType === "assertion_reason" && (!q.assertionText?.trim() || !q.reasonText?.trim())) ||
      (q.questionType === "match_following" && !q.matchPairs) ||
      q.tableData?.rows.some((row) => row.length !== q.tableData?.headers.length)
    ) {
      rejectionCounts.structure += 1;
      continue;
    }
    if (diagrams.some((diagram) => !validateDiagramSpec(diagram).valid) ||
        (["diagram_based", "graph_based", "molecular_structure"].includes(q.questionType) && !diagrams.some(Boolean))) {
      rejectionCounts.diagram += 1;
      continue;
    }

    const fp = computeQuestionFingerprint(
      q.stem,
      q.options.map((o) => o.text)
    );
    if (existingFingerprints.has(fp) || isNearDuplicate(q.stem, existingStems, 0.62)) {
      duplicatesSkipped += 1;
      continue;
    }
    existingFingerprints.add(fp);
    existingStems.push(q.stem);

    candidates.push({
      tempId: `q_${crypto.randomUUID().slice(0, 12)}`,
      item: q,
      fingerprint: fp,
    });
  }

  const preRejected = rejectionCounts.scope + rejectionCounts.structure + rejectionCounts.diagram;

  if (candidates.length === 0) {
    return {
      generated: genRes.data.questions.length,
      accepted: 0,
      rejected: preRejected,
      duplicatesSkipped,
      acceptedIds: [],
      rejectionCounts,
      validationFailures,
      acceptedLevels,
      usage,
    };
  }

  // Independent validation WITHOUT showing the generator's correctOption!
  const blindPayload = candidates.map((c) => ({
    questionId: c.tempId,
    subject: c.item.subject,
    chapterName: c.item.chapterName,
    topicId: c.item.topicId,
    stem: c.item.stem,
    assertionText: c.item.assertionText,
    reasonText: c.item.reasonText,
    matchPairs: c.item.matchPairs,
    tableData: c.item.tableData,
    diagramSpec: c.item.diagramSpec,
    options: c.item.options,
  }));

  const valRes = await caller({
    model: modelVal,
    promptVersion: PROMPT_VERSIONS.examValidation,
    taskName: `validate_${params.chapter.id}`,
    priority: "normal",
    systemInstruction:
      "You are an independent NEET UG subject-matter verification solver. Solve each question from first principles without guessing. Reject any ambiguous, multi-correct, unit-mismatched, or scientifically flawed question.",
    prompt: [
      "Independently solve each question and complete difficultyEvidence. A memorized fact or direct substitution in one familiar formula is one step and one concept, even if you describe several operations. Do not count arithmetic, unit conversion, reading a given number, or checking a second simple statement as a new concept. A substantive calculation requires more than reformatting or substituting values. Use interpretsData only for genuinely inferring a relationship, trend, or result from data. Mark plausibleDistractors only when the distractors test realistic mistakes.",
      "For a valid item, use reasoningSummary for a concise worked solution, normally 2 to 5 short sentences, with calculations and units. Give one short sentence for each option. For a flawed item, report the flaw briefly and reject it. Do not include trial calculations or select the nearest value when no option matches.",
      scope ? `Judge syllabusAligned against the stated topic ID, scope and limits:\n${scope}\n${scopeNotes}` : `Syllabus scope: ${params.chapter.topics.join(", ")}`,
      JSON.stringify(blindPayload),
    ].join("\n\n"),
    schema: QuestionSolutionBatchSchema,
    temperature: 0.1,
    timeoutMs: callTimeoutMs,
    maxRetries: callMaxRetries,
  });

  const valMap = new Map(valRes.data.results.map((r) => [r.questionId, r]));
  usage.requests += valRes.requests;
  usage.inputTokens += valRes.inputTokens;
  usage.outputTokens += valRes.outputTokens;
  usage.thinkingTokens += valRes.thinkingTokens;
  const now = new Date().toISOString();
  const batch = db.batch();
  const acceptedIds: string[] = [];
  let rejected = preRejected;

  for (const c of candidates) {
    const ver = valMap.get(c.tempId);
    const matchesGenerator = ver?.derivedOption === c.item.correctOption;
    const finalConsistency = hasConsistentExplanationAndKey({
      explanation: ver?.reasoningSummary ?? "",
      correctOption: c.item.correctOption,
      optionExplanations: ver?.optionExplanations,
    });
    const passed =
      Boolean(ver) &&
      matchesGenerator &&
      finalConsistency.consistent &&
      Boolean(ver?.isScientificallyValid) &&
      Boolean(ver?.hasUniqueCorrectOption) &&
      Boolean(ver?.unitCheckPassed) &&
      Boolean(ver?.diagramConsistent) &&
      Boolean(ver?.syllabusAligned) &&
      (topicNames.size === 0 || Boolean(ver?.difficultyEvidence)) &&
      (ver?.confidence ?? 0) >= 0.85;

    const chapterMeta = params.chapter;
    const estimatedTrainingLevel = ver?.difficultyEvidence ? estimateTrainingLevel(ver.difficultyEvidence) : undefined;
    if (passed && estimatedTrainingLevel) {
      acceptedLevels[estimatedTrainingLevel] = (acceptedLevels[estimatedTrainingLevel] ?? 0) + 1;
    }
    if (!passed) {
      const flags = ver ? {
        answerMismatch: !matchesGenerator,
        scientificAccuracy: !ver.isScientificallyValid,
        multipleOrNoCorrectAnswers: !ver.hasUniqueCorrectOption,
        units: !ver.unitCheckPassed,
        diagram: !ver.diagramConsistent,
        syllabus: !ver.syllabusAligned,
        difficultyEvidence: topicNames.size > 0 && !ver.difficultyEvidence,
        lowConfidence: ver.confidence < 0.85,
        inconsistentExplanation: !finalConsistency.consistent,
      } : { missingVerdict: true };
      for (const [flag, failed] of Object.entries(flags)) {
        if (failed) validationFailures[flag] = (validationFailures[flag] ?? 0) + 1;
      }
      rejected += 1;
      rejectionCounts.validation += 1;
      if (params.publishAcceptedOnly) continue;
    }
    const sortedOptions = [...c.item.options].sort((a, b) => a.index - b.index) as SanitizedQuestion["options"];

    const questionDoc: SanitizedQuestion = {
      id: c.tempId,
      version: 1,
      subject: chapterMeta.subject,
      classLevel: chapterMeta.classLevel,
      chapterId: chapterMeta.id,
      chapterName: chapterMeta.name,
      topic: (c.item.topicId && topicNames.get(c.item.topicId)) || c.item.topic,
      ...(c.item.topicId && topicNames.has(c.item.topicId) ? { topicId: c.item.topicId } : {}),
      questionType: c.item.questionType,
      difficulty: estimatedTrainingLevel ? toLegacyDifficulty(estimatedTrainingLevel) : c.item.difficulty,
      ...(estimatedTrainingLevel ? { estimatedTrainingLevel } : {}),
      stem: c.item.stem,
      ...(c.item.assertionText ? { assertionText: c.item.assertionText } : {}),
      ...(c.item.reasonText ? { reasonText: c.item.reasonText } : {}),
      ...(c.item.matchPairs ? { matchPairs: c.item.matchPairs } : {}),
      ...(c.item.tableData ? { tableData: c.item.tableData } : {}),
      options: sortedOptions,
      ...(c.item.diagramSpec ? { diagramSpec: c.item.diagramSpec } : {}),
      sourceType,
      authoredBy: "gemini",
      syllabusVersion: APP_CONFIG.syllabusVersion,
      validationStatus: passed ? "auto_accepted" : "rejected",
      fingerprint: c.fingerprint,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(db.collection("questions").doc(c.tempId), questionDoc);
    batch.set(db.collection("questionValidationRuns").doc(`${c.tempId}_v1`), {
      questionId: c.tempId,
      passed,
      generatorOption: c.item.correctOption,
      validatorOption: ver?.derivedOption ?? null,
      issues: [
        ...(ver?.issues ?? ["Missing validator response"]),
        ...(topicNames.size > 0 && !ver?.difficultyEvidence ? ["Missing independent difficulty evidence"] : []),
        ...(!finalConsistency.consistent && finalConsistency.reason ? [finalConsistency.reason] : []),
      ],
      confidence: ver?.confidence ?? 0,
      reasoningSummary: ver?.reasoningSummary ?? "",
      difficultyEvidence: ver?.difficultyEvidence ?? null,
      validatedAt: now,
    });

    if (passed && ver) {
      const answerKeyDoc: ProtectedAnswerKey = {
        questionId: c.tempId,
        questionVersion: 1,
        correctOption: ver.derivedOption,
        explanation: ver.reasoningSummary,
        optionExplanations: ver.optionExplanations,
        ...(c.item.ncertReference ? { ncertReference: c.item.ncertReference } : {}),
        validatorModel: valRes.model,
        validatorVersion: PROMPT_VERSIONS.examValidation,
        validatedAt: now,
        deterministicCheckPassed: true,
      };
      batch.set(db.collection("questionAnswerKeys").doc(c.tempId), answerKeyDoc);
      acceptedIds.push(c.tempId);
    }
  }

  if (!params.preview && (!params.publishAcceptedOnly || acceptedIds.length > 0)) await batch.commit();

  return {
    generated: genRes.data.questions.length,
    accepted: acceptedIds.length,
    rejected,
    duplicatesSkipped,
    acceptedIds,
    rejectionCounts,
    validationFailures,
    acceptedLevels,
    usage,
  };
}

export async function auditQuestionInventory(): Promise<{
  totalAccepted: number;
  bySubject: Record<SubjectName, number>;
  understockedChapters: SyllabusChapter[];
  topicInventory: Array<{ chapterId: string; topicId: string; count: number }>;
}> {
  const db = getAdminDb();
  const snap = await db
    .collection("questions")
    .where("validationStatus", "==", "auto_accepted")
    .select("subject", "chapterId", "topicId", "estimatedTrainingLevel")
    .get();

  const bySubject: Record<SubjectName, number> = {
    Physics: 0,
    Chemistry: 0,
    Botany: 0,
    Zoology: 0,
  };
  const byChapter = new Map<string, number>();
  const subjectByChapter = new Map(NEET_SYLLABUS.map((chapter) => [chapter.id, chapter.subject]));
  const topics = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, { chapterId: topic.chapterId, topicId: topic.id, count: 0 }]));

  for (const doc of snap.docs) {
    const d = doc.data() as Pick<SanitizedQuestion, "subject" | "chapterId" | "topicId" | "estimatedTrainingLevel">;
    if (bySubject[d.subject] !== undefined) bySubject[d.subject] += 1;
    byChapter.set(d.chapterId, (byChapter.get(d.chapterId) ?? 0) + 1);
    const topic = d.topicId ? topics.get(d.topicId) : undefined;
    if (topic && topic.chapterId === d.chapterId && subjectByChapter.get(d.chapterId) === d.subject && d.estimatedTrainingLevel) topic.count += 1;
  }

  const understockedChapters = NEET_SYLLABUS.filter((c) => (byChapter.get(c.id) ?? 0) < 25).sort(
    (a, b) => (byChapter.get(a.id) ?? 0) - (byChapter.get(b.id) ?? 0)
  );

  const topicInventory = [...topics.values()].sort((a, b) => {
    const aSubject = subjectByChapter.get(a.chapterId);
    const bSubject = subjectByChapter.get(b.chapterId);
    return a.count - b.count || (aSubject && bSubject ? bySubject[aSubject] - bySubject[bSubject] : 0);
  });

  return {
    topicInventory,
    totalAccepted: snap.size,
    bySubject,
    understockedChapters,
  };
}
