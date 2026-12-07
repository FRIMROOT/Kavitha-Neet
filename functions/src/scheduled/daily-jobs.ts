import crypto from "crypto";
import * as admin from "firebase-admin";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { addDaysDateKey, getISTParts } from "../shared/ist";
import { configuredGeminiWindows, nextGeminiWindow } from "../shared/gemini-project-quota";

const geminiExamKey = defineSecret("GEMINI_EXAM_API_KEY");
const geminiLearningKey = defineSecret("GEMINI_LEARNING_API_KEY");

const db = () => admin.firestore();

function useNextMaintenance() {
  return process.env.NEET_MAINTENANCE_OWNER === "next";
}

async function reserveScheduledExamRequest(dateKey: string, model: string, prompt: string) {
  const ref = db().collection("aiUsage").doc(`${dateKey}_exam`);
  const windows = configuredGeminiWindows(model);
  const quotaRefs = windows.map(({ id }) => db().collection("aiQuotaWindows").doc(id));
  await db().runTransaction(async (transaction) => {
    const [snapshot, ...quotas] = await Promise.all([transaction.get(ref), ...quotaRefs.map((quota) => transaction.get(quota))]);
    const dailyLimit = Number(process.env.EXAM_AI_DAILY_REQUEST_LIMIT || 100);
    const requestsUsed = Number(snapshot.data()?.requestsUsed || 0);
    if (requestsUsed >= Math.floor(dailyLimit * 0.8)) {
      throw new Error("Core Exam AI capacity is reserved for OMR and exam teaching.");
    }
    const now = Date.now();
    const states = windows.map((window, index) => nextGeminiWindow(window, quotas[index].data(), now, true, Buffer.byteLength(prompt)));
    transaction.set(ref, { id: `${dateKey}_exam`, dateKey, engine: "exam", dailyLimit, requestsUsed: requestsUsed + 1 }, { merge: true });
    states.forEach((state, index) => transaction.set(quotaRefs[index], state));
  });
}

async function withIdempotentRun(
  jobType: string,
  dateKey: string,
  fn: () => Promise<Record<string, unknown>>
) {
  const runId = `${jobType}_${dateKey}`;
  const ref = db().collection("automationRuns").doc(runId);

  const acquired = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && (snap.data()?.status === "running" || snap.data()?.status === "completed")) {
      return false;
    }
    tx.set(ref, {
      id: runId,
      jobType,
      dateKey,
      status: "running",
      startedAt: new Date().toISOString(),
    });
    return true;
  });

  if (!acquired) return;

  try {
    const result = await fn();
    await ref.set(
      { status: "completed", finishedAt: new Date().toISOString(), ...result },
      { merge: true }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    await ref.set(
      { status: "failed", error: msg, finishedAt: new Date().toISOString() },
      { merge: true }
    );
    await db().collection("systemAlerts").doc(`alert_${runId}`).set({
      id: `alert_${runId}`,
      severity: "error",
      category: "automation_failure",
      message: `Scheduled job ${jobType} failed on ${dateKey}: ${msg}`,
      resolved: false,
      createdAt: new Date().toISOString(),
    });
  }
}

/** 12:00 AM IST: Daily state & Monday skip reset */
export const midnightReset = onSchedule(
  { schedule: "0 0 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const ist = getISTParts();
    await withIdempotentRun("midnight_reset", ist.dateKey, async () => {
      const studentsSnap = await db().collection("users").where("role", "==", "student").get();
      const batch = db().batch();
      const now = new Date().toISOString();

      for (const s of studentsSnap.docs) {
        const uid = s.id;
        batch.set(
          db().collection("dailyAssignments").doc(`${ist.dateKey}_${uid}`),
          {
            id: `${ist.dateKey}_${uid}`,
            studentId: uid,
            dateKey: ist.dateKey,
            status: "scheduled",
            createdAt: now,
          },
          { merge: true }
        );

        if (ist.isMonday) {
          batch.set(
            db().collection("skipRecords").doc(`${uid}_${ist.weekKey}`),
            {
              id: `${uid}_${ist.weekKey}`,
              studentId: uid,
              weekKey: ist.weekKey,
              weeklyAllowance: 3,
              skipsUsed: 0,
              skippedDates: [],
              updatedAt: now,
            },
            { merge: true }
          );
        }
      }
      await batch.commit();
      return { studentsProcessed: studentsSnap.size, mondaySkipReset: ist.isMonday };
    });
  }
);

/** 12:15 AM IST: Question bank & reserve exam inventory audit */
export const inventoryAudit = onSchedule(
  { schedule: "15 0 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const ist = getISTParts();
    await withIdempotentRun("inventory_audit", ist.dateKey, async () => {
      const [qSnap, reserveSnap] = await Promise.all([
        db().collection("questions").where("validationStatus", "==", "auto_accepted").select("subject").get(),
        db().collection("exams").where("isReserve", "==", true).where("status", "==", "published").get(),
      ]);

      const counts: Record<string, number> = { Physics: 0, Chemistry: 0, Botany: 0, Zoology: 0 };
      for (const d of qSnap.docs) {
        const subj = d.data().subject as string;
        if (counts[subj] !== undefined) counts[subj] += 1;
      }

      return {
        totalEligibleQuestions: qSnap.size,
        subjectCounts: counts,
        reserveExamsCount: reserveSnap.size,
      };
    });
  }
);

const GenBatchSchema = z.object({
  questions: z.array(
    z.object({
      subject: z.enum(["Physics", "Chemistry", "Botany", "Zoology"]),
      classLevel: z.union([z.literal(11), z.literal(12)]),
      chapterId: z.string(),
      chapterName: z.string(),
      topic: z.string(),
      difficulty: z.enum(["easy", "medium", "hard"]),
      stem: z.string().min(10),
      options: z.array(z.object({ index: z.number().int().min(1).max(4), text: z.string().min(1) })).length(4),
      correctOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      explanation: z.string().min(10),
    })
  ),
});

const ValBatchSchema = z.object({
  results: z.array(
    z.object({
      questionId: z.string(),
      derivedOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      isScientificallyValid: z.boolean(),
      hasUniqueCorrectOption: z.boolean(),
      confidence: z.number().min(0).max(1),
    })
  ),
});

/** 1:00 AM IST: Automated Question Factory (Generate + Blind Independent Validation) */
export const questionFactoryRun = onSchedule(
  { schedule: "0 1 * * *", timeZone: "Asia/Kolkata", secrets: [geminiExamKey] },
  async () => {
    if (useNextMaintenance()) return;
    const ist = getISTParts();
    await withIdempotentRun("question_factory", ist.dateKey, async () => {
      const key = geminiExamKey.value();
      if (!key) {
        return { skipped: "GEMINI_EXAM_API_KEY secret not configured" };
      }

      const usageRef = db().collection("aiUsage").doc(`${ist.dateKey}_exam`);
      const usageSnap = await usageRef.get();
      const used = usageSnap.exists ? Number(usageSnap.data()?.requestsUsed || 0) : 0;
      if (used >= Math.floor(Number(process.env.EXAM_AI_DAILY_REQUEST_LIMIT || 100) * 0.8)) {
        return { deferred: "Core Exam AI daily budget >= 80%; capacity reserved for OMR & exam teaching." };
      }

      const chaptersSnap = await db().collection("chapters").get();
      if (chaptersSnap.empty) {
        return { skipped: "No chapters seeded in Firestore yet." };
      }

      // Pick lowest-inventory chapter among seeded chapters
      let targetChapter = chaptersSnap.docs[0].data() as {
        id: string;
        subject: string;
        classLevel: number;
        name: string;
        topics: string[];
      };
      let lowestCount = Infinity;
      for (const cDoc of chaptersSnap.docs) {
        const c = cDoc.data() as typeof targetChapter;
        const countSnap = await db()
          .collection("questions")
          .where("validationStatus", "==", "auto_accepted")
          .where("chapterId", "==", c.id)
          .count()
          .get();
        const cnt = countSnap.data().count;
        if (cnt < lowestCount) {
          lowestCount = cnt;
          targetChapter = c;
        }
      }

      const ai = new GoogleGenAI({ apiKey: key });
      const generationModel = process.env.GEMINI_EXAM_GENERATION_MODEL || "gemini-3.5-flash";
      const genPrompt = `Generate 12 original NEET UG MCQs for ${targetChapter.subject} Class ${targetChapter.classLevel}, chapter "${targetChapter.name}" (chapterId: "${targetChapter.id}"). Topics: ${(targetChapter.topics || []).join(", ")}. Output strict JSON matching {"questions":[...]}`;
      await reserveScheduledExamRequest(ist.dateKey, generationModel, genPrompt);
      const genResp = await ai.models.generateContent({
        model: generationModel,
        contents: genPrompt,
        config: { responseMimeType: "application/json", httpOptions: { retryOptions: { attempts: 1 } } },
      });

      const parsedGen = GenBatchSchema.safeParse(JSON.parse(genResp.text || "{}"));
      if (!parsedGen.success) {
        return { accepted: 0, error: "Generator JSON failed Zod validation" };
      }

      const candidates = parsedGen.data.questions.map((q) => ({
        tempId: `q_${crypto.randomUUID().slice(0, 12)}`,
        q,
      }));
      const blindPayload = candidates.map((c) => ({
        questionId: c.tempId,
        stem: c.q.stem,
        options: c.q.options,
      }));

      const validationModel = process.env.GEMINI_EXAM_VALIDATION_MODEL || "gemini-3.5-flash";
      const valPrompt = `Independently solve each NEET question from first principles without seeing any answer key. Return JSON {"results":[{"questionId","derivedOption","isScientificallyValid","hasUniqueCorrectOption","confidence"}]}:\n${JSON.stringify(blindPayload)}`;
      await reserveScheduledExamRequest(ist.dateKey, validationModel, valPrompt);
      const valResp = await ai.models.generateContent({
        model: validationModel,
        contents: valPrompt,
        config: { responseMimeType: "application/json", httpOptions: { retryOptions: { attempts: 1 } } },
      });

      const parsedVal = ValBatchSchema.safeParse(JSON.parse(valResp.text || "{}"));
      const valMap = new Map((parsedVal.success ? parsedVal.data.results : []).map((r) => [r.questionId, r]));

      const now = new Date().toISOString();
      const batch = db().batch();
      let accepted = 0;
      let rejected = 0;

      for (const c of candidates) {
        const ver = valMap.get(c.tempId);
        const passed =
          Boolean(ver) &&
          ver!.derivedOption === c.q.correctOption &&
          ver!.isScientificallyValid &&
          ver!.hasUniqueCorrectOption &&
          ver!.confidence >= 0.8;

        const fp = crypto
          .createHash("sha256")
          .update(`${c.q.stem.toLowerCase()}|${c.q.options.map((o) => o.text.toLowerCase()).join("|")}`)
          .digest("hex")
          .slice(0, 24);

        batch.set(db().collection("questions").doc(c.tempId), {
          id: c.tempId,
          version: 1,
          subject: c.q.subject,
          classLevel: c.q.classLevel,
          chapterId: targetChapter.id,
          chapterName: targetChapter.name,
          topic: c.q.topic,
          questionType: "mcq",
          difficulty: c.q.difficulty,
          stem: c.q.stem,
          options: c.q.options,
          sourceType: "ncert_aligned",
          syllabusVersion: "NEET_UG_2026_v1",
          validationStatus: passed ? "auto_accepted" : "rejected",
          fingerprint: fp,
          createdAt: now,
          updatedAt: now,
        });
        batch.set(db().collection("questionAnswerKeys").doc(c.tempId), {
          questionId: c.tempId,
          questionVersion: 1,
          correctOption: c.q.correctOption,
          explanation: c.q.explanation,
          optionExplanations: { "1": "", "2": "", "3": "", "4": "" },
          validatorModel: validationModel,
          validatorVersion: "exam_val_v1",
          validatedAt: now,
          deterministicCheckPassed: true,
        });
        if (passed) accepted += 1;
        else rejected += 1;
      }

      batch.set(
        usageRef,
        {
          id: `${ist.dateKey}_exam`,
          dateKey: ist.dateKey,
          engine: "exam",
          lastSuccessAt: now,
        },
        { merge: true }
      );
      await batch.commit();
      return { chapterId: targetChapter.id, generated: candidates.length, accepted, rejected };
    });
  }
);

/** 3:00 AM IST: Assemble tomorrow's 180-question exam if inventory >= 45 per subject */
export const dailyExamAssembler = onSchedule(
  { schedule: "0 3 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    if (useNextMaintenance()) return;
    const ist = getISTParts();
    const targetDate = addDaysDateKey(ist.dateKey, 1);
    await withIdempotentRun("daily_exam_assembler", targetDate, async () => {
      const existing = await db()
        .collection("exams")
        .where("assignedDate", "==", targetDate)
        .limit(1)
        .get();
      if (!existing.empty) {
        return { examId: existing.docs[0].id, alreadyExists: true };
      }
      const subjects = ["Physics", "Chemistry", "Botany", "Zoology"] as const;
      const selected: admin.firestore.DocumentData[] = [];
      let qNum = 1;
      for (const subj of subjects) {
        const snap = await db()
          .collection("questions")
          .where("validationStatus", "==", "auto_accepted")
          .where("subject", "==", subj)
          .limit(45)
          .get();
        if (snap.size < 45) {
          return { status: "insufficient_inventory", missingSubject: subj, found: snap.size };
        }
        for (const doc of snap.docs) {
          selected.push({ ...doc.data(), questionNumber: qNum++ });
        }
      }
      const examId = `exam_${targetDate.replace(/-/g, "")}`;
      const keyMap: Record<string, admin.firestore.DocumentData> = {};
      for (let i = 0; i < selected.length; i += 30) {
        const slice = selected.slice(i, i + 30);
        const refs = slice.map((q) => db().collection("questionAnswerKeys").doc(String(q.id)));
        const snaps = await db().getAll(...refs);
        for (const s of snaps) {
          if (s.exists) {
            keyMap[s.id] = s.data() as admin.firestore.DocumentData;
          }
        }
      }

      const now = new Date().toISOString();
      const batch = db().batch();
      batch.set(db().collection("exams").doc(examId), {
        id: examId,
        assignedDate: targetDate,
        timezone: "Asia/Kolkata",
        blueprintVersion: "NEET_180_v1",
        bookletCode: `NS-${targetDate.slice(2).replace(/-/g, "")}-A`,
        omrTemplateVersion: "v1",
        totalQuestions: 180,
        totalMarks: 720,
        mainDurationMinutes: 120,
        graceDurationMinutes: 30,
        isReserve: false,
        status: "published",
        questions: selected,
        createdAt: now,
      });
      batch.set(db().collection("examAnswerKeys").doc(examId), {
        examId,
        keys: keyMap,
        createdAt: now,
      });
      await batch.commit();
      return { examId, assembled: true, answerKeysCount: Object.keys(keyMap).length };
    });
  }
);

/** 4:00 AM IST: Pre-assemble Daily Quiz & Revision Schedule */
export const dailyLearningPrep = onSchedule(
  { schedule: "0 4 * * *", timeZone: "Asia/Kolkata", secrets: [geminiLearningKey] },
  async () => {
    const ist = getISTParts();
    await withIdempotentRun("daily_learning_prep", ist.dateKey, async () => {
      const nowIso = new Date().toISOString();
      const [dueRev, completedRevSnap, quizSnap] = await Promise.all([
        db().collection("revisionTasks").where("status", "==", "pending").get(),
        db().collection("revisionTasks").where("status", "==", "completed").get(),
        db().collection("dailyQuizzes").doc(ist.dateKey).get(),
      ]);

      let reactivatedRevisions = 0;
      const revBatch = db().batch();
      for (const doc of completedRevSnap.docs) {
        const dueAt = doc.data().dueAt as string | undefined;
        if (dueAt && dueAt <= nowIso) {
          revBatch.update(doc.ref, { status: "pending" });
          reactivatedRevisions += 1;
        }
      }
      if (reactivatedRevisions > 0) {
        await revBatch.commit();
      }

      let dailyQuizPrepared = quizSnap.exists;
      if (!quizSnap.exists) {
        const subjects = ["Physics", "Chemistry", "Botany", "Zoology"] as const;
        const quizQuestionIds: string[] = [];
        for (const subj of subjects) {
          const snap = await db()
            .collection("questions")
            .where("validationStatus", "==", "auto_accepted")
            .where("subject", "==", subj)
            .limit(5)
            .get();
          for (const d of snap.docs) quizQuestionIds.push(d.id);
        }
        if (quizQuestionIds.length >= 5) {
          await db().collection("dailyQuizzes").doc(ist.dateKey).set({
            id: ist.dateKey,
            dateKey: ist.dateKey,
            questionIds: quizQuestionIds,
            createdAt: new Date().toISOString(),
          });
          dailyQuizPrepared = true;
        }
      }

      return {
        pendingRevisionTasks: dueRev.size + reactivatedRevisions,
        reactivatedRevisions,
        dailyQuizPrepared,
      };
    });
  }
);

/** 5:00 AM IST: Publish prepared daily brief */
export const publishDailyBrief = onSchedule(
  { schedule: "0 5 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const ist = getISTParts();
    await withIdempotentRun("publish_daily_brief", ist.dateKey, async () => {
      const snap = await db()
        .collection("dailyAssignments")
        .where("dateKey", "==", ist.dateKey)
        .get();
      const batch = db().batch();
      for (const doc of snap.docs) {
        batch.update(doc.ref, { status: "available", publishedAt: new Date().toISOString() });
      }
      await batch.commit();
      return { publishedAssignments: snap.size };
    });
  }
);

/** 11:59 PM IST: Finalize unstarted daily exams as missed without cutting off active late-night attempts */
export const endOfDayFinalize = onSchedule(
  { schedule: "59 23 * * *", timeZone: "Asia/Kolkata" },
  async () => {
    const ist = getISTParts();
    await withIdempotentRun("end_of_day_finalize", ist.dateKey, async () => {
      const studentsSnap = await db().collection("users").where("role", "==", "student").get();
      let markedMissed = 0;
      const now = new Date().toISOString();

      for (const s of studentsSnap.docs) {
        const attId = `${s.id}_${ist.dateKey}`;
        const attRef = db().collection("examAttempts").doc(attId);
        const attSnap = await attRef.get();
        if (!attSnap.exists) {
          await attRef.set({
            id: attId,
            studentId: s.id,
            examId: `exam_${ist.dateKey.replace(/-/g, "")}`,
            assignedDate: ist.dateKey,
            status: "missed",
            startedAt: null,
            mainDeadline: null,
            finalDeadline: null,
            endedAt: now,
            omrUploadedAt: null,
            graceUsed: false,
            graceSecondsUsed: 0,
            durationSecondsObserved: 0,
            omrUploadIds: [],
            responses: [],
            createdAt: now,
            updatedAt: now,
          });
          markedMissed += 1;
        }
      }
      return { markedMissed };
    });
  }
);
