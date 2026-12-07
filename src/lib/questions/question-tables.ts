import type { SanitizedQuestion } from "@/types/domain";

export function questionTables(question: Pick<SanitizedQuestion, "matchPairs" | "tableData">) {
  const tables: NonNullable<SanitizedQuestion["tableData"]>[] = [];
  const pairs = question.matchPairs;
  if (pairs) {
    tables.push({
      headers: ["Column I", "Column II"],
      rows: Array.from({ length: Math.max(pairs.left.length, pairs.right.length) }, (_, index) => [
        pairs.left[index] ?? "",
        pairs.right[index] ?? "",
      ]),
    });
  }
  if (question.tableData) tables.push(question.tableData);
  return tables;
}
