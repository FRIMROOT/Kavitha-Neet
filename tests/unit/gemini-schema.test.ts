import { describe, expect, it } from "vitest";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { sanitizeJsonSchemaForGemini } from "@/lib/ai/shared/gemini-runner";
import {
  GeneratedQuestionBatchSchema,
  GuardianReportAISchema,
  IndependentValidationBatchSchema,
  OMRRecognitionSectionSchema,
  StudyPlanAISchema,
  TeacherResponseSchema,
  WrongAnswerTeachingBatchSchema,
} from "@/schemas/ai-schemas";

function collectInvalidKeywords(node: unknown, path = "$"): string[] {
  const forbidden = new Set([
    "$schema",
    "const",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "propertyNames",
    "minItems",
    "maxItems",
    "minimum",
    "maximum",
    "prefixItems",
  ]);
  const hits: string[] = [];
  if (Array.isArray(node)) {
    node.forEach((item, i) => hits.push(...collectInvalidKeywords(item, `${path}[${i}]`)));
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (forbidden.has(k)) hits.push(`${path}.${k}`);
      hits.push(...collectInvalidKeywords(v, `${path}.${k}`));
    }
  }
  return hits;
}

describe("Gemini JSON Schema Sanitization", () => {
  const schemas = [
    ["GeneratedQuestionBatchSchema", GeneratedQuestionBatchSchema],
    ["IndependentValidationBatchSchema", IndependentValidationBatchSchema],
    ["OMRRecognitionSectionSchema", OMRRecognitionSectionSchema],
    ["WrongAnswerTeachingBatchSchema", WrongAnswerTeachingBatchSchema],
    ["StudyPlanAISchema", StudyPlanAISchema],
    ["TeacherResponseSchema", TeacherResponseSchema],
    ["GuardianReportAISchema", GuardianReportAISchema],
  ] as const;

  for (const [name, schema] of schemas) {
    it(`strips unsupported keywords and bounds for ${name}`, () => {
      const cleaned = sanitizeJsonSchemaForGemini(z.toJSONSchema(schema));
      expect(collectInvalidKeywords(cleaned)).toEqual([]);
    });
  }

  it.skipIf(process.env.RUN_LIVE_GEMINI_TEST !== "true")(
    "accepts full GeneratedQuestionBatchSchema and TeacherResponseSchema on live Gemini API",
    async () => {
      const learningKey = process.env.GEMINI_LEARNING_API_KEY;
      const examKey = process.env.GEMINI_EXAM_API_KEY;
      expect(learningKey).toBeTruthy();
      expect(examKey).toBeTruthy();

      const aiLearning = new GoogleGenAI({ apiKey: learningKey! });
      const genSchema = sanitizeJsonSchemaForGemini(
        z.toJSONSchema(GeneratedQuestionBatchSchema)
      ) as Record<string, unknown>;
      const qResp = await aiLearning.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents:
          'Generate 2 original NEET Physics MCQs on Units and Measurements with 4 options indexed 1..4.',
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: genSchema,
          temperature: 0.2,
          maxOutputTokens: 4096,
        },
      });
      const parsedQ = GeneratedQuestionBatchSchema.safeParse(JSON.parse(qResp.text || "{}"));
      expect(parsedQ.success).toBe(true);

      const teacherSchema = sanitizeJsonSchemaForGemini(
        z.toJSONSchema(TeacherResponseSchema)
      ) as Record<string, unknown>;
      const tResp = await aiLearning.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: "Explain dimensional analysis for NEET briefly.",
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: teacherSchema,
          temperature: 0.2,
          maxOutputTokens: 2048,
        },
      });
      const parsedT = TeacherResponseSchema.safeParse(JSON.parse(tResp.text || "{}"));
      expect(parsedT.success).toBe(true);
    },
    60000
  );
});
