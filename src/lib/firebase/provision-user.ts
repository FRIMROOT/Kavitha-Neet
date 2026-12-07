import { APP_CONFIG } from "@/config/app-config";
import { SUBJECT_LIST } from "@/config/syllabus";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { stageOfficialSyllabus } from "@/lib/firebase/seed-syllabus";
import { ACHIEVEMENTS } from "@/lib/xp/xp-engine";
import type { UserRole } from "@/types/domain";

export async function provisionUserWorkspace(params: {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  linkedStudentId?: string;
  setCustomClaims?: boolean;
}) {
  const now = new Date().toISOString();
  const db = getAdminDb();

  if (params.setCustomClaims) {
    await getAdminAuth().setCustomUserClaims(params.uid, { role: params.role });
  }

  const existingUserSnap = await db.collection("users").doc(params.uid).get();
  const existingData = existingUserSnap.exists ? existingUserSnap.data() : null;

  await db
    .collection("users")
    .doc(params.uid)
    .set(
      {
        uid: params.uid,
        email: params.email,
        displayName: params.displayName,
        role: params.role,
        ...(params.linkedStudentId ? { linkedStudentId: params.linkedStudentId } : {}),
        targetScore: existingData?.targetScore ?? 650,
        targetExamDate: existingData?.targetExamDate ?? "2027-05-02",
        totalXp: existingData?.totalXp ?? 0,
        level: existingData?.level ?? 1,
        createdAt: existingData?.createdAt ?? now,
        updatedAt: now,
      },
      { merge: true }
    );

  await db
    .collection("userSettings")
    .doc(params.uid)
    .set(
      {
        uid: params.uid,
        theme: "system",
        teachingLanguage: "en",
        dailyStudyMinutes: 360,
        targetScore: 650,
        targetExamDate: "2027-05-02",
        reducedMotion: false,
        updatedAt: now,
      },
      { merge: true }
    );

  if (params.role === "guardian" && params.linkedStudentId) {
    await db.collection("guardianLinks").doc(`${params.uid}_${params.linkedStudentId}`).set({
      guardianId: params.uid,
      studentId: params.linkedStudentId,
      createdAt: now,
    });
  }

  // Seed syllabus & achievements idempotently
  const batch = db.batch();
  stageOfficialSyllabus(db, batch);
  for (const subject of SUBJECT_LIST) {
    batch.set(db.collection("subjects").doc(subject.toLowerCase()), {
      id: subject.toLowerCase(),
      name: subject,
      examQuota: APP_CONFIG.exam.subjectQuotas[subject],
    });
  }
  for (const ach of ACHIEVEMENTS) {
    batch.set(db.collection("achievements").doc(ach.id), ach, { merge: true });
  }
  await batch.commit();
}
