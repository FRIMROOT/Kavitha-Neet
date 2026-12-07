import crypto from "crypto";

export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$[^$]*\$/g, (m) => m.replace(/\s+/g, ""))
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeQuestionFingerprint(stem: string, options: string[]): string {
  const normalized = [normalizeQuestionText(stem), ...options.map(normalizeQuestionText)].join("|");
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

export function tokenJaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalizeQuestionText(a).split(" ").filter((t) => t.length > 2));
  const tokensB = new Set(normalizeQuestionText(b).split(" ").filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export function isNearDuplicate(
  candidateStem: string,
  existingStems: string[],
  threshold = 0.78
): boolean {
  for (const existing of existingStems) {
    if (tokenJaccardSimilarity(candidateStem, existing) >= threshold) {
      return true;
    }
  }
  return false;
}
