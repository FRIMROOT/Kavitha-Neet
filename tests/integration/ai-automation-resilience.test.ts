import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { hasAnswerLeakage, verifyFourDistinctOptions } from "@/lib/ai/exam/question-factory";
import { pickSubjectQuestions } from "@/lib/scheduling/exam-assembler";
import type { SanitizedQuestion } from "@/types/domain";

const { mockGenerateContent, mockCountTokens, mockConstructorKeys, mockUsageDoc, mockCachedExplanations, mockAiJobsWritten } =
  vi.hoisted(() => ({
    mockGenerateContent: vi.fn(),
    mockCountTokens: vi.fn(),
    mockConstructorKeys: [] as string[],
    mockUsageDoc: new Map<string, Record<string, unknown>>(),
    mockCachedExplanations: new Map<string, Record<string, unknown>>(),
    mockAiJobsWritten: [] as Array<Record<string, unknown>>,
  }));

vi.mock("@google/genai", () => {
  return {
    GoogleGenAI: class MockGoogleGenAI {
      models = { generateContent: mockGenerateContent, countTokens: mockCountTokens };
      constructor(opts: { apiKey?: string }) {
        mockConstructorKeys.push(opts.apiKey || "");
      }
    },
  };
});

vi.mock("@/lib/firebase/admin", () => {
  const makeDocRef = (col: string, id: string) => ({
    id,
    get: async () => {
      if (col === "aiUsage" || col === "aiQuotaWindows") {
        const d = mockUsageDoc.get(id);
        return { exists: Boolean(d), id, data: () => d };
      }
      if (col === "aiExplanations") {
        const d = mockCachedExplanations.get(id);
        return { exists: Boolean(d), id, data: () => d };
      }
      return { exists: false, id, data: () => undefined };
    },
    set: async (data: Record<string, unknown>) => {
      if (col === "aiJobs") mockAiJobsWritten.push(data);
      if (col === "aiUsage" || col === "aiQuotaWindows") mockUsageDoc.set(id, data);
      if (col === "aiExplanations") mockCachedExplanations.set(id, data);
    },
  });

  const db = {
    collection: (col: string) => ({
      doc: (id: string) => makeDocRef(col, id),
    }),
    getAll: async (...refs: Array<{ get: () => Promise<unknown> }>) =>
      Promise.all(refs.map((r) => r.get())),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (ref: { set: (d: Record<string, unknown>) => Promise<void> }, data: Record<string, unknown>) => {
          ops.push(() => ref.set(data));
        },
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      const tx = {
        get: (ref: { get: () => Promise<unknown> }) => ref.get(),
        set: (ref: { set: (d: Record<string, unknown>) => Promise<void> }, d: Record<string, unknown>) =>
          ref.set(d),
        update: (ref: { id: string }, patch: Record<string, unknown>) => {
          const prev = mockUsageDoc.get(ref.id) ?? {};
          mockUsageDoc.set(ref.id, { ...prev, ...patch });
        },
      };
      return fn(tx);
    },
  };

  return {
    isFirebaseAdminConfigured: () => true,
    getAdminDb: () => db,
  };
});

import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { callLearningAI } from "@/lib/ai/clients/learning-client";
import { buildDailyStudyPlan } from "@/lib/ai/learning/quiz-and-teacher";
import { generateWrongAnswerTeachings } from "@/lib/ai/exam/wrong-answer-teacher";
import { runAutomatedPyqDiscovery } from "@/lib/ai/exam/pyq-importer";
import { getISTParts } from "@/lib/scheduling/ist-clock";

const SampleSchema = z.object({ ok: z.boolean(), note: z.string() });

describe("AI Automation Isolation, Fault Injection & Resilience", () => {
  beforeEach(() => {
    mockGenerateContent.mockReset();
    mockCountTokens.mockReset();
    mockConstructorKeys.length = 0;
    mockUsageDoc.clear();
    mockCachedExplanations.clear();
    mockAiJobsWritten.length = 0;
    process.env.GEMINI_EXAM_API_KEY = "exam-secret-key";
    process.env.GEMINI_LEARNING_API_KEY = "learning-secret-key";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reserves media tokens from Gemini rather than budgeting the encoded image bytes", async () => {
    vi.stubEnv("GEMINI_PROJECT_INPUT_TPM_LIMIT", "70000");
    const image = { mimeType: "image/jpeg", base64Data: "A".repeat(100_000) };
    mockCountTokens.mockResolvedValue({ totalTokens: 700 });
    mockGenerateContent.mockResolvedValue({ text: JSON.stringify({ ok: true, note: "read" }) });
    const result = await callCoreExamAI({
      promptVersion: "v1", taskName: "omr_media_budget", priority: "critical",
      prompt: "Read the marks.", inlineImages: [image], schema: SampleSchema,
    });
    expect(result.data.ok).toBe(true);
    expect(mockCountTokens).toHaveBeenCalledTimes(1);
    expect(mockUsageDoc.get("project")?.inputTokensToday).toBeLessThan(2_000);
    await callLearningAI({ promptVersion: "v1", taskName: "teacher_after_scan", prompt: "Explain gravity.", schema: SampleSchema });
    expect(mockCountTokens).toHaveBeenCalledTimes(1);
    mockCountTokens.mockResolvedValue({ totalTokens: 70_000 });
    await expect(callCoreExamAI({
      promptVersion: "v1", taskName: "oversized_omr_input", priority: "critical",
      prompt: "Read the marks.", inlineImages: [image], schema: SampleSchema,
    })).rejects.toThrow(/rolling-minute/);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
  });

  it("isolates Core Exam AI and Learning AI API keys strictly", async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ ok: true, note: "verified" }),
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 25 },
    });

    await callCoreExamAI({
      promptVersion: "v1",
      taskName: "exam_test",
      prompt: "ping",
      schema: SampleSchema,
    });
    await callLearningAI({
      promptVersion: "v1",
      taskName: "learning_test",
      prompt: "ping",
      schema: SampleSchema,
    });

    expect(mockConstructorKeys).toEqual(["exam-secret-key", "learning-secret-key"]);
  });

  it("recovers from transient malformed JSON via bounded retry and logs durable aiJobs on exhaustion", async () => {
    mockGenerateContent
      .mockResolvedValueOnce({ text: "{not valid json" })
      .mockResolvedValueOnce({
        text: JSON.stringify({ ok: true, note: "recovered" }),
        usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20 },
      });

    const recovered = await callCoreExamAI({
      promptVersion: "v1",
      taskName: "malformed_recovery",
      prompt: "ping",
      schema: SampleSchema,
    });
    expect(recovered.data.note).toBe("recovered");
    expect(mockUsageDoc.get(`${getISTParts().dateKey}_exam`)?.requestsUsed).toBe(2);

    // Exhaust retries persistently
    mockGenerateContent.mockResolvedValue({ text: "{still broken" });
    await expect(
      callLearningAI({
        promptVersion: "v1",
        taskName: "persistent_failure",
        prompt: "ping",
        schema: SampleSchema,
      })
    ).rejects.toThrow(/failed after retries/i);

    expect(mockAiJobsWritten.length).toBeGreaterThanOrEqual(1);
    expect(mockAiJobsWritten[0].status).toBe("failed_pending_retry");
  });

  it("enforces 80% budget reservation for critical OMR tasks and rejects at 100% exhaustion", async () => {
    const dateKey = getISTParts().dateKey;
    mockUsageDoc.set(`${dateKey}_exam`, {
      id: `${dateKey}_exam`,
      dateKey,
      engine: "exam",
      dailyLimit: 100,
      requestsUsed: 80,
      failedRequests: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
    });

    // Background generation defers once >= 80% used
    await expect(
      callCoreExamAI({
        promptVersion: "v1",
        taskName: "bg_gen",
        priority: "background",
        prompt: "ping",
        schema: SampleSchema,
      })
    ).rejects.toThrow(/reserved remaining 20% capacity/i);

    // Critical OMR evaluation remains allowed
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({ ok: true, note: "omr_ok" }),
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 },
    });
    const criticalRes = await callCoreExamAI({
      promptVersion: "v1",
      taskName: "critical_omr",
      priority: "critical",
      prompt: "ping",
      schema: SampleSchema,
    });
    expect(criticalRes.data.ok).toBe(true);

    // At 100/100, even critical requests are blocked by internal budget guardrail
    mockUsageDoc.set(`${dateKey}_exam`, {
      id: `${dateKey}_exam`,
      dateKey,
      engine: "exam",
      dailyLimit: 100,
      requestsUsed: 100,
      failedRequests: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
    });
    await expect(
      callCoreExamAI({
        promptVersion: "v1",
        taskName: "critical_over_limit",
        priority: "critical",
        prompt: "ping",
        schema: SampleSchema,
      })
    ).rejects.toThrow(/exhausted/i);
  });

  it("enforces deterministic timeout handling on hung Gemini requests", async () => {
    const originalTimeout = APP_CONFIG.ai.timeoutMs;
    (APP_CONFIG.ai as { timeoutMs: number }).timeoutMs = 30;
    mockGenerateContent.mockImplementation(() => new Promise(() => {}));

    try {
      await expect(
        callLearningAI({
          promptVersion: "v1",
          taskName: "hung_call",
          prompt: "ping",
          schema: SampleSchema,
        })
      ).rejects.toThrow(/timed out/i);
    } finally {
      (APP_CONFIG.ai as { timeoutMs: number }).timeoutMs = originalTimeout;
    }
  });

  it("serves cached wrong-answer explanations even when Gemini is unavailable for new items", async () => {
    mockCachedExplanations.set("q1_v1_opt2_en", {
      questionId: "q1",
      questionVersion: 1,
      selectedOption: 2,
      correctOption: 1,
      whySelectedIncorrect: "Cached diagnostic note.",
      conceptExplanation: "Cached concept explanation.",
      stepByStepSolution: ["Step 1"],
      formulas: [],
      shortcuts: [],
      commonMisconceptions: [],
      language: "en",
      generatedAt: "2026-12-06T00:00:00Z",
    });

    // Make Gemini fail for uncached q2
    mockGenerateContent.mockRejectedValue(new Error("Service unavailable"));

    const makeQ = (id: string): SanitizedQuestion => ({
      id,
      version: 1,
      subject: "Physics",
      classLevel: 11,
      chapterId: "phy_11_kinematics",
      chapterName: "Kinematics",
      topic: "Motion",
      questionType: "mcq",
      difficulty: "medium",
      stem: "Sample stem",
      options: [
        { index: 1, text: "A" },
        { index: 2, text: "B" },
        { index: 3, text: "C" },
        { index: 4, text: "D" },
      ],
      sourceType: "ncert_aligned",
      syllabusVersion: "NEET_UG_2026_v1",
      validationStatus: "auto_accepted",
      fingerprint: id,
      createdAt: "2026-12-06T00:00:00Z",
      updatedAt: "2026-12-06T00:00:00Z",
    });

    const key = {
      questionId: "q1",
      questionVersion: 1,
      correctOption: 1 as const,
      explanation: "Base",
      optionExplanations: { "1": "a", "2": "b", "3": "c", "4": "d" },
      validatorModel: "gemini-2.5-pro",
      validatorVersion: "exam_val_v1",
      validatedAt: "2026-12-06T00:00:00Z",
      deterministicCheckPassed: true,
    };

    const results = await generateWrongAnswerTeachings({
      engine: "exam",
      language: "en",
      items: [
        { question: makeQ("q1"), answerKey: key, selectedOption: 2 },
        { question: makeQ("q2"), answerKey: { ...key, questionId: "q2" }, selectedOption: 3 },
      ],
    });

    // Student still receives the cached q1 explanation!
    expect(results).toHaveLength(1);
    expect(results[0].questionId).toBe("q1");
  });

  it("handles unavailable PYQ sources, deterministic study plan fallback, answer leakage & balanced paper assembly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network down")));
    const pyqReport = await runAutomatedPyqDiscovery();
    expect(pyqReport.importedCount).toBe(0);
    expect(pyqReport.skippedReason).toContain("falling back");

    mockGenerateContent.mockRejectedValue(new Error("API unavailable"));
    const plan = await buildDailyStudyPlan({
      studentId: "stu_1",
      dateKey: "2026-12-06",
      targetScore: 650,
      dailyStudyMinutes: 300,
      weakChapters: ["Electrostatics"],
      dueRevisionsCount: 3,
      dueMistakesCount: 2,
      useAI: true,
    });
    expect(plan.generatedBy).toBe("deterministic");
    expect(plan.tasks.length).toBeGreaterThanOrEqual(4);

    expect(hasAnswerLeakage("Find velocity. Correct answer is (2).")).toBe(true);
    expect(hasAnswerLeakage("Find the velocity of a projectile at maximum height.")).toBe(false);
    expect(
      verifyFourDistinctOptions([
        { index: 1, text: "A" },
        { index: 1, text: "B" },
        { index: 3, text: "C" },
        { index: 4, text: "D" },
      ])
    ).toBe(false);

    // Chapter diversity & source fallback check in pickSubjectQuestions
    const pool: SanitizedQuestion[] = Array.from({ length: 60 }, (_, idx) => ({
      id: `q_${idx}`,
      version: 1,
      subject: "Physics",
      classLevel: 11,
      chapterId: `ch_${idx % 5}`,
      chapterName: `Chapter ${idx % 5}`,
      topic: "T",
      questionType: "mcq",
      difficulty: idx % 3 === 0 ? "easy" : idx % 3 === 1 ? "medium" : "hard",
      stem: `Stem ${idx}`,
      options: [
        { index: 1, text: "1" },
        { index: 2, text: "2" },
        { index: 3, text: "3" },
        { index: 4, text: "4" },
      ],
      sourceType: idx < 10 ? "pyq" : "ncert_aligned",
      syllabusVersion: "NEET_UG_2026_v1",
      validationStatus: "auto_accepted",
      fingerprint: `fp_${idx}`,
      createdAt: "2026-12-06T00:00:00Z",
      updatedAt: "2026-12-06T00:00:00Z",
    }));

    const picked = pickSubjectQuestions(pool, 45, new Set(["q_0", "q_1"]));
    expect(picked).toHaveLength(45);
    const chaptersRepresented = new Set(picked.map((q) => q.chapterId));
    expect(chaptersRepresented.size).toBe(5);
  });
});
