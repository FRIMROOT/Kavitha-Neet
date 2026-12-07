import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { APP_CONFIG } from "@/config/app-config";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { authorizeMaintenance } from "@/lib/security/maintenance-auth";
import { auditQuestionInventory } from "@/lib/ai/exam/question-factory";
import { resumeTopicExpansion } from "@/lib/ai/exam/topic-expansion";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { prepareMobileExam, readMobileExamPreparation, reserveMobileExamPreparation } from "@/lib/scheduling/mobile-exam-preparation";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import { TRAINING_BLUEPRINT_VERSION } from "@/lib/scheduling/training-blueprint";
import { prepareDailyLearning } from "@/lib/scheduling/daily-learning";
import { resumeQueuedExamTeaching } from "@/lib/ai/exam/exam-teaching-jobs";
import { resumeAuthoredReviewQueue } from "@/lib/ai/exam/authored-review-queue";

export const maxDuration = 180;

export async function POST(req: NextRequest) {
  if (!await authorizeMaintenance(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized cron trigger." }, { status: 401 });
  }

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Firebase Admin unconfigured." }, { status: 503 });
  }

  const db = getAdminDb();
  const ist = getISTParts();
  if ((await req.json().catch(() => null))?.verifyOnly === true) {
    const syllabus = await db.collection("syllabusVersions").doc(APP_CONFIG.syllabusVersion).get();
    const endedAt = new Date().toISOString();
    await db.collection("automationRuns").doc(`maintenance_probe_${ist.dateKey}`).set({
      jobType: "maintenance_probe", dateKey: ist.dateKey, startedAt: endedAt, finishedAt: endedAt,
      status: "completed", catalogFound: syllabus.exists,
    });
    return NextResponse.json({ ok: true, catalogFound: syllabus.exists, finishedAt: endedAt });
  }
  const runId = `daily_maintenance_${ist.dateKey}_${ist.hour}`;
  const runRef = db.collection("automationRuns").doc(runId);
  const leaseId = randomUUID();
  const leaseDurationMs = 15 * 60_000;

  // Idempotent transactional lease lock
  const lockAcquired = await db.runTransaction(async (tx) => {
    const snap = await tx.get(runRef);
    if (snap.exists) {
      const existing = snap.data() as { status?: string; leaseExpiresAt?: string; startedAt?: string };
      if (existing.status === "completed") return false;
      const expiry = existing.leaseExpiresAt ? Date.parse(existing.leaseExpiresAt) : Date.parse(existing.startedAt ?? "") + leaseDurationMs;
      if (existing.status === "running" && expiry > Date.now()) return false;
    }
    tx.set(runRef, {
      id: runId,
      jobType: "daily_maintenance",
      dateKey: ist.dateKey,
      status: "running",
      startedAt: new Date().toISOString(),
      leaseId,
      leaseExpiresAt: new Date(Date.now() + leaseDurationMs).toISOString(),
    });
    return true;
  });

  if (!lockAcquired) {
    return NextResponse.json({ ok: true, skipped: "Already running or completed for today." });
  }

  const finish = async (summary: Record<string, unknown>) => {
    await db.runTransaction(async (tx) => {
      const current = await tx.get(runRef);
      if (current.data()?.leaseId === leaseId) tx.set(runRef, summary, { merge: true });
    });
  };

  try {
    const nextDate = addDaysToDateKey(ist.dateKey, 1);
    const teaching = await resumeQueuedExamTeaching();
    const authored = !teaching && process.env.GEMINI_EXAM_API_KEY ? await resumeAuthoredReviewQueue() : null;
    const learning = await prepareDailyLearning(nextDate);
    const prepare = async (date: string, allowGeneration: boolean) => {
      const existing = await readMobileExamPreparation(date);
      if (existing?.status === "ready" && existing.paperMode === "fresh_benchmark") return { state: existing, ran: false };
      const preparation = await reserveMobileExamPreparation(date);
      if (preparation.run) await prepareMobileExam(date, preparation.run, { allowGeneration });
      const state = await readMobileExamPreparation(date);
      return { state, ran: Boolean(preparation.run) };
    };
    const today = await prepare(ist.dateKey, false);
    const tomorrow = await prepare(nextDate, !teaching && !authored);
    const exam = tomorrow.state;

    // One bounded generation task per tick. Reserve allocation waits for the next daily paper.
    let inventory: Awaited<ReturnType<typeof auditQuestionInventory>> | null = null;
    let expansion = null;
    let reserve = null;
    if (exam?.status === "ready" && exam.paperMode === "fresh_benchmark" && !tomorrow.ran && !teaching && !authored) {
      inventory = await auditQuestionInventory();
      expansion = process.env.GEMINI_EXAM_API_KEY ? await resumeTopicExpansion(inventory.topicInventory, 1) : null;
      if (ist.hour < 4 && APP_CONFIG.ai.reserveExamDays > 0) {
        const reserveSnap = await db.collection("exams").where("isReserve", "==", true).where("status", "==", "published")
          .select("assignedDate", "blueprintVersion").get();
        const reserveDocs = reserveSnap.docs.filter((doc) => doc.get("blueprintVersion") === TRAINING_BLUEPRINT_VERSION);
        const claims = reserveDocs.length ? await db.getAll(...reserveDocs.map((doc) => db.collection("examReserveClaims").doc(doc.id))) : [];
        if (claims.filter((doc) => !doc.exists).length < APP_CONFIG.ai.reserveExamDays) {
          const occupied = new Set(reserveDocs.map((doc) => doc.get("assignedDate")));
          let date = addDaysToDateKey(ist.dateKey, 2);
          while (occupied.has(date)) date = addDaysToDateKey(date, 1);
          reserve = await assembleFullNeetExam({ assignedDate: date, isReserve: true });
        }
      }
    }

    const summary = {
      status: "completed",
      finishedAt: new Date().toISOString(),
      targetDate: nextDate,
      today: today.state,
      inventoryTotal: inventory?.totalAccepted ?? null,
      understockedTopics: inventory?.topicInventory.filter((topic) => topic.count < 4).length ?? null,
      generatedAccepted: expansion?.accepted ?? 0,
      expansion,
      exam,
      reserve,
      learning,
      teaching,
      authored,
    };
    await finish(summary);
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    const message = err instanceof Error ? err.message.split("https://")[0].slice(0, 180) : "Cron run failed";
    await finish({ status: "failed", error: message, finishedAt: new Date().toISOString() });
    return NextResponse.json({ error: "Maintenance did not complete.", runId }, { status: 500 });
  }
}
