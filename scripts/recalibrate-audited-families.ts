import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { estimateTrainingLevel, toLegacyDifficulty } from "@/lib/scoring/difficulty-calibration";

const explanations = {
  "buffer-after-neutralization": "Two substantive steps cover reaction stoichiometry and weak-acid buffer equilibrium. Dilution cancels from the ratio and adds no independent concept.",
  "ecosystem-energy-after-respiration-and-loss": "Two substantive steps distinguish net primary production and transfer to new biomass. Applying successive given fractions adds arithmetic without new concepts.",
};
const difficultyEvidence = { reasoningSteps: 2, distinctConcepts: 2, multiStepCalculation: true, interpretsData: false, plausibleDistractors: true };

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const db = getAdminDb();
  const project = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (project !== "gurudev-f047e" || !args.includes(`--project=${project}`)) throw new Error("Explicit target-project confirmation is required.");

  const live = await db.collection("questions").where("templateFamily", "in", Object.keys(explanations)).get();
  const level = estimateTrainingLevel(difficultyEvidence);
  const candidates = live.docs.filter((doc) => doc.get("authoredBy") === "deterministic" && doc.get("estimatedTrainingLevel") === 5 &&
    doc.get("validationStatus") === "auto_accepted");
  if (live.size > 12 || candidates.some((doc) => !doc.id.startsWith("num_") || doc.get("version") !== 1)) {
    throw new Error("The current deterministic families exceed the audited scope.");
  }
  if (!args.includes("--apply")) {
    console.log(JSON.stringify({ project, mode: "dry_run", matched: live.size, toUpdate: candidates.length, fromLevel: 5, toLevel: level, families: explanations }));
    return;
  }
  const applied = await db.runTransaction(async (tx) => {
    const current = candidates.length ? await tx.getAll(...candidates.map((doc) => doc.ref)) : [];
    const updatedAt = new Date().toISOString();
    for (const [i, doc] of current.entries()) {
      if (doc.get("fingerprint") !== candidates[i].get("fingerprint") || doc.get("estimatedTrainingLevel") !== 5 ||
          doc.get("validationStatus") !== "auto_accepted") throw new Error("A question changed after inspection.");
      const family = doc.get("templateFamily") as keyof typeof explanations;
      tx.update(doc.ref, { estimatedTrainingLevel: level, difficulty: toLegacyDifficulty(level), updatedAt });
      tx.create(db.collection("questionValidationRuns").doc(`${doc.id}_difficulty_review_20261207`), {
        questionId: doc.id, questionVersion: doc.get("version"), calibratedLevel: level, previousLevel: 5, difficultyEvidence,
        reason: explanations[family], validatorVersion: "release_manual_20261207", validatedAt: updatedAt,
      });
    }
    recordQuestionInventoryChanges(db, tx, current.map((doc) => [doc.data(), { ...doc.data(), estimatedTrainingLevel: level }]));
    return current.length;
  });
  const result = await db.getAll(...live.docs.map((doc) => doc.ref));
  if (result.filter((doc) => doc.get("validationStatus") === "auto_accepted").some((doc) => doc.get("estimatedTrainingLevel") !== level)) {
    throw new Error("Some accepted items retain the previous level.");
  }
  console.log(JSON.stringify({ project, mode: "applied", applied, verifiedLevel: level, publishedSnapshotsEdited: 0 }));
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Recalibration failed."); process.exitCode = 1; });
