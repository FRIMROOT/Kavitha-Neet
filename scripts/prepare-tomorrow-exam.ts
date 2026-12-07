import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { getAdminDb } from "@/lib/firebase/admin";
import { prepareTomorrowExam } from "@/lib/scheduling/prepare-tomorrow-exam";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  getAdminDb();
  const project = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!project || !process.argv.includes(`--project=${project}`)) {
    throw new Error("Pass the configured --project explicitly.");
  }
  const result = await prepareTomorrowExam();
  console.log(JSON.stringify({ project, ...result }));
  if (result.status !== "ready") process.exitCode = 2;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.split("https://")[0] : "Exam preparation failed.");
  process.exitCode = 1;
});
