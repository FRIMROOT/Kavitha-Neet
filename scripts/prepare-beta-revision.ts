import nextEnv from "@next/env";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const project = process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (project !== "gurudev-f047e" || !args.includes(`--project=${project}`)) throw new Error("Confirm the intended Firebase project.");
  const date = args.find((arg) => arg.startsWith("--date="))?.slice(7);
  const today = getISTParts().dateKey;
  if (!date || ![today, addDaysToDateKey(today, 1), addDaysToDateKey(today, 2)].includes(date)) {
    throw new Error("Choose today or one of the next two IST dates.");
  }
  const dryRun = !args.includes("--apply");
  const result = await assembleFullNeetExam({ assignedDate: date, revision: true, dryRun });
  console.log(JSON.stringify({ project, date, dryRun, ...result }));
  if (result.status === "insufficient_inventory") process.exitCode = 2;
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Revision preparation failed."); process.exitCode = 1; });
