import { readFile } from "node:fs/promises";
import { join } from "node:path";
import nextEnv from "@next/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { readCandidates } from "@/lib/ai/exam/authored-drafts";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const project = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (project !== "gurudev-f047e" || !args.includes(`--project=${project}`)) throw new Error("Confirm the intended Firebase project.");
  const root = process.env.LOCALAPPDATA;
  if (!root) throw new Error("The private draft directory is unavailable.");
  const names = ["empty-topics-authored.txt", "diagram-concept-authored.txt", "additional-gap-authored.txt"];
  const now = new Date();
  const drafts = (await Promise.all(names.map(async (name) => {
    const content = await readFile(join(root, "KavithaNEET", "release-prep", name), "utf8");
    return readCandidates(content, now.toISOString());
  }))).flat();
  if (drafts.length !== 81 || new Set(drafts.map(({ question }) => question.id)).size !== drafts.length) {
    throw new Error("Expected 81 distinct staged drafts.");
  }
  const db = getAdminDb();
  const refs = drafts.map(({ question }) => db.collection("examDraftReviewQueue").doc(question.id));
  const missing = (await db.getAll(...refs)).filter((doc) => !doc.exists).length;
  if (!args.includes("--apply")) {
    console.log(JSON.stringify({ project, mode: "dry_run", drafts: drafts.length, newQueueEntries: missing, newlyPublished: 0 }));
    return;
  }
  const staged = await db.runTransaction(async (tx) => {
    const current = await tx.getAll(...refs);
    let added = 0;
    for (const [index, candidate] of drafts.entries()) {
      if (current[index].exists) continue;
      tx.create(refs[index], { candidate, status: "pending", eligibleAt: now.getTime() - drafts.length + index, stagedAt: now.toISOString(), attempts: 0 });
      added++;
    }
    return added;
  });
  const stored = (await db.getAll(...refs)).filter((doc) => doc.exists).length;
  if (stored !== drafts.length) throw new Error("The queue read-back is incomplete.");
  console.log(JSON.stringify({ project, mode: "apply", drafts: stored, staged, newlyPublished: 0 }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Draft staging failed.");
  process.exitCode = 1;
});
