import { describe, expect, it } from "vitest";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS, OFFICIAL_TOPICS, OFFICIAL_UNITS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { createNumericalInventory } from "@/lib/ai/exam/numerical-templates";
import { estimateTrainingLevel } from "@/lib/scoring/difficulty-calibration";
import { chooseAdaptiveTrainingLevel, type PracticeOutcome } from "@/lib/scoring/adaptive-practice";
import { TRAINING_LEVELS, TRAINING_QUOTAS, selectTrainingQuestions } from "@/lib/scheduling/training-blueprint";
import type { SanitizedQuestion, SubjectName } from "@/types/domain";
import { configuredGeminiWindows, nextGeminiWindow } from "../../functions/src/shared/gemini-project-quota";
import { planTopicExpansion } from "@/lib/ai/exam/topic-expansion";

describe("official syllabus coverage", () => {
  it("resumes due jobs and prioritizes empty official topics before replenishment", () => {
    const entries = [
      { topicId: "deferred", chapterId: "one", count: 0 },
      { topicId: "retried", chapterId: "one", count: 0 },
      { topicId: "new", chapterId: "two", count: 0 },
      { topicId: "covered", chapterId: "two", count: 1 },
    ];
    const checkpoints = new Map([["deferred", { nextEligibleAt: 20 }], ["retried", { lastAttemptAt: 5 }]]);
    expect(planTopicExpansion(entries, checkpoints, 10).map(({ topicId, requested }) => [topicId, requested]))
      .toEqual([["retried", 1], ["new", 1]]);
    expect(planTopicExpansion(entries.map((entry) => ({ ...entry, count: 2 })), new Map(), 10)[0].requested).toBe(2);
  });

  it("maps all 50 numbered units to valid chapters and unique topics and subtopics", () => {
    for (const [subject, count] of [["Physics", 20], ["Chemistry", 20], ["Biology", 10]] as const) {
      const actual = OFFICIAL_UNITS.filter((unit) => unit.officialSubject === subject).map((unit) => unit.number);
      expect(actual).toEqual(Array.from({ length: count }, (_, index) => index + 1));
    }
    expect(new Set(NEET_SYLLABUS.map((chapter) => chapter.id)).size).toBe(42);
    expect(new Set(OFFICIAL_TOPICS.map((topic) => topic.id)).size).toBe(135);
    const subtopics = OFFICIAL_TOPICS.flatMap((topic) => topic.subtopics);
    expect(new Set(subtopics.map((part) => part.id)).size).toBe(511);
    for (const unit of OFFICIAL_UNITS) {
      for (const chapterId of unit.chapterIds) {
        const chapter = NEET_SYLLABUS.find((item) => item.id === chapterId);
        expect(chapter?.officialUnitIds).toContain(unit.id);
        expect(chapter?.officialTopics.some((topic) => topic.unitId === unit.id && topic.subtopics.length > 0)).toBe(true);
      }
    }
    expect(NEET_SYLLABUS.every((chapter) => chapter.officialTopics.length > 0)).toBe(true);
    expect(NEET_SYLLABUS.find((chapter) => chapter.id === "phy_12_current_electricity")?.officialTopics).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "phy-12-circuits" })])
    );
  });

  it("excludes the known out-of-scope topics without excluding in-scope devices", () => {
    expect(findScopeExclusion(["phy-12"], "Measure the cell's EMF with a potentiometer wire.")).toBe("Potentiometer");
    expect(findScopeExclusion(["phy-12"], "Calculate the missing resistance of the metre bridge.")).toBeUndefined();
    expect(findScopeExclusion(["chem-8"], "Find the half-life of the first-order reaction.")).toBeUndefined();
  });
});

describe("training level and numerical inventory", () => {
  it("uses independent evidence and checks distractor quality before assigning advanced levels", () => {
    const baseline = { reasoningSteps: 1, distinctConcepts: 1, multiStepCalculation: false, interpretsData: false, plausibleDistractors: true };
    expect(estimateTrainingLevel(baseline)).toBe(1);
    expect(estimateTrainingLevel({ ...baseline, reasoningSteps: 2 })).toBe(2);
    expect(estimateTrainingLevel({ ...baseline, reasoningSteps: 2, distinctConcepts: 2 })).toBe(3);
    expect(estimateTrainingLevel({ ...baseline, reasoningSteps: 3, interpretsData: true })).toBe(4);
    expect(estimateTrainingLevel({ ...baseline, reasoningSteps: 4, distinctConcepts: 3, multiStepCalculation: true })).toBe(5);
    expect(estimateTrainingLevel({ ...baseline, reasoningSteps: 5, distinctConcepts: 4, interpretsData: true, plausibleDistractors: false })).toBe(2);
  });

  it("generates 300 stable, unique numerical questions and scores each from a separate protected key", () => {
    const records = createNumericalInventory("2026-12-07T00:00:00.000Z");
    const nextRun = createNumericalInventory("2026-12-08T00:00:00.000Z");
    expect(records).toHaveLength(300);
    expect(new Set(records.map(({ question }) => question.fingerprint)).size).toBe(300);
    expect(records.map(({ question }) => question.id)).toEqual(nextRun.map(({ question }) => question.id));

    const expected = {
      "stopping-distance": (index: number) => (12 + 2 * index) * (index % 2 + 1) + (6 + index) ** 2,
      "liquid-mixture": (index: number) => 24 + 3 * index,
      "loaded-dc-network": (index: number) => 1 + index / 2,
      "freezing-point-electrolyte": (index: number) => Number(((index + 1) * 0.744).toFixed(3)),
      "mass-to-grams": (index: number) => (12 + 3 * index) / 1000,
      "opposing-forces": (index: number) => 4 + index,
      "isolated-series-capacitors": (index: number) => 6 * (index + 1) * (index + 2) ** 2,
      "mass-from-moles": (index: number) => 11 * (index + 1),
      "weighted-isotope-mass": (index: number) => 21 + 2 * index,
      "precipitate-percentage-yield": () => 75,
      "buffer-after-neutralization": (index: number) => Number(Math.log10((7 + index) / (11 - index)).toFixed(3)),
      "microspore-count": (index: number) => 20 + 12 * index,
      "triploid-endosperm": (index: number) => 18 + 3 * index,
      "plant-testcross-linkage": (index: number) => 60 + 20 * index,
      "linked-loci-plus-independent-marker": (index: number) => 40 + 16 * index,
      "minute-ventilation": (index: number) => 4500 + 450 * index,
      "cardiac-stroke-volume": (index: number) => 70 + 5 * index,
      "ventilation-and-cardiac-output": (index: number) => Number((1 + index / 6).toFixed(3)),
      "collision-friction-spring": (index: number) => Number(Math.sqrt(((index + 4) ** 2 - (index + 5)) / 25).toFixed(3)),
      "nernst-to-gibbs": (index: number) => Number((-212.3 + 5.7128 * Math.log10([0.01, 0.02, 0.05, 0.1, 0.2, 0.5][index])).toFixed(1)),
      "endosperm-marker-copy-number": (index: number) => 40 + 5 * index,
      "selection-and-random-mating": (index: number) => Number((100 * ((4 + index) / (24 + index)) ** 2).toFixed(3)),
      "cardiac-output-over-time": (index: number) => 16.2 + 0.9 * index,
      "blood-component-ratio": (index: number) => Number(((32 - index) / (18 + index)).toFixed(3)),
      "filtration-and-water-reabsorption": (index: number) => Number((1.44 + 0.072 * index).toFixed(3)),
      "net-renal-solute-reabsorption": (index: number) => 980 + 245 * index,
      "same-minute-ventilation": (index: number) => 900 + 100 * index,
      "respiratory-quotient-from-rates": (index: number) => Number(((6 + index) / (8 + 2 * index)).toFixed(3)),
      "hardy-weinberg-carrier-count": (index: number) => 20 * (index + 2) * (8 - index),
      "axonal-conduction-time": (index: number) => Number((14 + 48 / (6 + index)).toFixed(3)),
      "cardiac-output-and-oxygen-difference": (index: number) => 3.5 * (6 + index) * (10 + index),
      "pascal-lift": (index: number) => 120 + 24 * index,
      "tangential-linear-angular-speed": (index: number) => 0.6 * (index + 2),
      "vertical-circle-bottom-tension": (index: number) => 120 + 60 * index,
      "thin-lenses-in-contact-image": (index: number) => 30 + 15 * index,
      "moving-rod-lorentz-balance": (index: number) => (index + 3) ** 2,
      "stock-solution-dilution": (index: number) => Number((0.8 / (4 + index)).toFixed(3)),
      "first-order-fraction-in-time": (index: number) => 50 + 10 * index,
      "solubility-threshold-after-dilution": (index: number) => 4 / 10 ** (index + 5),
      "dominant-phenotype-testcross": (index: number) => 90 + 12 * index,
      "net-photosynthesis-with-light-period": (index: number) => 40 + 8 * index,
      "conditional-genotype-in-dihybrid": (index: number) => 240 + 40 * index,
      "ecosystem-energy-after-respiration-and-loss": (index: number) => 180 + 18 * index,
      "elevated-projectile-impact-speed": (index: number) => Number(Math.sqrt(4 * (index + 3) ** 2 + 100 * (index + 2) ** 2).toFixed(3)),
      "raoult-vapor-composition": (index: number) => Number((600 / (8 + index)).toFixed(3)),
      "linear-organ-growth": (index: number) => 5 + index,
      "differential-quadrat-density": (index: number) => 230 + 30 * index,
      "dna-content-cell-cycle-count": (index: number) => 6 + index,
      "gas-exchange-respiratory-mixture": (index: number) => [20, 25, 30, 40, 60, 70][index],
      "ecosystem-net-population-density": (index: number) => Number(((225 + 22 * index) / 15).toFixed(3)),
    } as const;
    for (const { question, key } of records) {
      const family = question.templateFamily as keyof typeof expected;
      const index = Number(question.id.split("_").at(-1));
      expect(question.syllabusVersion).toBe(OFFICIAL_SYLLABUS.id);
      expect(question).not.toHaveProperty("correctOption");
      expect(key.questionId).toBe(question.id);
      expect(Number(question.options.find((option) => option.index === key.correctOption)?.text.split(" ")[0])).toBeCloseTo(expected[family](index), 10);
      expect(new Set(question.options.map((option) => option.text)).size).toBe(4);
    }
  });
});

describe("five-level 180-question blueprint", () => {
  const subjects = Object.keys(TRAINING_QUOTAS) as SubjectName[];
  const fixture = createNumericalInventory("2026-12-07T00:00:00.000Z")[0].question;

  function makePool(subject: SubjectName): SanitizedQuestion[] {
    const chapters = NEET_SYLLABUS.filter((chapter) => chapter.subject === subject);
    return TRAINING_LEVELS.flatMap((level) => Array.from({ length: TRAINING_QUOTAS[subject][level] + 1 }, (_, index) => {
      const chapter = chapters[index % chapters.length];
      const id = `${subject}-${level}-${index}`;
      return {
        ...fixture, id, fingerprint: id, subject, chapterId: chapter.id, topicId: chapter.officialTopics[0].id,
        estimatedTrainingLevel: level, templateFamily: undefined,
      };
    }));
  }

  it("selects 45 per track, matches the level totals and prefers unused questions", () => {
    const paper = subjects.flatMap((subject) => {
      const result = selectTrainingQuestions(makePool(subject), subject, new Set([`${subject}-3-0`]));
      expect(result.gaps).toEqual([]);
      expect(result.selected).toHaveLength(45);
      expect(result.selected.map((item) => item.id)).not.toContain(`${subject}-3-0`);
      return result.selected;
    });
    expect(TRAINING_LEVELS.map((level) => paper.filter((question) => question.estimatedTrainingLevel === level).length)).toEqual([18, 27, 72, 45, 18]);
    expect(new Set(paper.map((question) => question.id)).size).toBe(180);
  });

  it("reports a level gap and leaves room instead of replacing it with easier or unmapped items", () => {
    const pool = makePool("Physics").filter((question) => question.estimatedTrainingLevel !== 5);
    const fake = { ...pool[0], id: "unmapped", fingerprint: "unmapped", topicId: "unknown", estimatedTrainingLevel: 5 } as const;
    const result = selectTrainingQuestions([...pool, fake], "Physics", new Set());
    expect(result.selected).toHaveLength(41);
    expect(result.gaps).toEqual([{ subject: "Physics", level: 5, needed: 4, available: 0 }]);
  });
});

describe("adaptive practice", () => {
  const completed = (id: number, correct: number, unanswered = 0): PracticeOutcome => ({
    trainingLevel: 3, status: "completed", completedAt: `2026-12-0${id}T08:00:00Z`,
    questionIds: Array.from({ length: 5 }, (_, index) => `${id}-${index}`),
    summary: { correct, incorrect: 5 - correct - unanswered, unanswered },
  });

  it("raises after 15 distinct questions at 80% and lowers when fewer than half are correct", () => {
    expect(chooseAdaptiveTrainingLevel([completed(1, 4), completed(2, 4), completed(3, 4)])).toBe(4);
    expect(chooseAdaptiveTrainingLevel([completed(1, 1, 4), completed(2, 1, 4), completed(3, 1, 4)])).toBe(2);
  });

  it("holds the latest level for insufficient, repeated, unsubmitted, or unrelated-level evidence", () => {
    const previous = completed(1, 5);
    expect(chooseAdaptiveTrainingLevel([])).toBe(2);
    expect(chooseAdaptiveTrainingLevel([completed(1, 1)])).toBe(2);
    expect(chooseAdaptiveTrainingLevel([previous, previous, previous, { ...completed(2, 5), status: "in_progress" }])).toBe(3);
    expect(chooseAdaptiveTrainingLevel([previous, completed(2, 5), { ...completed(3, 5), trainingLevel: 4 }])).toBe(4);
  });
});

describe("shared Gemini quota windows", () => {
  it("enforces independently configured input token and monthly spend reservations", () => {
    const [project, model] = configuredGeminiWindows("test", {
      GEMINI_PROJECT_INPUT_TPM_LIMIT: "1000", GEMINI_PROJECT_DAILY_INPUT_TOKENS: "2000",
      GEMINI_PROJECT_MONTHLY_MICRO_USD: "20", GEMINI_PROJECT_REQUEST_RESERVATION_MICRO_USD: "10",
      GEMINI_MODEL_LIMITS: '{"test":{"tpm":300}}',
    });
    const now = Date.parse("2026-12-07T08:00:00Z");
    const once = nextGeminiWindow(project, undefined, now, false, 700);
    expect(() => nextGeminiWindow(project, once, now, true, 101)).toThrow(/input token/);
    expect(() => nextGeminiWindow(project, once, now + 61_000, true, 100)).toThrow(/monthly/);
    const twice = nextGeminiWindow(project, once, now + 61_000, false, 900);
    expect(twice.monthlyReservedMicros).toBe(20);
    expect(() => nextGeminiWindow(project, twice, now + 122_000, false, 401)).toThrow(/daily.*token/);
    expect(() => nextGeminiWindow(model, undefined, now, false, 301)).toThrow(/input token/);
  });

  it("uses the same model bucket with a provider model prefix and reserves shared headroom", () => {
    const env = { GEMINI_PROJECT_RPM_LIMIT: "5", GEMINI_MODEL_LIMITS: '{"test-model":{"rpd":3}}' };
    const windows = configuredGeminiWindows("test-model", env);
    expect(configuredGeminiWindows("models/test-model", env)).toEqual(windows);
    expect(windows.map(({ id }) => id)).toEqual(["project", "model_test-model"]);
    const now = Date.parse("2026-12-07T07:59:55Z");
    const usage = { recent: [now - 60_001, now - 40_000, now - 20_000, now - 15_000, now - 1000] };
    expect(() => nextGeminiWindow(windows[0], usage, now, true)).toThrow(/rolling-minute/);
    expect(nextGeminiWindow(windows[0], usage, now, false).recent).toHaveLength(5);
  });

  it("resets requests at Pacific midnight while retaining the rolling minute", () => {
    const window = { id: "test", limits: { rpm: 3, rpd: 1 } };
    const last = Date.parse("2026-12-07T07:59:55Z");
    const before = nextGeminiWindow(window, undefined, last, false);
    expect(() => nextGeminiWindow(window, before, last + 4000, false)).toThrow(/daily/);
    const after = nextGeminiWindow(window, before, last + 5000, false);
    expect(after.day).not.toBe(before.day);
    expect(after.requests).toBe(1);
    expect(after.recent).toEqual([last, last + 5000]);
  });
});
