import { describe, expect, it } from "vitest";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import { computeChapterMastery, computeNextRevisionSchedule } from "@/lib/revision/spaced-repetition";
import { computeQuestionFingerprint, isNearDuplicate } from "@/lib/validation/duplicate-detector";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import {
  hasConsistentExplanationAndKey,
  verifyFourDistinctOptions,
} from "@/lib/ai/exam/question-factory";
import { isPermittedSourceUrl } from "@/lib/ai/exam/pyq-importer";

describe("XP, Spaced Repetition, Validation & Security Helpers", () => {
  it("computes quadratic level progress and idempotent XP events", () => {
    expect(calculateLevelProgress(0).level).toBe(1);
    expect(calculateLevelProgress(150).level).toBe(2);
    expect(calculateLevelProgress(600).level).toBe(3);

    const ev = buildXPEvent({
      studentId: "stu_1",
      action: "fullExamCompletion",
      idempotencyKey: "exam_complete_stu_1_2026-12-06",
    });
    expect(ev.xp).toBe(200);
    expect(ev.id).toBe("exam_complete_stu_1_2026-12-06");
  });

  it("distinguishes an answer value from an explicit multiple-choice index", () => {
    expect(hasConsistentExplanationAndKey({
      explanation: "Wait for the circuit to reach steady state. The answer is 2.5 A.",
      correctOption: 4,
      optionExplanations: { "1": "Incorrect", "2": "Incorrect", "3": "Incorrect", "4": "Using the total current would be incorrect." },
    }).consistent).toBe(true);
    expect(hasConsistentExplanationAndKey({
      explanation: "The answer is option 2.",
      correctOption: 4,
    }).consistent).toBe(false);
  });

  it("advances spaced repetition intervals [1, 3, 7, 14, 30] and resets on error", () => {
    const step1 = computeNextRevisionSchedule({ currentIntervalDays: 1, isCorrect: true, repeatCount: 1 });
    expect(step1.nextIntervalDays).toBe(3);
    expect(step1.nextStatus).toBe("improving");

    const step2 = computeNextRevisionSchedule({ currentIntervalDays: 7, isCorrect: true, repeatCount: 1 });
    expect(step2.nextIntervalDays).toBe(14);
    expect(step2.nextStatus).toBe("mastered");

    const missed = computeNextRevisionSchedule({ currentIntervalDays: 14, isCorrect: false, repeatCount: 2 });
    expect(missed.nextIntervalDays).toBe(1);
    expect(missed.nextStatus).toBe("needs_revision");
  });

  it("dampens mastery for tiny sample sizes and calculates accurately", () => {
    expect(computeChapterMastery({ totalAttempted: 1, totalCorrect: 1 })).toBe(20);
    expect(computeChapterMastery({ totalAttempted: 10, totalCorrect: 8 })).toBe(80);
  });

  it("detects duplicate and near-duplicate stems and validates diagram specs", () => {
    const fp1 = computeQuestionFingerprint("Find equivalent resistance of 6 ohm and 3 ohm in parallel.", ["2", "4", "6", "9"]);
    const fp2 = computeQuestionFingerprint("Find equivalent resistance of 6 ohm and 3 ohm in parallel", ["2", "4", "6", "9"]);
    expect(fp1).toBe(fp2);

    expect(
      isNearDuplicate(
        "Calculate the equivalent resistance between terminals A and B for 6 ohm and 3 ohm resistors",
        ["Calculate the equivalent resistance between terminals A and B for 6 ohm and 3 ohm resistors in circuit"]
      )
    ).toBe(true);

    expect(
      validateDiagramSpec({
        type: "parallel_resistor",
        components: [{ resistance: 6, unit: "ohm" }, { resistance: 3, unit: "ohm" }],
      }).valid
    ).toBe(true);

    expect(
      validateDiagramSpec({
        type: "parallel_resistor",
        components: [{ resistance: 6, unit: "ohm" }],
      }).valid
    ).toBe(false);

    expect(
      verifyFourDistinctOptions([
        { index: 1, text: "10" },
        { index: 2, text: "20" },
        { index: 3, text: "10" },
        { index: 4, text: "30" },
      ])
    ).toBe(false);
    expect(
      verifyFourDistinctOptions([
        { index: 1, text: "10" },
        { index: 2, text: "20" },
        { index: 3, text: "30" },
        { index: 4, text: "40" },
      ])
    ).toBe(true);
  });

  it("permits only allowlisted HTTPS official educational domains", () => {
    expect(isPermittedSourceUrl("https://neet.nta.nic.in/archive/paper.pdf")).toBe(true);
    expect(isPermittedSourceUrl("https://untrusted-scraper.example.com/neet.pdf")).toBe(false);
    expect(isPermittedSourceUrl("http://nta.ac.in/paper.pdf")).toBe(false);
  });

  it("rejects self-contradicting explanations and conflicting answer keys", () => {
    expect(
      hasConsistentExplanationAndKey({
        explanation:
          "Since K_f / K_i = 1/4. Wait! (1/2)^2 = 1/4, so fraction is 1/4. Let's re-verify options: option 1 is 1/4.",
        correctOption: 4,
      }).consistent
    ).toBe(false);

    expect(
      hasConsistentExplanationAndKey({
        explanation: "Substituting M = 3m gives correct answer is option 1.",
        correctOption: 4,
      }).consistent
    ).toBe(false);

    expect(
      hasConsistentExplanationAndKey({
        explanation: "Using v_1 = ((m - M)/(m + M))v = -v/2, we obtain K_f / K_i = (1/2)^2 = 1/4.",
        correctOption: 1,
        optionExplanations: {
          "1": "Correct fraction of kinetic energy retained is 1/4.",
          "2": "Incorrect value.",
          "3": "Incorrect value.",
          "4": "Incorrect value.",
        },
      }).consistent
    ).toBe(true);
  });
});
