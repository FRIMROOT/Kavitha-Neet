import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import type { ExamRecord } from "@/types/domain";

const findings = [
  { id: "q_ebbcae4a-622", fingerprint: "034734c5975729092264c84f", reason: "A light-saturation plateau alone does not identify carbon dioxide as the uniquely limiting variable." },
  { id: "q_c90ed392-a73", fingerprint: "d6f16a695882945da6fe02f0", reason: "The keyed dialysate option assumes identical plasma composition and an excess-ion gradient without specifying a healthy reference." },
  { id: "q_d9481386-96b", fingerprint: "1043e1108cc96dce498453c1", reason: "The pressure hint is ambiguous and the calculation requires a fixed volume and temperature that the item does not state." },
];

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const db = getAdminDb();
  const project = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (project !== "gurudev-f047e" || !args.includes(`--project=${project}`)) throw new Error("Explicit target-project confirmation is required.");
  const refs = findings.map(({ id }) => db.collection("questions").doc(id));
  const [docs, papers] = await Promise.all([
    db.getAll(...refs), db.collection("exams").where("status", "==", "published").select("questions", "bookletCode").get(),
  ]);
  const membership = new Map(findings.map(({ id }) => [id, papers.docs.filter((paper) =>
    (paper.data() as ExamRecord).questions.some((question) => question.id === id)).map((paper) => paper.get("bookletCode"))]));
  for (const [index, item] of findings.entries()) {
    const found = docs[index];
    if (found.get("fingerprint") !== item.fingerprint || !["auto_accepted", "quarantined"].includes(found.get("validationStatus"))) {
      throw new Error(`Question ${item.id} no longer matches the audit finding.`);
    }
  }
  if (!args.includes("--apply")) {
    console.log(JSON.stringify({ project, mode: "dry_run", findings: findings.map(({ id, reason }, i) => ({
      id, reason, current: docs[i].get("validationStatus"), immutableSnapshots: membership.get(id),
    })) }));
    return;
  }
  const changed = await db.runTransaction(async (tx) => {
    const current = await tx.getAll(...refs);
    const timestamp = new Date().toISOString();
    const quarantined = [];
    let applied = 0;
    for (const [index, item] of findings.entries()) {
      const question = current[index];
      if (question.get("fingerprint") !== item.fingerprint) throw new Error(`Question ${item.id} changed after inspection.`);
      if (question.get("validationStatus") === "quarantined") continue;
      if (question.get("validationStatus") !== "auto_accepted") throw new Error(`Question ${item.id} changed after inspection.`);
      tx.update(refs[index], { validationStatus: "quarantined", updatedAt: timestamp });
      quarantined.push(question.data());
      tx.create(db.collection("questionValidationRuns").doc(`${item.id}_release_audit_20261207`), {
        questionId: item.id, questionVersion: question.get("version"), passed: false, validatorVersion: "release_manual_20261207",
        reason: item.reason, validatedAt: timestamp,
      });
      applied++;
    }
    recordQuestionInventoryChanges(db, tx, quarantined.map((question) => [question, undefined]));
    for (const paper of papers.docs) {
      const ids = (paper.data() as ExamRecord).questions.map(({ id }) => id);
      const affected = findings.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
      if (affected.length) tx.set(db.collection("examAvailability").doc(paper.id), {
        examId: paper.id, withholdNewStarts: true, questionsUnderReview: affected, updatedAt: timestamp,
      }, { merge: true });
    }
    return applied;
  });
  const readBack = await db.getAll(...refs);
  if (readBack.some((doc) => doc.get("validationStatus") !== "quarantined")) throw new Error("Quarantine read-back failed.");
  console.log(JSON.stringify({ project, mode: "applied", changed, verifiedQuarantined: readBack.length,
    heldBooklets: [...new Set([...membership.values()].flat())], publishedSnapshotsEdited: 0 }));
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Quarantine failed."); process.exitCode = 1; });
