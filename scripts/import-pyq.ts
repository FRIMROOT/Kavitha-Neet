import { readFile } from "node:fs/promises";
import nextEnv from "@next/env";
import { readPyqSource } from "@/lib/ai/exam/pyq-file-adapters";
import { preparePyqBatch, PyqApprovalSchema, writePyqBatch } from "@/lib/ai/exam/pyq-staging";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const value = (name: string) => args.find((arg) => arg.startsWith(name + "="))?.slice(name.length + 1);
  const file = value("--file");
  const approvalFile = value("--approval");
  const stage = args.includes("--stage");
  const publish = args.includes("--publish");
  if (!file || !approvalFile || (stage && publish)) {
    throw new Error("Provide --file=<data file> --approval=<review manifest> and at most one of --stage or --publish.");
  }
  const source = await readPyqSource(file, Number(value("--offset") ?? 0));
  const approval = PyqApprovalSchema.parse(JSON.parse(await readFile(approvalFile, "utf8")));
  const { items, rejected } = preparePyqBatch(source.rows, source.fileSha256, approval, new Date().toISOString());
  let changed = 0;
  if (stage || publish) {
    const project = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!project || value("--project") !== project || !isFirebaseAdminConfigured()) {
      throw new Error("Writing records requires --project=<configured project> and Firebase credentials.");
    }
    changed = await writePyqBatch(items, publish);
  }
  console.log(JSON.stringify({
    mode: publish ? "publish" : stage ? "stage" : "preview", candidates: source.rows.length,
    verified: items.length, rejected, changed, nextOffset: source.nextOffset,
  }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Question import failed.");
  process.exitCode = 1;
});
