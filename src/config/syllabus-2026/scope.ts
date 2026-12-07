const SCOPE_EXCLUSIONS: Readonly<Record<string, ReadonlyArray<{ pattern: RegExp; label: string }>>> = {
  "phy-8": [{ pattern: /\b(?:Carnot|heat engines?)\b/i, label: "Heat-engine cycles" }],
  "phy-12": [{ pattern: /\bpotentiomet(?:er|ers|ric)\b/i, label: "Potentiometer" }],
  "phy-18": [{ pattern: /\bradioactive decay\b|\bdecay constant\b|\bradioactive half[- ]life\b/i, label: "Radioactive decay kinetics" }],
  "chem-8": [{ pattern: /\bsecond[- ]order\s+(?:integrated rate|rate equation|half[- ]life)\b/i, label: "Second-order rate equations" }],
  "bio-5": [{ pattern: /\bdigestion and absorption\b|\bintestinal digestive enzymes\b/i, label: "Human digestion and absorption" }],
};

export function findScopeExclusion(unitIds: readonly string[], text: string) {
  for (const id of unitIds) {
    const exclusion = SCOPE_EXCLUSIONS[id]?.find(({ pattern }) => pattern.test(text));
    if (exclusion) return exclusion.label;
  }
}
