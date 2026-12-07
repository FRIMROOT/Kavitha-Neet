import type { Firestore, WriteBatch } from "firebase-admin/firestore";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { OFFICIAL_SCOPE_NOTES, OFFICIAL_SYLLABUS, OFFICIAL_TOPICS, OFFICIAL_UNITS } from "@/config/syllabus-2026";

export const syllabusSeedSummary = {
  version: OFFICIAL_SYLLABUS.id,
  units: OFFICIAL_UNITS.length,
  chapters: NEET_SYLLABUS.length,
  topics: OFFICIAL_TOPICS.length,
  subtopics: OFFICIAL_TOPICS.reduce((total, topic) => total + topic.subtopics.length, 0),
};

export function stageOfficialSyllabus(db: Firestore, batch: WriteBatch) {
  const versions = db.collection("syllabusVersions");
  batch.set(versions.doc("NEET_UG_2026_v1"), {
    id: "NEET_UG_2026_v1", name: "NEET UG Legacy Chapter Map", active: false,
  }, { merge: true });
  batch.set(versions.doc(OFFICIAL_SYLLABUS.id), {
    ...OFFICIAL_SYLLABUS,
    name: "NEET UG 2026 Syllabus",
    active: true,
    units: OFFICIAL_UNITS,
    scopeNotes: OFFICIAL_SCOPE_NOTES,
  }, { merge: true });

  for (const chapter of NEET_SYLLABUS) {
    batch.set(db.collection("chapters").doc(chapter.id), {
      ...chapter,
      syllabusVersion: OFFICIAL_SYLLABUS.id,
    }, { merge: true });
  }
}
