import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPyqSource } from "@/lib/ai/exam/pyq-file-adapters";
import { preparePyqBatch, PyqApprovalSchema } from "@/lib/ai/exam/pyq-staging";

describe("approved question import", () => {
  it("reads JSON, JSONL, quoted CSV, and typed Parquet with a resumable offset", async () => {
    const directory = await mkdtemp(join(tmpdir(), "neet-pyq-test-"));
    try {
      const expected = { sourceItemId: "fixture-1", stem: "Comma, and a\nline break" };
      const samples = [
        ["source.json", JSON.stringify([expected])],
        ["source.jsonl", JSON.stringify(expected) + "\n"],
        ["source.csv", '\uFEFFsourceItemId,stem\nfixture-1,"Comma, and a\nline break"\n'],
      ];
      for (const [filename, content] of samples) {
        const file = join(directory, filename);
        await writeFile(file, content, "utf8");
        const result = await readPyqSource(file);
        expect(result.rows).toEqual([expected]);
        expect(result.fileSha256).toHaveLength(64);
        expect(result.nextOffset).toBeNull();
      }
      const parquet = await readPyqSource("tests/fixtures/synthetic-pyq.parquet", 1);
      expect(parquet.rows).toEqual([{ sourceItemId: "fixture-2", year: 2025 }]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("requires approval for the same file and booklet, deduplicates, and splits protected key data", () => {
    const sha = "a".repeat(64);
    const approval = PyqApprovalSchema.parse({
      approvedForQuestionDisplay: true, fileSha256: sha,
      sourceUrl: "https://example.test/source", rightsEvidenceUrl: "https://example.test/permission",
      rightsStatement: "Synthetic author granted display rights for this test file.",
      reviewedBy: "Fixture reviewer", reviewedAt: "2026-12-07T00:00:00Z",
      keysBySourceId: {
        "fixture-1": {
          year: 2026, booklet: "A", officialKeyUrl: "https://neet.nta.nic.in/fixture-only.pdf",
          correctOption: 2, trainingLevel: 2, explanation: "Dividing 12 V by 6 ohms gives 2 A.",
          optionExplanations: { 1: "Too low.", 2: "Matches Ohm's law.", 3: "Too high.", 4: "Too high." },
        },
      },
    });
    const row = {
      sourceItemId: "fixture-1", exam: "NEET_UG", year: "2026", booklet: "A", topicId: "phy-12-circuits",
      stem: "An ideal 12 V cell drives a 6 ohm resistor. What is the current?",
      option1: "1 A", option2: "2 A", option3: "3 A", option4: "4 A",
    };
    const result = preparePyqBatch([row, row, { ...row, booklet: "B" }], sha, approval, approval.reviewedAt);
    expect(result.rejected).toEqual({ duplicate: 1, officialKey: 1 });
    expect(result.items[0].question).toMatchObject({ topicId: row.topicId, authoredBy: "import", estimatedTrainingLevel: 2 });
    expect(result.items[0].question).not.toHaveProperty("correctOption");
    expect(result.items[0].answer).toMatchObject({ correctOption: 2, questionId: result.items[0].question.id });
    expect(() => preparePyqBatch([row], "b".repeat(64), approval, approval.reviewedAt)).toThrow(/reviewed approval/);
  });
});
