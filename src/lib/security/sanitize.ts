import crypto from "crypto";

/**
 * Neutralizes prompt-injection patterns in untrusted user text or external documents
 * before placing them inside delimited Gemini prompt blocks.
 */
export function sanitizePromptInput(raw: string, maxLength = 3000): string {
  return raw
    .slice(0, maxLength)
    .replace(/<\/?(system|instruction|assistant|developer|tool_call)[^>]*>/gi, "[redacted-tag]")
    .replace(/```/g, "'''")
    .trim();
}

/**
 * Strips potentially dangerous HTML/script tags from AI-generated plain text or LaTeX strings.
 */
export function sanitizeDisplayText(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .trim();
}

/**
 * Constant-time secret verification using SHA-256 digests so buffer lengths always match.
 */
export function timingSafeSecretMatch(
  provided: string | null,
  expected: string | undefined
): boolean {
  if (!provided || !expected) return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
