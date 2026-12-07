import { describe, expect, it } from "vitest";
import { scoreExamDeterministic, scorePracticeAnswers } from "@/lib/scoring/scoring-engine";
import type { ExamPaperQuestion, OMRBubbleAnswer, ProtectedAnswerKey } from "@/types/domain";

function makeQuestion(num: number, subject: ExamPaperQuestion["subject"], difficulty: ExamPaperQuestion["difficulty"]): ExamPaperQuestion {
  return {
    id: `q_${num}`,
    questionNumber: num,
    version: 1,
    subject,
    classLevel: 11,
    chapterId: `${subject.toLowerCase()}_ch1`,
    chapterName: `${subject} Chapter 1`,
    topic: "Core Topic",
    questionType: "mcq",
    difficulty,
    stem: `Sample question ${num}`,
    options: [
      { index: 1, text: "A" },
      { index: 2, text: "B" },
      { index: 3, text: "C" },
      { index: 4, text: "D" },
    ],
    sourceType: "ncert_aligned",
    syllabusVersion: "NEET_UG_2026_v1",
    validationStatus: "auto_accepted",
    fingerprint: `fp_${num}`,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

describe("NEET Deterministic Scoring Engine", () => {
  it("calculates +4 correct, -1 incorrect, -1 multiple-marked, and 0 unanswered accurately", () => {
    const questions: ExamPaperQuestion[] = [
      makeQuestion(1, "Physics", "easy"),
      makeQuestion(2, "Physics", "medium"),
      makeQuestion(3, "Chemistry", "hard"),
      makeQuestion(4, "Botany", "easy"),
      makeQuestion(5, "Zoology", "medium"),
    ];

    const answerKeys = new Map<string, ProtectedAnswerKey>();
    for (const q of questions) {
      answerKeys.set(q.id, {
        questionId: q.id,
        questionVersion: 1,
        correctOption: 2,
        explanation: "Option 2 is correct.",
        optionExplanations: { "1": "x", "2": "ok", "3": "x", "4": "x" },
        validatorModel: "gemini-2.5-pro",
        validatorVersion: "exam_val_v1",
        validatedAt: "2026-01-01T00:00:00Z",
        deterministicCheckPassed: true,
      });
    }

    const responses: OMRBubbleAnswer[] = [
      { questionNumber: 1, selectedOptions: [2], status: "answered", confidence: 0.99 }, // +4
      { questionNumber: 2, selectedOptions: [1], status: "answered", confidence: 0.96 }, // -1
      { questionNumber: 3, selectedOptions: [2, 3], status: "multiple_marked", confidence: 0.8 }, // -1
      { questionNumber: 4, selectedOptions: [], status: "unanswered", confidence: 0.95 }, // 0
      { questionNumber: 5, selectedOptions: [2], status: "answered", confidence: 0.98 }, // +4
    ];

    const { breakdown } = scoreExamDeterministic({ questions, answerKeys, responses });

    expect(breakdown.correctCount).toBe(2);
    expect(breakdown.incorrectCount).toBe(2); // 1 wrong + 1 multiple marked
    expect(breakdown.multipleMarkedCount).toBe(1);
    expect(breakdown.unansweredCount).toBe(1);
    expect(breakdown.totalScore).toBe(6); // 4 - 1 - 1 + 0 + 4 = 6
    expect(breakdown.maxScore).toBe(20);
    expect(breakdown.marksLostToNegative).toBe(2);
    expect(breakdown.accuracyAmongAttempted).toBe(50);
    expect(breakdown.bySubject.Physics.marks).toBe(3);
    expect(breakdown.bySubject.Chemistry.marks).toBe(-1);
    expect(breakdown.bySubject.Botany.marks).toBe(0);
    expect(breakdown.bySubject.Zoology.marks).toBe(4);
  });

  it("scores practice quizzes deterministically", () => {
    const res = scorePracticeAnswers([
      { selectedOption: 1, correctOption: 1 },
      { selectedOption: 2, correctOption: 3 },
      { selectedOption: null, correctOption: 4 },
    ]);
    expect(res.correct).toBe(1);
    expect(res.incorrect).toBe(1);
    expect(res.unanswered).toBe(1);
    expect(res.marks).toBe(3);
    expect(res.accuracyPercent).toBe(50);
  });
});
