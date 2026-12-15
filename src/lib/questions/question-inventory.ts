import { FieldValue, type DocumentData, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS, OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import type { SanitizedQuestion } from "@/types/domain";

type InventoryQuestion = Partial<Pick<SanitizedQuestion, "validationStatus" | "chapterId" | "topicId" | "subject" | "estimatedTrainingLevel">>;
const topicChapters = new Map(OFFICIAL_TOPICS.map(({ id, chapterId }) => [id, chapterId]));
const chapterSubjects = new Map(NEET_SYLLABUS.map(({ id, subject }) => [id, subject]));
const countFields = ["chapterCounts", "topicCounts", "trainingTopicCounts", "subjectCounts"] as const;
type CountField = typeof countFields[number];
type Counts = { totalAccepted: number } & Record<CountField, Record<string, number>>;
type Inventory = Counts & { syllabusVersion: string; revision: number };
type InventoryWriter = { set(ref: DocumentReference, data: DocumentData, options: { merge: true }): unknown };

function inventoryRef(db: Firestore) {
  return db.collection("questionInventory").doc(OFFICIAL_SYLLABUS.id);
}

function collect(changes: Iterable<[InventoryQuestion | undefined, InventoryQuestion | undefined]>): Counts {
  const maps = { chapterCounts: new Map<string, number>(), topicCounts: new Map<string, number>(),
    trainingTopicCounts: new Map<string, number>(), subjectCounts: new Map<string, number>() };
  let totalAccepted = 0;
  const add = (field: CountField, id: string, amount: number) => {
    maps[field].set(id, (maps[field].get(id) ?? 0) + amount);
  };
  for (const [before, after] of changes) {
    for (const [question, amount] of [[before, -1], [after, 1]] as const) {
      if (question?.validationStatus !== "auto_accepted") continue;
      totalAccepted += amount;
      if (question.subject) add("subjectCounts", question.subject, amount);
      if (!question.chapterId) continue;
      add("chapterCounts", question.chapterId, amount);
      if (!question.topicId || topicChapters.get(question.topicId) !== question.chapterId) continue;
      add("topicCounts", question.topicId, amount);
      if (question.estimatedTrainingLevel && chapterSubjects.get(question.chapterId) === question.subject) {
        add("trainingTopicCounts", question.topicId, amount);
      }
    }
  }
  return { totalAccepted, ...Object.fromEntries(countFields.map((field) => [
    field, Object.fromEntries([...maps[field]].filter(([, amount]) => amount !== 0)),
  ])) as Record<CountField, Record<string, number>> };
}

export function recordQuestionInventoryChanges(
  db: Firestore, writer: InventoryWriter, changes: Array<[InventoryQuestion | undefined, InventoryQuestion | undefined]>,
) {
  if (!changes.some(([before, after]) => before?.validationStatus === "auto_accepted" || after?.validationStatus === "auto_accepted")) return;
  const counts = collect(changes);
  const increments = Object.fromEntries(countFields.flatMap((field) => {
    const entries = Object.entries(counts[field]);
    return entries.length ? [[field, Object.fromEntries(entries.map(([id, amount]) => [id, FieldValue.increment(amount)]))]] : [];
  }));
  writer.set(inventoryRef(db), { ...increments, totalAccepted: FieldValue.increment(counts.totalAccepted), revision: FieldValue.increment(1) }, { merge: true });
}

export async function readQuestionInventory(db: Firestore): Promise<Inventory> {
  const ref = inventoryRef(db);
  const saved = (await ref.get()).data() as Inventory | undefined;
  if (saved?.syllabusVersion === OFFICIAL_SYLLABUS.id) return saved;
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data() as Inventory | undefined;
    if (current?.syllabusVersion === OFFICIAL_SYLLABUS.id) return current;
    const questions = await tx.get(db.collection("questions").where("validationStatus", "==", "auto_accepted")
      .select("validationStatus", "chapterId", "topicId", "subject", "estimatedTrainingLevel"));
    const counts = collect(questions.docs.map((doc) => [undefined, doc.data()]));
    const inventory = { ...counts, syllabusVersion: OFFICIAL_SYLLABUS.id, revision: (current?.revision ?? 0) + 1 };
    tx.set(ref, inventory);
    return inventory;
  });
}
