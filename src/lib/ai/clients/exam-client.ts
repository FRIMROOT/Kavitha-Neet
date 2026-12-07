import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { runStructuredGemini, type JobPriority } from "@/lib/ai/shared/gemini-runner";

/**
 * Engine 1: Core Exam AI
 * Strictly isolated to GEMINI_EXAM_API_KEY (never exposed to client).
 * Handles: Full NEET exam question generation, independent verification, OMR vision,
 * full-exam wrong-answer teaching, and question fault verification.
 */
export async function callCoreExamAI<T extends z.ZodTypeAny>(params: {
  model?: string;
  promptVersion: string;
  taskName: string;
  priority?: JobPriority;
  systemInstruction?: string;
  prompt: string;
  inlineImages?: Array<{ mimeType: string; base64Data: string }>;
  schema: T;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  return runStructuredGemini({
    engine: "exam",
    apiKey: process.env.GEMINI_EXAM_API_KEY,
    model: params.model ?? APP_CONFIG.ai.models.examGeneration,
    promptVersion: params.promptVersion,
    taskName: params.taskName,
    priority: params.priority ?? "high",
    systemInstruction: params.systemInstruction,
    prompt: params.prompt,
    inlineImages: params.inlineImages,
    schema: params.schema,
    temperature: params.temperature,
    maxOutputTokens: params.maxOutputTokens,
    timeoutMs: params.timeoutMs,
    maxRetries: params.maxRetries,
  });
}

export function isExamAIConfigured(): boolean {
  return Boolean(process.env.GEMINI_EXAM_API_KEY);
}
