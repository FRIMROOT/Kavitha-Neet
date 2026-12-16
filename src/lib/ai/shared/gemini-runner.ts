import crypto from "crypto";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { APP_CONFIG } from "@/config/app-config";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import type { AIEngineType } from "@/types/domain";
import { configuredGeminiWindows, nextGeminiWindow } from "../../../../functions/src/shared/gemini-project-quota";

export type JobPriority = "critical" | "high" | "normal" | "background";
const PROVIDER_THROTTLE = /\b429\b|RESOURCE_EXHAUSTED|requests per day limit exceeded/i;
const PROVIDER_COOLDOWN_MS = 60_000;

export function isGeminiCapacityError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return PROVIDER_THROTTLE.test(message) || /Configured .*Gemini .* capacity reached|Daily internal request budget .* exhausted/i.test(message);
}

export function isGeminiMinuteLimit(error: unknown): boolean {
  return error instanceof Error && /Configured rolling-minute Gemini .* capacity reached/.test(error.message);
}

export interface GeminiCallOptions<T extends z.ZodTypeAny> {
  engine: AIEngineType;
  apiKey: string | undefined;
  model: string;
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
}

export interface GeminiCallResult<T> {
  data: T;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  requests: number;
  estimatedCostUsd: number;
  model: string;
  promptVersion: string;
}

function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const pricing =
    APP_CONFIG.ai.pricingPer1MTokensUsd[model] ??
    APP_CONFIG.ai.pricingPer1MTokensUsd["gemini-3.5-flash"];
  return Number(
    ((inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output).toFixed(
      6
    )
  );
}

/**
 * Checks and reserves 1 request slot against the engine's internal daily application budget.
 * Critical tasks (OMR recognition, active exam evaluation) remain allowed up to 100% of limit;
 * background/normal tasks defer once >= 80% of daily budget is consumed.
 */
export async function checkAndReserveBudget(engine: AIEngineType, priority: JobPriority, model?: string, estimatedInputTokens = 0): Promise<void> {
  if (!isFirebaseAdminConfigured()) return;

  const db = getAdminDb();
  const dateKey = getISTParts().dateKey;
  const docId = `${dateKey}_${engine}`;
  const ref = db.collection("aiUsage").doc(docId);
  const dailyLimit =
    engine === "exam" ? APP_CONFIG.ai.examDailyLimit : APP_CONFIG.ai.learningDailyLimit;
  const reserveHeadroom = priority === "background" || priority === "normal";
  const windows = configuredGeminiWindows(model);
  const quotaRefs = windows.map(({ id }) => db.collection("aiQuotaWindows").doc(id));
  const cooldownRef = model && reserveHeadroom
    ? db.collection("aiQuotaWindows").doc("cooldown_" + encodeURIComponent(model.replace(/^models\//, "")))
    : null;

  await db.runTransaction(async (tx) => {
    if (cooldownRef) {
      const cooldown = await tx.get(cooldownRef);
      if (Number(cooldown.data()?.untilAt ?? 0) > Date.now()) {
        throw new Error("Deferred " + priority + " task: Gemini provider cooldown is active.");
      }
    }
    const [snap, ...quotas] = await Promise.all([tx.get(ref), ...quotaRefs.map((quota) => tx.get(quota))]);
    const requestsUsed = Number(snap.data()?.requestsUsed || 0);

    if (requestsUsed >= dailyLimit) {
      throw new Error(
        `Daily internal request budget (${dailyLimit}) exhausted for ${engine} AI engine.`
      );
    }

    if (
      reserveHeadroom &&
      requestsUsed >= Math.floor(dailyLimit * 0.8)
    ) {
      throw new Error(
        `Deferred ${priority} task: ${engine} AI engine has reserved remaining 20% capacity for critical exam evaluation.`
      );
    }

    const now = Date.now();
    const nextQuotaStates = windows.map((window, index) => nextGeminiWindow(window, quotas[index].data(), now, reserveHeadroom, estimatedInputTokens));

    if (!snap.exists) {
      tx.set(ref, {
        id: docId,
        dateKey,
        engine,
        dailyLimit,
        requestsUsed: 1,
        failedRequests: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        estimatedCostUsd: 0,
        lastSuccessAt: null,
        lastErrorAt: null,
      });
    } else {
      tx.update(ref, { requestsUsed: requestsUsed + 1 });
    }
    nextQuotaStates.forEach((state, index) => tx.set(quotaRefs[index], state));
  });
}

async function recordUsageMetrics(params: {
  engine: AIEngineType;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  success: boolean;
  errorMessage?: string;
}): Promise<void> {
  if (!isFirebaseAdminConfigured()) return;
  const db = getAdminDb();
  const dateKey = getISTParts().dateKey;
  const docId = `${dateKey}_${params.engine}`;
  const ref = db.collection("aiUsage").doc(docId);
  const cost = estimateCostUsd(params.model, params.inputTokens, params.outputTokens + params.thinkingTokens);
  const now = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const data = snap.data() as {
      inputTokens: number;
      outputTokens: number;
      thinkingTokens?: number;
      estimatedCostUsd: number;
      failedRequests: number;
    };
    tx.update(ref, {
      inputTokens: (data.inputTokens || 0) + params.inputTokens,
      outputTokens: (data.outputTokens || 0) + params.outputTokens,
      thinkingTokens: (data.thinkingTokens || 0) + params.thinkingTokens,
      estimatedCostUsd: Number(((data.estimatedCostUsd || 0) + cost).toFixed(6)),
      failedRequests: (data.failedRequests || 0) + (params.success ? 0 : 1),
      ...(params.success
        ? { lastSuccessAt: now }
        : { lastErrorAt: now, lastErrorMessage: (params.errorMessage || "Unknown error").slice(0, 300) }),
    });
  });
}

const SUPPORTED_GEMINI_SCHEMA_KEYS = new Set([
  "$id",
  "$defs",
  "$ref",
  "$anchor",
  "type",
  "format",
  "title",
  "description",
  "enum",
  "items",
  "anyOf",
  "oneOf",
  "properties",
  "additionalProperties",
  "required",
]);

/**
 * Normalizes Zod v4 JSON Schema output to a lightweight Gemini-compatible `responseJsonSchema`:
 * - Collapses `const` / literal `anyOf` unions into compact `enum` values
 * - Strips numeric `minimum`/`maximum` and array `minItems`/`maxItems`/`prefixItems` bounds so
 *   Gemini's serving grammar never hits state-explosion (Zod validates exact bounds after response)
 * - Removes unsupported JSON Schema keywords (`$schema`, `propertyNames`, `minLength`, `maxLength`)
 */
export function sanitizeJsonSchemaForGemini(obj: unknown): unknown {
  if (Array.isArray(obj)) {
    return obj.map(sanitizeJsonSchemaForGemini);
  }
  if (obj && typeof obj === "object") {
    const src = obj as Record<string, unknown>;
    const out: Record<string, unknown> = {};

    // Collapse prefixItems tuples into uniform array items for lightweight grammar compilation
    if (Array.isArray(src.prefixItems) && src.prefixItems.length > 0 && !src.items) {
      out.type = "array";
      out.items = sanitizeJsonSchemaForGemini(src.prefixItems[0]);
      return out;
    }

    // Collapse anyOf/oneOf of scalar literals into { type, enum: [...] }
    const unionBranches = (src.anyOf ?? src.oneOf) as unknown;
    if (Array.isArray(unionBranches) && unionBranches.length > 0) {
      const sanitizedBranches = unionBranches.map(sanitizeJsonSchemaForGemini) as Array<
        Record<string, unknown>
      >;
      const allSingleEnums = sanitizedBranches.every(
        (b) => b && Array.isArray(b.enum) && b.enum.length === 1
      );
      if (allSingleEnums) {
        const enumValues = sanitizedBranches.map((b) => (b.enum as unknown[])[0]);
        const firstType = sanitizedBranches[0].type;
        if (firstType && sanitizedBranches.every((b) => b.type === firstType)) {
          out.type = firstType;
        }
        out.enum = enumValues;
        return out;
      }
    }

    for (const [k, v] of Object.entries(src)) {
      if (k === "const") {
        out.enum = [v];
        if (!src.type) {
          if (typeof v === "number") out.type = Number.isInteger(v) ? "integer" : "number";
          else if (typeof v === "string") out.type = "string";
          else if (typeof v === "boolean") out.type = "boolean";
        }
        continue;
      }
      if (!SUPPORTED_GEMINI_SCHEMA_KEYS.has(k)) {
        continue;
      }
      if (k === "properties" && v && typeof v === "object" && !Array.isArray(v)) {
        const mappedProps: Record<string, unknown> = {};
        for (const [propKey, propVal] of Object.entries(v as Record<string, unknown>)) {
          mappedProps[propKey] = sanitizeJsonSchemaForGemini(propVal);
        }
        out.properties = mappedProps;
        continue;
      }
      out[k] = sanitizeJsonSchemaForGemini(v);
    }

    // Simplify z.record objects cleanly to avoid unbounded schema states
    if (out.type === "object" && !out.properties && typeof out.additionalProperties === "object") {
      delete out.additionalProperties;
    }

    return out;
  }
  return obj;
}

export async function runStructuredGemini<T extends z.ZodTypeAny>(
  options: GeminiCallOptions<T>
): Promise<GeminiCallResult<z.infer<T>>> {
  if (!options.apiKey) {
    throw new Error(
      `${options.engine === "exam" ? "GEMINI_EXAM_API_KEY" : "GEMINI_LEARNING_API_KEY"} is not configured.`
    );
  }

  const priority = options.priority ?? "normal";

  const ai = new GoogleGenAI({ apiKey: options.apiKey });
  const rawJsonSchema = z.toJSONSchema(options.schema);
  const cleanSchema = sanitizeJsonSchemaForGemini(rawJsonSchema) as Record<string, unknown>;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: options.prompt }];

  if (options.inlineImages?.length) {
    for (const img of options.inlineImages) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64Data,
        },
      });
    }
  }

  if (options.inlineAudio) {
    parts.push({
      inlineData: {
        mimeType: options.inlineAudio.mimeType,
        data: options.inlineAudio.base64Data,
      },
    });
  }

  const maxRetries = options.maxRetries ?? APP_CONFIG.ai.maxRetries;
  const timeoutMs = options.timeoutMs ?? APP_CONFIG.ai.timeoutMs;
  const activeModel = options.model;
  const instructionBytes = Buffer.byteLength(JSON.stringify({
    systemInstruction: options.systemInstruction, responseSchema: cleanSchema,
  }));
  let estimatedInputTokens = instructionBytes + Buffer.byteLength(options.prompt);
  // Base64 transport size has no relationship to the model's image or audio tokens.
  if (parts.length > 1 && configuredGeminiWindows(activeModel).some(({ limits }) => limits.tpm || limits.dailyInputTokens)) {
    const counted = await ai.models.countTokens({
      model: activeModel,
      contents: [{ role: "user", parts }],
      config: { httpOptions: { timeout: Math.min(timeoutMs, 12_000), retryOptions: { attempts: 1 } } },
    });
    if (!counted.totalTokens || !Number.isSafeInteger(counted.totalTokens)) {
      throw new Error("Gemini could not count the media input tokens.");
    }
    estimatedInputTokens = instructionBytes + Math.ceil(counted.totalTokens * 1.1);
  }
  let lastError: unknown = null;
  let requests = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await checkAndReserveBudget(options.engine, priority, activeModel, estimatedInputTokens);
    } catch (err) {
      if (attempt === 0) throw err;
      lastError = err;
      break;
    }
    try {
      requests += 1;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const responsePromise = ai.models.generateContent({
        model: activeModel,
        contents: [{ role: "user", parts }],
        config: {
          abortSignal: controller.signal,
          httpOptions: { retryOptions: { attempts: 1 } },
          systemInstruction: options.systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: cleanSchema,
          temperature: options.temperature ?? 0.2,
          maxOutputTokens: options.maxOutputTokens ?? 16384,
        },
      });

      const response = await Promise.race([
        responsePromise,
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () =>
            reject(new Error(`Gemini request timed out after ${timeoutMs}ms`))
          );
        }),
      ]).finally(() => clearTimeout(timeoutId));

      inputTokens += response.usageMetadata?.promptTokenCount ?? 0;
      outputTokens += response.usageMetadata?.candidatesTokenCount ?? 0;
      thinkingTokens += response.usageMetadata?.thoughtsTokenCount ?? 0;

      if (response.candidates?.some((candidate) => candidate.finishReason === "MAX_TOKENS")) {
        throw new Error("Gemini truncated the structured result at its output-token limit.");
      }
      const rawText = response.text;
      if (!rawText) {
        throw new Error("Gemini returned an empty response body.");
      }

      const parsedJson = JSON.parse(rawText);
      const validated = options.schema.safeParse(parsedJson);
      if (!validated.success) {
        throw new Error(`Zod validation failed for ${options.taskName}: ${validated.error.message}`);
      }

      await recordUsageMetrics({
        engine: options.engine,
        model: activeModel,
        inputTokens,
        outputTokens,
        thinkingTokens,
        success: true,
      });

      return {
        data: validated.data,
        inputTokens,
        outputTokens,
        thinkingTokens,
        requests,
        estimatedCostUsd: estimateCostUsd(activeModel, inputTokens, outputTokens + thinkingTokens),
        model: activeModel,
        promptVersion: options.promptVersion,
      };
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (PROVIDER_THROTTLE.test(errMsg)) {
        if (isFirebaseAdminConfigured()) {
          await getAdminDb().collection("aiQuotaWindows")
            .doc("cooldown_" + encodeURIComponent(activeModel.replace(/^models\//, "")))
            .set({ untilAt: Date.now() + PROVIDER_COOLDOWN_MS }, { merge: true });
        }
        break;
      }
      const isLast = attempt === maxRetries;
      if (!isLast) {
        const baseDelay = 600 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 400);
        await new Promise((r) => setTimeout(r, baseDelay + jitter));
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : "Unknown Gemini error";
  await recordUsageMetrics({
    engine: options.engine,
    model: options.model,
    inputTokens,
    outputTokens,
    thinkingTokens,
    success: false,
    errorMessage: message,
  });

  if (isFirebaseAdminConfigured()) {
    const db = getAdminDb();
    const dateKey = getISTParts().dateKey;
    const jobId = `aijob_${crypto
      .createHash("sha256")
      .update(`${dateKey}_${options.engine}_${options.taskName}`)
      .digest("hex")
      .slice(0, 16)}`;
    await db
      .collection("aiJobs")
      .doc(jobId)
      .set(
        {
          id: jobId,
          engine: options.engine,
          taskName: options.taskName,
          priority,
          status: "failed_pending_retry",
          errorMessage: message.slice(0, 300),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
      .catch(() => {});
  }

  throw new Error(`${options.taskName} failed after retries: ${message}`);
}
