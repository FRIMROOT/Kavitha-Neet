type Limits = { rpm?: number; rpd?: number; tpm?: number; dailyInputTokens?: number; monthlyMicros?: number };
type Window = { id: string; limits: Limits; costPerRequestMicros?: number };
type Usage = {
  day?: string; requests?: number; recent?: number[];
  inputTokensToday?: number; recentInput?: { at: number; count: number }[];
  month?: string; monthlyReservedMicros?: number;
};

const providerDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
});

function positiveQuota(value: unknown, name: string, maximum?: number) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || (maximum !== undefined && n > maximum)) {
    throw new Error(`${name} must be a positive integer${maximum ? ` of at most ${maximum}` : ""}.`);
  }
  return n;
}

export function configuredGeminiWindows(model?: string, env: Readonly<Record<string, string | undefined>> = process.env): Window[] {
  const global = {
    rpm: positiveQuota(env.GEMINI_PROJECT_RPM_LIMIT, "GEMINI_PROJECT_RPM_LIMIT", 10000),
    rpd: positiveQuota(env.GEMINI_PROJECT_RPD_LIMIT, "GEMINI_PROJECT_RPD_LIMIT"),
    tpm: positiveQuota(env.GEMINI_PROJECT_INPUT_TPM_LIMIT, "GEMINI_PROJECT_INPUT_TPM_LIMIT"),
    dailyInputTokens: positiveQuota(env.GEMINI_PROJECT_DAILY_INPUT_TOKENS, "GEMINI_PROJECT_DAILY_INPUT_TOKENS"),
    monthlyMicros: positiveQuota(env.GEMINI_PROJECT_MONTHLY_MICRO_USD, "GEMINI_PROJECT_MONTHLY_MICRO_USD"),
  };
  const windows: Window[] = [];
  const costPerRequestMicros = positiveQuota(env.GEMINI_PROJECT_REQUEST_RESERVATION_MICRO_USD, "GEMINI_PROJECT_REQUEST_RESERVATION_MICRO_USD");
  if (global.monthlyMicros && !costPerRequestMicros) {
    throw new Error("Configure GEMINI_PROJECT_REQUEST_RESERVATION_MICRO_USD with the project monthly limit.");
  }
  if (Object.values(global).some(Boolean)) windows.push({ id: "project", limits: global, costPerRequestMicros });

  if (!model || !env.GEMINI_MODEL_LIMITS) return windows;
  let values: Record<string, Limits>;
  try {
    const parsed: unknown = JSON.parse(env.GEMINI_MODEL_LIMITS);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Not an object");
    values = parsed as Record<string, Limits>;
  } catch {
    throw new Error("GEMINI_MODEL_LIMITS must be a JSON object keyed by model name.");
  }
  const modelName = model.replace(/^models\//, "");
  if (!Object.hasOwn(values, modelName)) return windows;
  const modelLimits = values[modelName];
  const limits = {
    rpm: positiveQuota(modelLimits?.rpm, "Gemini model RPM", 10000),
    rpd: positiveQuota(modelLimits?.rpd, "Gemini model RPD"),
    tpm: positiveQuota(modelLimits?.tpm, "Gemini model input TPM"),
    dailyInputTokens: positiveQuota(modelLimits?.dailyInputTokens, "Gemini model daily input tokens"),
  };
  if (Object.values(limits).some(Boolean)) windows.push({ id: `model_${encodeURIComponent(modelName)}`, limits });
  return windows;
}

export function nextGeminiWindow(window: Window, usage: Usage | undefined, now: number, reserveHeadroom: boolean, estimatedInputTokens = 0) {
  const today = providerDate.format(now);
  const dayRequests = usage?.day === today ? usage.requests ?? 0 : 0;
  const minuteRequests = window.limits.rpm ? (usage?.recent ?? []).filter((at) => at > now - 60_000) : [];
  const minuteInput = window.limits.tpm ? (usage?.recentInput ?? []).filter(({ at }) => at > now - 60_000) : [];
  const inputTokensToday = (usage?.day === today ? usage.inputTokensToday ?? 0 : 0) + estimatedInputTokens;
  const month = today.slice(0, 7);
  const monthlyReservedMicros = (usage?.month === month ? usage.monthlyReservedMicros ?? 0 : 0) + (window.costPerRequestMicros ?? 0);
  const usable = (limit: number) => reserveHeadroom ? Math.floor(limit * 0.8) : limit;
  if (window.limits.rpd && dayRequests >= usable(window.limits.rpd)) {
    throw new Error(`Configured daily Gemini request capacity reached in ${window.id}.`);
  }
  if (window.limits.rpm && minuteRequests.length >= usable(window.limits.rpm)) {
    throw new Error(`Configured rolling-minute Gemini request capacity reached in ${window.id}.`);
  }
  if (window.limits.tpm && minuteInput.reduce((sum, entry) => sum + entry.count, estimatedInputTokens) > usable(window.limits.tpm)) {
    throw new Error("Configured rolling-minute Gemini input token capacity reached in " + window.id + ".");
  }
  if (window.limits.dailyInputTokens && inputTokensToday > usable(window.limits.dailyInputTokens)) {
    throw new Error("Configured daily Gemini input token capacity reached in " + window.id + ".");
  }
  if (window.limits.monthlyMicros && monthlyReservedMicros > usable(window.limits.monthlyMicros)) {
    throw new Error("Configured monthly Gemini spend capacity reached in " + window.id + ".");
  }
  return {
    day: today, requests: dayRequests + 1, recent: window.limits.rpm ? [...minuteRequests, now] : [],
    inputTokensToday, recentInput: window.limits.tpm ? [...minuteInput, { at: now, count: estimatedInputTokens }] : [],
    month, monthlyReservedMicros,
  };
}
