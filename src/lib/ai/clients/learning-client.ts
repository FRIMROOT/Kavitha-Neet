import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { runStructuredGemini, type JobPriority } from "@/lib/ai/shared/gemini-runner";

/**
 * Engine 2: Learning AI
 * Strictly isolated to GEMINI_LEARNING_API_KEY (never exposed to client).
 * Handles: Daily quizzes, quick/subject/chapter tests, AI Teacher (text/voice/image),
 * personalized revision questions, study planner, and quiz mistake teaching.
 */
export async function callLearningAI<T extends z.ZodTypeAny>(params: {
  model?: string;
  promptVersion: string;
  taskName: string;
  priority?: JobPriority;
  systemInstruction?: string;
  prompt: string;
  inlineImages?: Array<{ mimeType: string; base64Data: string }>;
  inlineAudio?: { mimeType: string; base64Data: string };
  schema: T;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  return runStructuredGemini({
    engine: "learning",
    apiKey: process.env.GEMINI_LEARNING_API_KEY,
    model: params.model ?? APP_CONFIG.ai.models.learningGeneration,
    promptVersion: params.promptVersion,
    taskName: params.taskName,
    priority: params.priority ?? "normal",
    systemInstruction: params.systemInstruction,
    prompt: params.prompt,
    inlineImages: params.inlineImages,
    inlineAudio: params.inlineAudio,
    schema: params.schema,
    temperature: params.temperature,
    maxOutputTokens: params.maxOutputTokens,
    timeoutMs: params.timeoutMs,
    maxRetries: params.maxRetries,
  });
}

export function isLearningAIConfigured(): boolean {
  return Boolean(process.env.GEMINI_LEARNING_API_KEY);
}
