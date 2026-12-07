import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import nextEnv from "@next/env";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { generateStandardOMRPdf } from "@/lib/omr/omr-pdf-generator";
import { preprocessOfficialSinglePageOMR, recognizeOMRPages } from "@/lib/omr/omr-processor";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { scoreExamDeterministic } from "@/lib/scoring/scoring-engine";
import type { ExamPaperQuestion, OMRBubbleAnswer, ProtectedAnswerKey } from "@/types/domain";

const examId = "omr-local-verification";
const marks: Record<number, number[]> = {
  1: [1], 23: [2], 24: [3], 45: [4],
  46: [1], 68: [2], 69: [3], 77: [2, 4], 90: [4],
  91: [1], 113: [2], 114: [3], 135: [4],
  136: [1], 158: [2], 159: [3], 180: [4],
};
const challengeMarks = { ...marks, 32: [3], 59: [1, 3], 122: [2] };
const specialCases: Record<number, string> = { 32: "light single", 59: "one dark and one light", 122: "erase 4 then fill 2", 150: "erase 1 and leave blank" };
const questions = Array.from({ length: 180 }, (_, i) => ({
  id: `omr_qa_${i + 1}`, questionNumber: i + 1, subject: "Physics", difficulty: "easy",
  chapterId: "fixture", chapterName: "OMR test fixture",
})) as ExamPaperQuestion[];
const answerKeys = new Map(questions.map((q) => [q.id, { correctOption: ((q.questionNumber - 1) % 4) + 1 } as ProtectedAnswerKey]));

function response(questionNumber: number, selectedOptions: number[]): OMRBubbleAnswer {
  const status = selectedOptions.length === 2 ? "multiple_marked" : selectedOptions.length ? "answered" : "unanswered";
  return { questionNumber, selectedOptions, status, confidence: 1, needsReview: false };
}

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const [mode, path, variant = "clean"] = process.argv.slice(2);
  if (!path || !["--print", "--preflight", "--photo"].includes(mode)) {
    throw new Error("Use --print <PDF>, --preflight <image>, or --photo <real marked sheet photo>.");
  }
  if (variant !== "clean" && variant !== "challenge") throw new Error("The sheet variant must be clean or challenge.");
  const expectedMarks: Record<number, number[]> = variant === "challenge" ? challengeMarks : marks;
  if (mode === "--print") {
    const bytes = await generateStandardOMRPdf({
      examId, bookletCode: "OMR-QA", studentName: "Practice sheet only", assignedDate: getISTParts().dateKey,
    });
    const pdf = await PDFDocument.load(bytes);
    if (pdf.getPageCount() !== 1) throw new Error("The test fixture must use the one-page OMR layout.");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    const header = "question,clean_marks,challenge_marks,challenge_case,synthetic_key\n";
    const rows = questions.map(({ id, questionNumber: n }) => [n, marks[n]?.join("+") ?? "", (challengeMarks as Record<number, number[]>)[n]?.join("+") ?? "", specialCases[n] ?? "", answerKeys.get(id)!.correctOption].join(","));
    await writeFile(join(dirname(path), "omr-ground-truth.csv"), header + rows.join("\n") + "\n");
    console.log(JSON.stringify({ pages: 1, bubblesToFill: marks, allOtherRows: "blank" }, null, 2));
    return;
  }

  if ((await stat(path)).size > 12 * 1024 * 1024) throw new Error("Use a photo up to 12 MB.");
  const buffer = await readFile(path);
  const { format } = await sharp(buffer).metadata();
  if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("Use a JPEG, PNG, or WebP photo.");
  if (mode === "--preflight") {
    const result = await preprocessOfficialSinglePageOMR(buffer);
    console.log(JSON.stringify({
      quality: result.quality,
      strips: result.columns.map(({ startQuestion, endQuestion }) => [startQuestion, endQuestion]),
    }, null, 2));
    if (!result.quality.acceptable || result.columns.length !== 8) process.exitCode = 1;
    return;
  }

  if (!process.env.GEMINI_EXAM_API_KEY) throw new Error("The Core Exam AI key is unavailable.");
  const result = await recognizeOMRPages({ examId, pages: [{ pageNumber: 1, buffer }] });
  const byNumber = new Map(result.answers.map((answer) => [answer.questionNumber, answer]));
  const truth = questions.map(({ questionNumber }) => response(questionNumber, expectedMarks[questionNumber] ?? []));
  const categories = { answered: { total: 0, matched: 0 }, unanswered: { total: 0, matched: 0 }, multiple_marked: { total: 0, matched: 0 } };
  let bubblesCorrect = 0;
  const mismatches = truth.flatMap(({ questionNumber, selectedOptions: expected, status }) => {
    const answer = byNumber.get(questionNumber);
    const actual = [...(answer?.selectedOptions ?? [])].sort((a, b) => a - b);
    if (answer) bubblesCorrect += [1, 2, 3, 4].filter((option) => expected.includes(option) === actual.includes(option)).length;
    const category = categories[status as keyof typeof categories];
    category.total++;
    if (answer && expected.join() === actual.join() && answer.status === status && answer.confidence > 0) {
      category.matched++;
      return [];
    }
    return [{ question: questionNumber, expected, actual, status: answer?.status ?? "missing", confidence: answer?.confidence ?? 0, needsReview: answer?.needsReview ?? false }];
  });
  const multipleMarks = truth.filter(({ status }) => status === "multiple_marked");
  const multipleMarksFlagged = multipleMarks.every(({ questionNumber }) => byNumber.get(questionNumber)?.needsReview);
  const mark = (responses: OMRBubbleAnswer[]) => scoreExamDeterministic({ questions, answerKeys, responses }).breakdown.totalScore;
  const correctableRows = new Set(mismatches.filter((row) => row.needsReview).map(({ question }) => question));
  const afterReview = truth.flatMap((expected) => {
    if (correctableRows.has(expected.questionNumber)) return [expected];
    const actual = byNumber.get(expected.questionNumber);
    return actual ? [actual] : [];
  });
  console.log(JSON.stringify({
    source: "physical OMR test fixture", variant, bubblesEvaluated: byNumber.size * 4, bubblesCorrect,
    bubblesIncorrect: byNumber.size * 4 - bubblesCorrect, categories,
    rowsMatched: 180 - mismatches.length,
    multipleMarksFlagged, uncertainRows: result.answers.filter(({ needsReview, status }) => needsReview && status !== "multiple_marked").length,
    expectedScore: mark(truth), recognizedScore: mark(result.answers), simulatedFlaggedCorrectionsScore: mark(afterReview),
    reviewRequiredCount: result.reviewRequiredCount,
    rejectedPages: result.rejectedPages,
    mismatches,
  }, null, 2));
  if (mismatches.length || result.rejectedPages.length || !multipleMarksFlagged) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Physical OMR check failed.");
  process.exitCode = 1;
});
