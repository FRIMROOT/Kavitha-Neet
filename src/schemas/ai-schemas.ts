import { z } from "zod";

export const DiagramTypeEnum = z.enum([
  "parallel_resistor",
  "series_resistor",
  "capacitor_circuit",
  "ray_optics",
  "force_diagram",
  "vector_diagram",
  "pulley_system",
  "motion_graph",
  "thermodynamic_graph",
  "wave_diagram",
  "projectile_motion",
  "molecular_structure",
  "energy_diagram",
  "kinetics_graph",
  "cell_structure",
  "genetics_cross",
  "biological_cycle",
  "population_graph",
  "experimental_setup",
  "reaction_pathway",
]);

export const DiagramSpecSchema = z.object({
  type: DiagramTypeEnum,
  title: z.string().max(120).optional(),
  caption: z.string().max(240).optional(),
  components: z
    .array(
      z.object({
        label: z.string().max(40).optional(),
        value: z.union([z.number(), z.string()]).optional(),
        unit: z.string().max(20).optional(),
        resistance: z.number().positive().optional(),
        capacitance: z.number().positive().optional(),
        angleDeg: z.number().min(-360).max(360).optional(),
        magnitude: z.number().optional(),
      })
    )
    .max(12)
    .optional(),
  terminals: z.array(z.string().max(10)).max(6).optional(),
  points: z
    .array(
      z.object({
        x: z.number(),
        y: z.number(),
        label: z.string().max(30).optional(),
      })
    )
    .max(20)
    .optional(),
  links: z.array(z.object({
    from: z.number().int().min(0).max(19),
    to: z.number().int().min(0).max(19),
    style: z.enum(["line", "arrow", "double", "triple"]),
    label: z.string().max(24).optional(),
  })).max(30).optional(),
  axes: z
    .object({
      xLabel: z.string().max(40),
      yLabel: z.string().max(40),
    })
    .optional(),
  annotations: z.array(z.string().max(80)).max(8).optional(),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const OptionExplanationsSchema = z.object({
  "1": z.string().min(4),
  "2": z.string().min(4),
  "3": z.string().min(4),
  "4": z.string().min(4),
});

export const GeneratedQuestionItemSchema = z.object({
  subject: z.enum(["Physics", "Chemistry", "Botany", "Zoology"]),
  classLevel: z.union([z.literal(11), z.literal(12)]),
  chapterId: z.string().min(2),
  chapterName: z.string().min(2),
  topic: z.string().min(2),
  topicId: z.string().min(3).max(100).optional(),
  questionType: z.enum([
    "mcq",
    "numerical",
    "conceptual",
    "assertion_reason",
    "statement_based",
    "match_following",
    "diagram_based",
    "graph_based",
    "chemical_reaction",
    "molecular_structure",
    "multiple_statement",
    "multi_concept",
  ]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  stem: z.string().min(10).max(2000),
  assertionText: z.string().max(600).optional(),
  reasonText: z.string().max(600).optional(),
  matchPairs: z.object({
    left: z.array(z.string().min(1).max(200)).min(2).max(8),
    right: z.array(z.string().min(1).max(200)).min(2).max(8),
  }).optional(),
  tableData: z.object({
    headers: z.array(z.string().min(1).max(100)).min(2).max(6),
    rows: z.array(z.array(z.string().max(180)).max(6)).min(1).max(12),
  }).optional(),
  options: z
    .array(
      z.object({
        index: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        text: z.string().min(1).max(600),
        diagramSpec: DiagramSpecSchema.optional(),
      })
    )
    .length(4),
  diagramSpec: DiagramSpecSchema.optional(),
  explanation: z.string().min(15).max(3000),
  optionExplanations: OptionExplanationsSchema,
  correctOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  formulas: z.array(z.string()).max(6).optional(),
  shortcuts: z.array(z.string()).max(4).optional(),
  ncertReference: z.string().max(180).optional(),
});

export const GeneratedQuestionBatchSchema = z.object({
  questions: z.array(GeneratedQuestionItemSchema).min(1).max(20),
});

export const QuestionCandidateBatchSchema = z.object({
  questions: z.array(GeneratedQuestionItemSchema.omit({
    explanation: true, optionExplanations: true, formulas: true, shortcuts: true,
  })).min(1).max(20),
});

export const IndependentValidationItemSchema = z.object({
  questionId: z.string().min(1),
  reasoningSummary: z.string().min(10).max(1500),
  derivedOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  isScientificallyValid: z.boolean(),
  hasUniqueCorrectOption: z.boolean(),
  unitCheckPassed: z.boolean(),
  diagramConsistent: z.boolean(),
  syllabusAligned: z.boolean(),
  issues: z.array(z.string()).max(10),
  confidence: z.number().min(0).max(1),
  difficultyEvidence: z.object({
    reasoningSteps: z.number().int().min(0).max(12),
    distinctConcepts: z.number().int().min(0).max(8),
    multiStepCalculation: z.boolean(),
    interpretsData: z.boolean(),
    plausibleDistractors: z.boolean(),
  }).optional(),
});

export const IndependentValidationBatchSchema = z.object({
  results: z.array(IndependentValidationItemSchema).min(1),
});

export const QuestionSolutionBatchSchema = z.object({
  results: z.array(IndependentValidationItemSchema.extend({
    optionExplanations: OptionExplanationsSchema,
  })).min(1),
});

export const LegacyQuestionCalibrationSchema = z.object({
  results: z.array(IndependentValidationItemSchema.extend({
    topicId: z.string().nullable(),
  })).min(1),
});

export const OMRBubbleResultSchema = z.object({
  questionNumber: z.number().int().min(1).max(180),
  selectedOptions: z.array(z.number().int().min(1).max(4)).max(4),
  status: z.enum(["answered", "unanswered", "multiple_marked"]),
  confidence: z.number().min(0).max(1),
});

export const OMRRecognitionSectionSchema = z.object({
  examId: z.string().min(1),
  templateVersion: z.string().min(1),
  unsupportedTemplate: z.boolean().optional(),
  answers: z.array(OMRBubbleResultSchema).max(180),
});

export const WrongAnswerTeachingItemSchema = z.object({
  questionId: z.string().min(1),
  whySelectedIncorrect: z.string().min(10).max(1200),
  conceptExplanation: z.string().min(20).max(2500),
  stepByStepSolution: z.array(z.string().min(3)).min(1).max(10),
  formulas: z.array(z.string()).max(6),
  shortcuts: z.array(z.string()).max(4),
  commonMisconceptions: z.array(z.string()).max(5),
  ncertReference: z.string().max(180).optional(),
  followUpQuestion: z.object({
    stem: z.string().min(10),
    options: z.tuple([z.string(), z.string(), z.string(), z.string()]),
    correctOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    explanation: z.string().min(10),
  }),
});

export const WrongAnswerTeachingBatchSchema = z.object({
  teachings: z.array(WrongAnswerTeachingItemSchema).min(1).max(12),
});

export const StudyPlanAISchema = z.object({
  summary: z.string().min(15).max(800),
  tasks: z
    .array(
      z.object({
        type: z.enum([
          "exam",
          "quiz",
          "revision",
          "chapter_practice",
          "mistake_review",
          "formula_revision",
          "break",
        ]),
        title: z.string().min(3).max(120),
        subtitle: z.string().min(3).max(220),
        estimatedMinutes: z.number().int().min(5).max(180),
        priority: z.enum(["high", "medium", "low"]),
      })
    )
    .min(3)
    .max(10),
});

export const TeacherResponseSchema = z.object({
  transcribedQuestion: z.string().max(1000).optional(),
  reply: z.string().min(10).max(4000),
  formulas: z.array(z.string()).max(6).optional(),
  diagramSpec: DiagramSpecSchema.optional(),
  followUpQuestion: z
    .object({
      stem: z.string().min(8),
      options: z.tuple([z.string(), z.string(), z.string(), z.string()]),
      correctOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      explanation: z.string().min(8),
    })
    .optional(),
  recommendedChapters: z.array(z.string()).max(4).optional(),
});

export const GuardianReportAISchema = z.object({
  headline: z.string().min(10).max(200),
  summary: z.string().min(30).max(1500),
  strengths: z.array(z.string().min(5)).min(1).max(4),
  risksAndGaps: z.array(z.string().min(5)).min(1).max(4),
  recommendedFocus: z.array(z.string().min(5)).min(1).max(4),
});
