import { describe, expect, it } from "vitest";
import { scoreExamDeterministic } from "@/lib/scoring/scoring-engine";
import { computeNextRevisionSchedule } from "@/lib/revision/spaced-repetition";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import type { ExamPaperQuestion, OMRBubbleAnswer, ProtectedAnswerKey } from "@/types/domain";

describe("180-Question Mock Exam to Mistake & XP Workflow Benchmark", () => {
  it("evaluates a full 180-question exam (45 Phy, 45 Chem, 45 Bot, 45 Zoo) deterministically", () => {
    const subjects: ExamPaperQuestion["subject"][] = ["Physics", "Chemistry", "Botany", "Zoology"];
    const questions: ExamPaperQuestion[] = [];
    const keys = new Map<string, ProtectedAnswerKey>();
    const responses: OMRBubbleAnswer[] = [];

    let qNum = 1;
    for (const subject of subjects) {
      for (let i = 0; i < 45; i++) {
        const id = `q_${qNum}`;
        const difficulty = i < 14 ? "easy" : i < 36 ? "medium" : "hard";
        questions.push({
          id,
          questionNumber: qNum,
          version: 1,
          subject,
          classLevel: 12,
          chapterId: `${subject.toLowerCase()}_1`,
          chapterName: `${subject} Core`,
          topic: "Topic A",
          questionType: "mcq",
          difficulty,
          stem: `Q${qNum} stem`,
          options: [
            { index: 1, text: "Opt 1" },
            { index: 2, text: "Opt 2" },
            { index: 3, text: "Opt 3" },
            { index: 4, text: "Opt 4" },
          ],
          sourceType: "ncert_aligned",
          syllabusVersion: "NEET_UG_2026_v1",
          validationStatus: "auto_accepted",
          fingerprint: `fp_${qNum}`,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        });

        keys.set(id, {
          questionId: id,
          questionVersion: 1,
          correctOption: 1,
          explanation: "Explanation",
          optionExplanations: { "1": "c", "2": "w", "3": "w", "4": "w" },
          validatorModel: "gemini-2.5-pro",
          validatorVersion: "exam_val_v1",
          validatedAt: "2026-01-01T00:00:00Z",
          deterministicCheckPassed: true,
        });

        // 150 correct, 20 wrong, 10 unanswered
        if (qNum <= 150) {
          responses.push({ questionNumber: qNum, selectedOptions: [1], status: "answered", confidence: 0.98 });
        } else if (qNum <= 170) {
          responses.push({ questionNumber: qNum, selectedOptions: [3], status: "answered", confidence: 0.91 });
        } else {
          responses.push({ questionNumber: qNum, selectedOptions: [], status: "unanswered", confidence: 0.95 });
        }

        qNum++;
      }
    }

    const { breakdown, outcomes } = scoreExamDeterministic({ questions, answerKeys: keys, responses });
    expect(breakdown.maxScore).toBe(720);
    expect(breakdown.totalScore).toBe(150 * 4 - 20); // 580
    expect(outcomes).toHaveLength(180);

    const xpEv = buildXPEvent({
      studentId: "stu_1",
      action: "fullExamCompletion",
      idempotencyKey: "exam_done_1",
    });
    const lvl = calculateLevelProgress(xpEv.xp);
    expect(lvl.level).toBe(2);

    const mistakeSchedule = computeNextRevisionSchedule({
      currentIntervalDays: 1,
      isCorrect: false,
      repeatCount: 1,
    });
    expect(mistakeSchedule.nextIntervalDays).toBe(1);
  });
});
