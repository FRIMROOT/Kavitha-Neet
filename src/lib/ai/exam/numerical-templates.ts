import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS } from "@/config/syllabus-2026";
import { toLegacyDifficulty } from "@/lib/scoring/difficulty-calibration";
import { computeQuestionFingerprint } from "@/lib/validation/duplicate-detector";
import type { ProtectedAnswerKey, SanitizedQuestion, TrainingLevel } from "@/types/domain";
import { EXPANDED_NUMERICAL_TEMPLATES } from "@/lib/ai/exam/expanded-numerical-templates";
import { PAPER_GAP_TEMPLATES } from "@/lib/ai/exam/paper-gap-numerical-templates";
import { BLUEPRINT_NUMERICAL_TEMPLATES } from "@/lib/ai/exam/blueprint-numerical-templates";

type OptionIndex = 1 | 2 | 3 | 4;
type NumericalProblem = {
  stem: string;
  unit: string;
  answer: number;
  explanation: string;
  distractors: ReadonlyArray<{ value: number; reason: string }>;
};

export type NumericalTemplate = {
  id: string;
  chapterId: string;
  topicId: string;
  level: TrainingLevel;
  build: (variant: number) => NumericalProblem;
};

const TEMPLATES: NumericalTemplate[] = [
  {
    id: "stopping-distance", chapterId: "phy_11_kinematics", topicId: "phy-2-linear", level: 3,
    build(variant) {
      const speed = 12 + 2 * variant;
      const reactionTime = variant % 2 + 1;
      const reaction = speed * reactionTime;
      const braking = speed * speed / 4;
      return {
        stem: `A cart moves at ${speed} m/s. It keeps that speed for ${reactionTime} s after a stop signal, then slows uniformly at 2 m/s² until it stops. How far does it travel from the signal until it stops?`,
        unit: "m", answer: reaction + braking,
        explanation: `The cart initially travels ${speed} × ${reactionTime} = ${reaction} m. During uniform braking, $0 = v_0^2 - 2as$, so the additional distance is ${speed}² ÷ 4 = ${braking} m. The total is ${reaction + braking} m.`,
        distractors: [
          { value: braking, reason: "This omits the distance before braking starts." },
          { value: reaction + 2 * braking, reason: "This uses the initial speed throughout braking instead of the falling speed." },
          { value: 2 * reaction + braking, reason: "This counts the initial interval twice." },
        ],
      };
    },
  },
  {
    id: "liquid-mixture", chapterId: "phy_11_solids_fluids_thermal", topicId: "phy-7-heat", level: 3,
    build(variant) {
      const cold = 16 + variant;
      const difference = 24 + 6 * variant;
      const hot = cold + difference;
      const final = cold + difference / 3;
      const coldMass = 200 + 20 * variant;
      return {
        stem: `In an insulated container of negligible heat capacity, ${coldMass} g of water at ${cold} °C is mixed with ${coldMass / 2} g of water at ${hot} °C. No water evaporates. What is the final temperature?`,
        unit: "°C", answer: final,
        explanation: `Water has the same specific heat on both sides. The colder water has twice the mass, so heat balance gives $2(T-${cold})=${hot}-T$. Solving gives ${final} °C.`,
        distractors: [
          { value: cold + difference / 2, reason: "Taking the mean gives equal weight to unequal masses." },
          { value: cold + 2 * difference / 3, reason: "This assigns the greater mass to the hotter sample." },
          { value: hot, reason: "The hotter sample cools as it transfers heat to the colder sample." },
        ],
      };
    },
  },
  {
    id: "loaded-dc-network", chapterId: "phy_12_current_electricity", topicId: "phy-12-circuits", level: 4,
    build(variant) {
      const resistance = 3 * (variant + 1);
      const current = 1 + variant / 2;
      const emf = 5 * resistance * current;
      const branchVoltage = 2 * emf / 5;
      return {
        stem: `An ideal ${emf} V source drives a ${resistance} Ω resistor in series with a parallel pair of ${resistance} Ω and ${2 * resistance} Ω. What is the current through the ${2 * resistance} Ω branch?`,
        unit: "A", answer: current,
        explanation: `The parallel pair is ${2 * resistance / 3} Ω. The total is ${5 * resistance / 3} Ω, so the series current is ${3 * current} A. The pair drops ${branchVoltage} V, giving ${branchVoltage} ÷ ${2 * resistance} = ${current} A in the higher-resistance branch.`,
        distractors: [
          { value: 2 * current, reason: "This is the current through the lower-resistance branch." },
          { value: 3 * current, reason: "This is the total series current before it divides." },
          { value: 2.5 * current, reason: "This assumes the entire source voltage is across the parallel pair." },
        ],
      };
    },
  },
  {
    id: "freezing-point-electrolyte", chapterId: "chem_12_solutions_electrochemistry", topicId: "chem-5-colligative", level: 3,
    build(variant) {
      const moles = (variant + 1) / 10;
      const molality = moles * 2;
      const depression = Number((2 * molality * 1.86).toFixed(3));
      return {
        stem: `Dissolve ${moles} mol of an ideal, fully dissociated 1:1 electrolyte in 500 g of water. The cryoscopic constant of water is 1.86 °C·kg/mol. What is the freezing-point depression?`,
        unit: "°C", answer: depression,
        explanation: `The molality is ${moles} ÷ 0.500 = ${molality} mol/kg. Each formula unit yields two ions, so $i=2$. Thus $\\Delta T_f=iK_fm=2\\times1.86\\times${molality}=${depression}$ °C.`,
        distractors: [
          { value: Number((depression / 2).toFixed(3)), reason: "This omits dissociation or mistakenly uses 1 kg rather than 0.500 kg." },
          { value: Number((depression / 4).toFixed(3)), reason: "This neglects dissociation and treats the solute moles as the molality." },
          { value: Number((depression * 1.5).toFixed(3)), reason: "This counts three ions per unit, but a 1:1 electrolyte gives two." },
        ],
      };
    },
  },
];

export function createNumericalInventory(now: string) {
  return [...TEMPLATES, ...EXPANDED_NUMERICAL_TEMPLATES, ...PAPER_GAP_TEMPLATES, ...BLUEPRINT_NUMERICAL_TEMPLATES].flatMap((template) => {
    const chapter = getChapterById(template.chapterId);
    const topic = chapter?.officialTopics?.find((item) => item.id === template.topicId);
    if (!chapter || !topic) throw new Error(`Invalid syllabus mapping for ${template.id}`);

    return Array.from({ length: 6 }, (_, variant) => {
      const problem = template.build(variant);
      const choices = [{ value: problem.answer, reason: "This follows from the worked calculation." }, ...problem.distractors];
      if (choices.length !== 4 || choices.some(({ value }) => !Number.isFinite(value)) || new Set(choices.map(({ value }) => value)).size !== 4) {
        throw new Error(`Invalid numerical options in ${template.id} variant ${variant}`);
      }
      const offset = variant % 4;
      const options = [...choices.slice(offset), ...choices.slice(0, offset)].map(({ value, reason }, index) => ({
        index: (index + 1) as OptionIndex, text: `${value} ${problem.unit}`, value, reason,
      }));
      const correct = options.find(({ value }) => value === problem.answer);
      if (!correct) throw new Error(`Missing numerical answer in ${template.id}`);
      const question: SanitizedQuestion = {
        id: `num_${template.id}_v1_${variant}`, version: 1, subject: chapter.subject,
        classLevel: chapter.classLevel, chapterId: chapter.id, chapterName: chapter.name,
        topic: topic.name, topicId: topic.id, questionType: "numerical", stem: problem.stem,
        options: options.map(({ index, text }) => ({ index, text })) as SanitizedQuestion["options"],
        difficulty: toLegacyDifficulty(template.level), estimatedTrainingLevel: template.level,
        sourceType: "ncert_aligned", authoredBy: "deterministic", templateFamily: template.id,
        syllabusVersion: OFFICIAL_SYLLABUS.id, validationStatus: "auto_accepted",
        fingerprint: computeQuestionFingerprint(problem.stem, options.map(({ text }) => text)),
        createdAt: now, updatedAt: now,
      };
      const key: ProtectedAnswerKey = {
        questionId: question.id, questionVersion: 1, correctOption: correct.index,
        explanation: problem.explanation,
        optionExplanations: Object.fromEntries(options.map(({ index, reason }) => [String(index), reason])) as ProtectedAnswerKey["optionExplanations"],
        validatorModel: "deterministic", validatorVersion: "numerical_v1", validatedAt: now, deterministicCheckPassed: true,
      };
      return { question, key };
    });
  });
}
