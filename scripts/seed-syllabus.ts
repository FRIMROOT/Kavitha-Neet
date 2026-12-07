import nextEnv from "@next/env";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { stageOfficialSyllabus, syllabusSeedSummary } from "@/lib/firebase/seed-syllabus";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const inspect = args.includes("--inspect");
  const expectedProject = args.find((arg) => arg.startsWith("--project="))?.slice("--project=".length);
  const project = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!apply && !inspect) {
    console.log(JSON.stringify({ mode: "preview", project: project ?? null, ...syllabusSeedSummary }, null, 2));
    return;
  }
  if (!project || expectedProject !== project || !isFirebaseAdminConfigured()) {
    throw new Error("Inspecting or applying the syllabus requires Firebase configuration and --project=<configured project>.");
  }
  const db = getAdminDb();
  if (!apply) {
    const [chapters, versions] = await Promise.all([
      db.collection("chapters").select("syllabusVersion", "officialTopics").get(),
      db.collection("syllabusVersions").select("active", "units").get(),
    ]);
    const existingIds = new Set(chapters.docs.map((chapter) => chapter.id));
    const desiredIds = new Set(NEET_SYLLABUS.map((chapter) => chapter.id));
    const currentChapters = chapters.docs.filter((chapter) => chapter.get("syllabusVersion") === syllabusSeedSummary.version);
    const storedTopics = currentChapters.flatMap((chapter) =>
      (chapter.get("officialTopics") ?? []) as NonNullable<(typeof NEET_SYLLABUS)[number]["officialTopics"]>,
    );
    const activeVersions = versions.docs.filter((version) => version.get("active") === true);
    const storedUnits = activeVersions.find((version) => version.id === syllabusSeedSummary.version)?.get("units");
    console.log(JSON.stringify({
      mode: "read-only inspection", project, ...syllabusSeedSummary,
      existingChapterCount: chapters.size,
      existingChapterIdsToMerge: NEET_SYLLABUS.filter((chapter) => existingIds.has(chapter.id)).length,
      chapterIdsToAdd: NEET_SYLLABUS.filter((chapter) => !existingIds.has(chapter.id)).map((chapter) => chapter.id),
      otherChapterIdsToKeep: chapters.docs.filter((chapter) => !desiredIds.has(chapter.id)).map((chapter) => chapter.id),
      activeVersions: activeVersions.map((version) => version.id),
      storedCatalog: {
        units: Array.isArray(storedUnits) ? storedUnits.length : 0,
        chapters: currentChapters.length,
        topics: new Set(storedTopics.map((topic) => topic.id)).size,
        subtopics: new Set(storedTopics.flatMap((topic) => topic.subtopics.map((subtopic) => subtopic.id))).size,
      },
    }, null, 2));
    return;
  }
  const batch = db.batch();
  stageOfficialSyllabus(db, batch);
  await batch.commit();
  console.log(JSON.stringify({ mode: "applied", project, ...syllabusSeedSummary }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Syllabus seed failed.");
  process.exitCode = 1;
});
