import { createNumericalInventory } from "@/lib/ai/exam/numerical-templates";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";

export async function seedNumericalInventory() {
  const records = createNumericalInventory(new Date().toISOString());
  const db = getAdminDb();
  return db.runTransaction(async (transaction) => {
    const refs = records.map(({ question }) => db.collection("questions").doc(question.id));
    const existing = await Promise.all(refs.map((ref) => transaction.get(ref)));
    let inserted = 0;
    for (const [index, record] of records.entries()) {
      if (existing[index].exists) continue;
      transaction.set(refs[index], record.question);
      transaction.set(db.collection("questionAnswerKeys").doc(record.question.id), record.key);
      inserted += 1;
    }
    recordQuestionInventoryChanges(db, transaction, records.flatMap(({ question }, index) =>
      existing[index].exists ? [] : [[undefined, question]]));
    return inserted;
  });
}
